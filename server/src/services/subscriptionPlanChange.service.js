// server/src/services/subscriptionPlanChange.service.js
// Plan changes (upgrade / downgrade — the entitlements decide which it is; there is no proration here).
//
//   requestPlanChange  institute admin → records a PLAN_CHANGE_REQUESTED event. Changes NOTHING.
//   validatePlanChange pure-ish checks shared by both paths
//   applyPlanChange    PLATFORM only → moves the subscription to another plan, records PLAN_CHANGED
//
// Until the payment module exists an institute cannot buy its way onto another plan, so it can only ask; a platform
// administrator reviews the request (it appears in the subscription history) and applies it.

const SubscriptionEvent = require('../models/SubscriptionEvent');
const AppError = require('../utils/AppError');
const { PERMISSIONS } = require('../authorization/permissions');
const { decide } = require('../authorization/accessContext');
const { SUBSCRIPTION_STATUS: S } = require('../subscription/constants');
const { DAY_MS } = require('../subscription/time');
const { recordEvent } = require('../subscription/events');
const { assertUsageFitsPlan } = require('../subscription/usage');
const { parse, planChangeBodySchema, planChangeRequestBodySchema } = require('../validators/subscription.validator');
const base = require('./subscription.service');

const assertCan = (access, permission) => {
  if (!decide(access, permission).allowed) throw AppError.forbidden();
};

const CHANGEABLE = [S.TRIALING, S.ACTIVE, S.PAST_DUE];

/**
 * Can this subscription move to `targetPlan`?  Throws a 409 with a stable code when not.
 * (Sprint 07 adds the usage check: a plan that is smaller than what the institute already uses is refused unless forced.)
 */
const validatePlanChange = async (access, sub, targetPlan, { force = false } = {}) => {
  if (String(sub.planId) === String(targetPlan._id)) {
    throw AppError.conflict('The subscription is already on this plan.', { code: 'SAME_PLAN' });
  }
  if (!CHANGEABLE.includes(sub.status)) {
    throw AppError.conflict(`A ${sub.status.replace('_', ' ')} subscription cannot change plan.`, { code: 'INVALID_STATE' });
  }
  await assertUsageFitsPlan(access.instituteId, targetPlan, { force });
};

/** Institute admin: ask for a plan. Allowed even without a current subscription (e.g. after an expiry). */
const requestPlanChange = async (access, body) => {
  assertCan(access, PERMISSIONS.SUBSCRIPTION_REQUEST_CHANGE);
  const { planId, reason } = parse(planChangeRequestBodySchema, body);
  const plan = await base.loadOfferablePlan(access, planId);
  const { now, sub } = await base.loadCurrentForAction(access);

  if (sub) await validatePlanChange(access, sub, plan, { force: false });

  // one open request per plan per day: a spam / double-click guard, not a business rule
  const recent = await SubscriptionEvent.findOne({
    type: 'PLAN_CHANGE_REQUESTED',
    toPlanId: plan._id,
    createdAt: { $gte: new Date(now.getTime() - DAY_MS) },
  }).byTenant(access.instituteId).lean();
  if (recent) {
    throw AppError.conflict('A request for this plan was already sent in the last 24 hours.', { code: 'REQUEST_ALREADY_PENDING' });
  }

  const subject = sub || (await base.loadLatest(access.instituteId));
  await recordEvent(
    {
      instituteId: access.instituteId,
      subscriptionId: subject ? subject._id : null,
      type: 'PLAN_CHANGE_REQUESTED',
      fromStatus: sub ? sub.status : null,
      toStatus: sub ? sub.status : null,
      fromPlanId: sub ? sub.planId : null,
      toPlanId: plan._id,
      reason: reason || '',
    },
    access
  );
  return { requested: true, ...(await base.buildView(access, now)) };
};

/** PLATFORM: move the subscription to another plan (period and trial are left untouched — no proration). */
const applyPlanChange = async (access, body) => {
  assertCan(access, PERMISSIONS.SUBSCRIPTION_MANAGE);
  const { planId, reason, force } = parse(planChangeBodySchema, body);
  const { now, sub } = await base.loadCurrentForAction(access);
  base.requireCurrent(sub);
  const plan = await base.loadOfferablePlan(access, planId);
  await validatePlanChange(access, sub, plan, { force: force === true });

  await base.commitChange(
    access,
    sub,
    () => base.applyFlagChange(access, sub, { planId: plan._id }),
    base.eventFor('PLAN_CHANGED', sub, reason)
  );
  return base.buildView(access, now);
};

module.exports = { validatePlanChange, requestPlanChange, applyPlanChange };
