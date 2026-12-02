// server/seeds/devSubscriptions.js
// DEVELOPMENT-ONLY: gives the seeded institutes a subscription so the app is usable out of the box (creating a branch is
// gated by the plan). Institute 1 gets an ACTIVE Professional subscription; institute 2 a running Starter TRIAL, so both
// states can be seen in the UI.
//
// Dev data only: never run against production. Real subscriptions are created through the API (trial / platform assign).

const Subscription = require('../src/models/Subscription');
const SubscriptionEvent = require('../src/models/SubscriptionEvent');
const { SUBSCRIPTION_STATUS: S } = require('../src/subscription/constants');
const { addDays, addInterval } = require('../src/subscription/time');
const { recordEvent } = require('../src/subscription/events');

/** Remove the seed institutes' subscriptions. The event log is append-only through Mongoose, so dev cleanup goes around it. */
const clearDevSubscriptions = async (instituteIds) => {
  if (instituteIds.length === 0) return;
  await SubscriptionEvent.collection.deleteMany({ instituteId: { $in: instituteIds } });
  await Subscription.deleteMany({ instituteId: { $in: instituteIds } }).unscoped();
};

/**
 * @param {Array<import('mongoose').Document>} institutes  seeded institutes, in order
 * @param {Record<string, import('mongoose').Document>} plans  seedDevPlans() result, by code
 */
const seedDevSubscriptions = async (institutes, plans) => {
  const now = new Date();
  const created = [];

  const [first, second] = institutes;
  if (first) {
    const plan = plans.PROFESSIONAL;
    const sub = await Subscription.create({
      instituteId: first._id,
      planId: plan._id,
      status: S.ACTIVE,
      startedAt: now,
      currentPeriodStart: now,
      currentPeriodEnd: addInterval(now, plan.billingInterval),
    });
    await recordEvent({ instituteId: first._id, subscriptionId: sub._id, type: 'SUBSCRIPTION_ACTIVATED', toStatus: S.ACTIVE, toPlanId: plan._id, reason: 'Development seed' });
    created.push({ institute: first.name, plan: plan.code, status: S.ACTIVE });
  }
  if (second) {
    const plan = plans.STARTER;
    const sub = await Subscription.create({
      instituteId: second._id,
      planId: plan._id,
      status: S.TRIALING,
      startedAt: now,
      trialStart: now,
      trialEnd: addDays(now, plan.trialDays),
    });
    await recordEvent({ instituteId: second._id, subscriptionId: sub._id, type: 'TRIAL_STARTED', toStatus: S.TRIALING, toPlanId: plan._id, reason: 'Development seed' });
    created.push({ institute: second.name, plan: plan.code, status: S.TRIALING });
  }
  return created;
};

module.exports = { seedDevSubscriptions, clearDevSubscriptions };
