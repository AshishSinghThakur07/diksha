// server/scripts/migrate-subscriptions.js
// Module 07 / Sprint 07 — bring EXISTING institutes under the subscription model.
//
// Before Module 07 nothing was gated by a plan. Once branch creation is checked against `branches.max`, an institute with no
// subscription can create nothing, so existing institutes need one. Which plan an existing customer belongs on is a
// COMMERCIAL decision the code must not guess: the operator names it explicitly.
//
//   node server/scripts/migrate-subscriptions.js --plan STARTER [--dry-run]
//
//   • only institutes that have NEVER had a subscription are touched (re-running is a no-op);
//   • each gets an ACTIVE subscription on the named plan (the plan must exist and be active), with a
//     SUBSCRIPTION_ACTIVATED event recording that it was migrated;
//   • institutes whose current usage already exceeds the plan are still migrated (their data is never touched) but
//     are listed in the report, because creating anything more will be blocked until usage drops or the plan changes;
//   • the legacy Institute.subscriptionPlan / settings.max* fields are NOT read — they were never enforced;
//   • the indexes of the subscription collections are synced (the partial unique index needs MongoDB 6+).
//
// NEVER point this at a database you have not backed up.

const path = require('path');
const mongoose = require('mongoose');
const Institute = require('../src/models/Institute');
const Plan = require('../src/models/Plan');
const PlanEntitlement = require('../src/models/PlanEntitlement');
const Subscription = require('../src/models/Subscription');
const SubscriptionEvent = require('../src/models/SubscriptionEvent');
const { SUBSCRIPTION_STATUS: S } = require('../src/subscription/constants');
const { addInterval } = require('../src/subscription/time');
const { recordEvent } = require('../src/subscription/events');
const clock = require('../src/subscription/clock');
const { resolveFromRows } = require('../src/subscription/entitlements');
const { getUsageSnapshot } = require('../src/subscription/usage');
const { ENTITLEMENT_CATALOG } = require('../src/subscription/catalog');

const isOpenEnded = (plan) => plan.priceMinor === 0;

/**
 * @param {{ planCode: string, dryRun?: boolean }} options
 * @returns {Promise<{ plan: string, scanned: number, migrated: number, alreadySubscribed: number,
 *                     overLimit: Array<{ institute: string, conflicts: Array<{key:string, limit:number, used:number}> }>,
 *                     indexesSynced: boolean }>}
 */
const migrateSubscriptions = async ({ planCode, dryRun = false } = {}) => {
  if (typeof planCode !== 'string' || !planCode) throw new Error('A plan code is required: --plan <CODE>');
  const plan = await Plan.findOne({ code: planCode.toUpperCase() });
  if (!plan) throw new Error(`Plan "${planCode}" does not exist.`);
  if (plan.status !== 'active') throw new Error(`Plan "${plan.code}" is ${plan.status}; choose an active plan.`);

  const resolved = resolveFromRows(await PlanEntitlement.find({ planId: plan._id }).lean());
  const institutes = await Institute.find({}).select('_id name').sort({ createdAt: 1, _id: 1 }).lean();
  const report = { plan: plan.code, scanned: institutes.length, migrated: 0, alreadySubscribed: 0, overLimit: [], indexesSynced: false };

  for (const institute of institutes) {
    // "ever had one": a cancelled or expired history also means a decision was already made for this institute
    const has = await Subscription.exists({}).byTenant(institute._id);
    if (has) {
      report.alreadySubscribed += 1;
      continue;
    }

    const usage = await getUsageSnapshot(institute._id);
    const conflicts = Object.entries(usage)
      .filter(([key, used]) => used !== null && resolved[key].limit !== null && used > resolved[key].limit)
      .map(([key, used]) => ({ key, label: ENTITLEMENT_CATALOG[key].label, limit: resolved[key].limit, used }));
    if (conflicts.length > 0) report.overLimit.push({ institute: institute.name, conflicts });

    report.migrated += 1;
    if (dryRun) continue;

    const now = clock.now();
    const sub = await Subscription.create({
      instituteId: institute._id,
      planId: plan._id,
      status: S.ACTIVE,
      startedAt: now,
      currentPeriodStart: now,
      currentPeriodEnd: isOpenEnded(plan) ? null : addInterval(now, plan.billingInterval),
    });
    await recordEvent({
      instituteId: institute._id,
      subscriptionId: sub._id,
      type: 'SUBSCRIPTION_ACTIVATED',
      toStatus: S.ACTIVE,
      toPlanId: plan._id,
      reason: `Migrated onto ${plan.code} (Module 07).`,
    });
  }

  if (!dryRun) {
    await Promise.all([Plan, PlanEntitlement, Subscription, SubscriptionEvent].map((model) => model.syncIndexes()));
    report.indexesSynced = true;
  }
  return report;
};

module.exports = { migrateSubscriptions };

if (require.main === module) {
  require('dotenv').config({ path: path.join(__dirname, '../.env') });
  const args = process.argv.slice(2);
  const planIndex = args.indexOf('--plan');
  const planCode = planIndex >= 0 ? args[planIndex + 1] : undefined;
  const dryRun = args.includes('--dry-run');

  (async () => {
    if (!process.env.MONGODB_URI) {
      console.error('MONGODB_URI not set. Copy server/.env.example to server/.env');
      process.exit(1);
    }
    if (!planCode) {
      console.error('Usage: node server/scripts/migrate-subscriptions.js --plan <CODE> [--dry-run]');
      process.exit(1);
    }
    await mongoose.connect(process.env.MONGODB_URI);
    const report = await migrateSubscriptions({ planCode, dryRun });
    console.log(`[migrate-subscriptions]${dryRun ? ' (dry run — nothing written)' : ''}`, JSON.stringify(report, null, 2));
    await mongoose.connection.close();
  })().catch((err) => {
    console.error('[migrate-subscriptions] failed:', err.message);
    process.exit(1);
  });
}
