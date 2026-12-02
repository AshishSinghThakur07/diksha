// server/scripts/verify-subscription-data.js
// Module 07 / Sprint 10 — read-only integrity audit of the subscription domain.
//
// MongoDB has no foreign keys, check constraints or triggers, so the guarantees a relational schema would give are checked here:
//
//   references        every subscription has a plan and an institute; every event has its subscription, plans and the SAME tenant
//   uniqueness        no institute has two effective subscriptions; no duplicate plan code (case-insensitive) or plan entitlement
//   invariants        status ⇄ dates (trial window, period, ended / paused / cancellation), money is an integer, currency is valid
//   entitlements      only catalog keys, with the shape the catalog says; an active plan grants something
//   audit             every subscription has at least one history event (changes are audit-or-nothing)
//   indexes           the unique and partial-unique indexes that enforce the above are really present
//
// It changes NOTHING. Run it after a migration or restore, or on a schedule:
//
//   node server/scripts/verify-subscription-data.js          # exit code 1 when a problem is found

const path = require('path');
const { connectDB, disconnectDB } = require('../src/config/database');
const mongoose = require('mongoose');
const Plan = require('../src/models/Plan');
const PlanEntitlement = require('../src/models/PlanEntitlement');
const Subscription = require('../src/models/Subscription');
const SubscriptionEvent = require('../src/models/SubscriptionEvent');
const Institute = require('../src/models/Institute');
const { SUBSCRIPTION_STATUS: S, EFFECTIVE_STATUSES, PLAN_STATUS, BILLING_INTERVAL } = require('../src/subscription/constants');
const { isValidMinor, currencyExponent } = require('../src/subscription/money');
const { ENTITLEMENT_CATALOG, MAX_LIMIT } = require('../src/subscription/catalog');

const MAX_SAMPLES = 10; // problems listed per check (the count is always exact)

const REQUIRED_INDEXES = [
  { collection: 'plans', key: { code: 1 }, unique: true },
  { collection: 'plan_entitlements', key: { planId: 1, key: 1 }, unique: true },
  { collection: 'subscriptions', name: 'idx_subscription_one_effective', key: { instituteId: 1 }, unique: true, partial: true },
];

const id = (v) => String(v);

/**
 * @returns {Promise<{ ok: boolean, totals: object, checks: Array<{ name: string, count: number, samples: string[] }> }>}
 */
const verifySubscriptionData = async () => {
  const [plans, entitlements, subs, events, institutes] = await Promise.all([
    Plan.find({}).lean(),
    PlanEntitlement.find({}).lean(),
    Subscription.find({}).unscoped().lean(),
    SubscriptionEvent.find({}).unscoped().lean(),
    Institute.find({}).select('_id').lean(),
  ]);
  const planIds = new Set(plans.map((p) => id(p._id)));
  const instituteIds = new Set(institutes.map((i) => id(i._id)));
  const subById = new Map(subs.map((s) => [id(s._id), s]));
  const eventsBySub = new Map();
  for (const e of events) {
    const key = e.subscriptionId ? id(e.subscriptionId) : null;
    if (key) eventsBySub.set(key, (eventsBySub.get(key) || 0) + 1);
  }

  const checks = [];
  const check = (name, problems) => checks.push({ name, count: problems.length, samples: problems.slice(0, MAX_SAMPLES) });

  // ── references ──
  check('subscription → plan exists', subs.filter((s) => !planIds.has(id(s.planId))).map((s) => `subscription ${id(s._id)} → missing plan ${id(s.planId)}`));
  check('subscription → institute exists', subs.filter((s) => !instituteIds.has(id(s.instituteId))).map((s) => `subscription ${id(s._id)} → missing institute ${id(s.instituteId)}`));
  check('event → subscription exists', events.filter((e) => e.subscriptionId && !subById.has(id(e.subscriptionId))).map((e) => `event ${id(e._id)} → missing subscription ${id(e.subscriptionId)}`));
  check('event tenant equals its subscription tenant',
    events.filter((e) => e.subscriptionId && subById.has(id(e.subscriptionId)) && id(subById.get(id(e.subscriptionId)).instituteId) !== id(e.instituteId))
      .map((e) => `event ${id(e._id)} belongs to ${id(e.instituteId)} but its subscription to ${id(subById.get(id(e.subscriptionId)).instituteId)}`));
  check('event → plans exist', events.flatMap((e) => [e.fromPlanId, e.toPlanId]).filter((p) => p && !planIds.has(id(p))).map((p) => `event references missing plan ${id(p)}`));
  check('event → institute exists', events.filter((e) => !instituteIds.has(id(e.instituteId))).map((e) => `event ${id(e._id)} → missing institute ${id(e.instituteId)}`));
  check('plan entitlement → plan exists', entitlements.filter((e) => !planIds.has(id(e.planId))).map((e) => `entitlement ${e.key} → missing plan ${id(e.planId)}`));

  // ── uniqueness ──
  const effective = new Map();
  for (const s of subs.filter((x) => EFFECTIVE_STATUSES.includes(x.status))) effective.set(id(s.instituteId), (effective.get(id(s.instituteId)) || 0) + 1);
  check('at most one effective subscription per institute', [...effective].filter(([, n]) => n > 1).map(([inst, n]) => `institute ${inst} has ${n} effective subscriptions`));
  const codes = new Map();
  for (const p of plans) codes.set(String(p.code).toUpperCase(), (codes.get(String(p.code).toUpperCase()) || 0) + 1);
  check('plan codes are unique (case-insensitive)', [...codes].filter(([, n]) => n > 1).map(([c, n]) => `plan code ${c} used ${n} times`));
  const pairs = new Map();
  for (const e of entitlements) pairs.set(`${id(e.planId)}/${e.key}`, (pairs.get(`${id(e.planId)}/${e.key}`) || 0) + 1);
  check('one entitlement row per plan and key', [...pairs].filter(([, n]) => n > 1).map(([k, n]) => `${k} stored ${n} times`));

  // ── invariants ──
  const subProblems = [];
  for (const s of subs) {
    const at = `subscription ${id(s._id)} (${s.status})`;
    if (!Object.values(S).includes(s.status)) subProblems.push(`${at}: unknown status`);
    if (s.status === S.TRIALING && (!s.trialStart || !s.trialEnd)) subProblems.push(`${at}: trialing without a trial window`);
    if (s.trialStart && s.trialEnd && new Date(s.trialEnd) <= new Date(s.trialStart)) subProblems.push(`${at}: trial ends before it starts`);
    if (s.currentPeriodStart && s.currentPeriodEnd && new Date(s.currentPeriodEnd) <= new Date(s.currentPeriodStart)) subProblems.push(`${at}: period ends before it starts`);
    if ([S.CANCELLED, S.EXPIRED].includes(s.status) && !s.endedAt) subProblems.push(`${at}: ended without endedAt`);
    if (s.status === S.PAUSED && !s.pausedAt) subProblems.push(`${at}: paused without pausedAt`);
    if (s.cancelAtPeriodEnd && !s.cancelledAt) subProblems.push(`${at}: cancellation scheduled without cancelledAt`);
    if (!s.startedAt) subProblems.push(`${at}: no startedAt`);
  }
  check('subscription status ⇄ dates', subProblems);

  const planProblems = [];
  for (const p of plans) {
    const at = `plan ${p.code}`;
    if (p.priceMinor !== null && p.priceMinor !== undefined && !isValidMinor(p.priceMinor)) planProblems.push(`${at}: price ${p.priceMinor} is not an integer number of minor units`);
    if (p.priceMinor === undefined) planProblems.push(`${at}: no price (use null for custom pricing)`);
    if (currencyExponent(p.currency) === null) planProblems.push(`${at}: invalid currency ${p.currency}`);
    if (!Object.values(PLAN_STATUS).includes(p.status)) planProblems.push(`${at}: unknown status ${p.status}`);
    if (!Object.values(BILLING_INTERVAL).includes(p.billingInterval)) planProblems.push(`${at}: unknown billing interval ${p.billingInterval}`);
    if (p.trialDays !== undefined && !(Number.isInteger(p.trialDays) && p.trialDays >= 0)) planProblems.push(`${at}: invalid trialDays`);
  }
  check('plans: money, currency, status', planProblems);

  // ── entitlements ──
  const entProblems = [];
  for (const e of entitlements) {
    const entry = Object.hasOwn(ENTITLEMENT_CATALOG, e.key) ? ENTITLEMENT_CATALOG[e.key] : null;
    const at = `entitlement ${e.key} of plan ${id(e.planId)}`;
    if (!entry) entProblems.push(`${at}: not in the catalog`);
    else if (entry.type !== e.type) entProblems.push(`${at}: type ${e.type} but the catalog says ${entry.type}`);
    else if (e.type === 'boolean' && typeof e.enabled !== 'boolean') entProblems.push(`${at}: boolean without enabled`);
    else if (e.type === 'number' && !(e.limit === null || (Number.isInteger(e.limit) && e.limit >= 0 && e.limit <= MAX_LIMIT))) entProblems.push(`${at}: invalid limit ${e.limit}`);
  }
  check('plan entitlements match the catalog', entProblems);
  const granting = new Set(entitlements.map((e) => id(e.planId)));
  check('an active plan grants something', plans.filter((p) => p.status === PLAN_STATUS.ACTIVE && !granting.has(id(p._id))).map((p) => `active plan ${p.code} has no entitlements`));

  // ── audit ──
  check('every subscription has history', subs.filter((s) => !eventsBySub.has(id(s._id))).map((s) => `subscription ${id(s._id)} has no events`));

  // ── indexes ──
  const indexProblems = [];
  for (const wanted of REQUIRED_INDEXES) {
    let found = [];
    try {
      found = await mongoose.connection.collection(wanted.collection).indexes();
    } catch {
      indexProblems.push(`${wanted.collection}: collection or its indexes cannot be read`);
      continue;
    }
    const hit = found.find((ix) => JSON.stringify(ix.key) === JSON.stringify(wanted.key) && (!wanted.name || ix.name === wanted.name));
    if (!hit) indexProblems.push(`${wanted.collection}: index ${JSON.stringify(wanted.key)} is missing`);
    else if (wanted.unique && !hit.unique) indexProblems.push(`${wanted.collection}: index ${JSON.stringify(wanted.key)} is not unique`);
    else if (wanted.partial && !hit.predicate) indexProblems.push(`${wanted.collection}: index ${JSON.stringify(wanted.key)} is not partial`);
  }
  check('required indexes exist', indexProblems);

  return {
    ok: checks.every((c) => c.count === 0),
    totals: { plans: plans.length, entitlements: entitlements.length, subscriptions: subs.length, events: events.length, institutes: institutes.length },
    checks,
  };
};

module.exports = { verifySubscriptionData };

if (require.main === module) {
  require('dotenv').config({ path: path.join(__dirname, '../.env') });
  (async () => {
    if (!process.env.DATABASE_URL) {
      console.error('DATABASE_URL not set. Copy server/.env.example to server/.env');
      process.exit(1);
    }
    await connectDB();
    const report = await verifySubscriptionData();
    console.log('[verify-subscription-data] totals', JSON.stringify(report.totals));
    for (const c of report.checks) {
      console.log(`  ${c.count === 0 ? 'OK  ' : 'FAIL'} ${c.name}${c.count ? ` — ${c.count}` : ''}`);
      for (const sample of c.samples) console.log(`         ${sample}`);
    }
    console.log(report.ok ? '[verify-subscription-data] PASS' : '[verify-subscription-data] FAIL');
    await disconnectDB();
    process.exit(report.ok ? 0 : 1);
  })().catch((err) => {
    console.error('[verify-subscription-data] failed:', err.message);
    process.exit(1);
  });
}
