// server/src/services/subscription.service.js
// Subscription lifecycle and visibility.  Route → Controller → Service → Model.
//
// Every exported function takes the AccessContext first. The institute is ALWAYS `access.instituteId`, which comes from the
// authenticated session (a platform admin may name one with X-Institute-Id — resolved in middleware, never here).
// The client never supplies a status, price, currency, entitlement, limit, institute or date: the lifecycle actions below
// are the only way state changes, each validated against subscription/lifecycle.js and pinned against concurrent change.
//
// Who may do what (no payment module yet — nothing in here moves money):
//   institute admin : view, start a trial (once, only if the institute never had a subscription), cancel at period end,
//                     revoke a scheduled cancellation, request a plan change (Sprint 06)
//   platform admin  : everything else — assign, activate, renew, pause, mark past due, expire, change plan
//
// Reads never write. Write actions first persist any lapse that time has already caused (trial ended, period ended, grace
// over) via reconcileSubscription(), so an action is always evaluated against the TRUE current state.

const Subscription = require('../models/Subscription');
const Plan = require('../models/Plan');
const Institute = require('../models/Institute');
const AppError = require('../utils/AppError');
const { PERMISSIONS } = require('../authorization/permissions');
const { decide } = require('../authorization/accessContext');
const { SUBSCRIPTION_STATUS: S, EFFECTIVE_STATUSES, PLAN_STATUS } = require('../subscription/constants');
const { canTransition, isEffectiveStatus } = require('../subscription/lifecycle');
const { computeState } = require('../subscription/state');
const { addDays, addInterval } = require('../subscription/time');
const clock = require('../subscription/clock');
const { recordEvent, LAPSE_REASONS, LAPSE_EVENT } = require('../subscription/events');
const { formatMoney } = require('../subscription/money');
const {
  parse, emptyBodySchema, reasonBodySchema, planBodySchema, activateBodySchema, cancelBodySchema, listSubscriptionsQuerySchema,
  unsubscribedQuerySchema,
} = require('../validators/subscription.validator');

// ─── audit: every state change is recorded, or it is not applied ──────────────
// MongoDB (standalone) has no multi-document transactions, so the change is written first, the event second, and if the
// event cannot be written the change is COMPENSATED (restored) and the request fails. History is therefore never missing
// an entry for a change that took effect.
const MUTABLE_FIELDS = ['status', 'planId', 'currentPeriodStart', 'currentPeriodEnd', 'cancelAtPeriodEnd', 'cancelledAt', 'pausedAt', 'pastDueSince', 'endedAt', 'updatedBy'];

const revertChange = async (before, after) => {
  const $set = Object.fromEntries(MUTABLE_FIELDS.map((k) => [k, before[k] === undefined ? null : before[k]]));
  // pinned to the state we wrote: if someone changed it again in the meantime we must not clobber that
  await Subscription.updateOne({ _id: after._id, status: after.status, updatedAt: after.updatedAt }, { $set }).byTenant(after.instituteId);
};

const auditFailure = (err) => {
  console.error('[subscription] could not record the audit event:', err && err.message);
  return new AppError(500, 'We could not record this change, so it was not applied. Please try again.', { code: 'AUDIT_FAILED' });
};

/**
 * Apply a change to an existing subscription and record its event.
 * @param before   the record the decision was based on
 * @param perform  () => updated record (applyTransition / applyFlagChange)
 * @param describe (updated) => event fields (type, fromStatus, toStatus, fromPlanId, toPlanId, reason)
 */
const commitChange = async (access, before, perform, describe) => {
  const after = await perform();
  try {
    await recordEvent({ instituteId: after.instituteId, subscriptionId: after._id, ...describe(after) }, access);
  } catch (err) {
    await revertChange(before, after).catch((e) => console.error('[subscription] compensation failed:', e.message));
    throw auditFailure(err);
  }
  return after;
};

/** Create a subscription and record its first event; remove the new record again if the event cannot be written. */
const createWithEvent = async (access, doc, describe) => {
  const created = (await Subscription.create(doc)).toObject();
  try {
    await recordEvent({ instituteId: created.instituteId, subscriptionId: created._id, ...describe(created) }, access);
  } catch (err) {
    await Subscription.deleteOne({ _id: created._id }).byTenant(created.instituteId).catch(() => {});
    throw auditFailure(err);
  }
  return created;
};

const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const assertCan = (access, permission) => {
  if (!decide(access, permission).allowed) throw AppError.forbidden();
};
const isPlatform = (access) => access.isPlatformAdmin === true;
const can = (access, permission) => decide(access, permission).allowed;

// ─── loading ──────────────────────────────────────────────────────────────────
const loadEffective = (instituteId) =>
  Subscription.findOne({ status: { $in: EFFECTIVE_STATUSES } }).byTenant(instituteId).lean();

const loadLatest = (instituteId) =>
  Subscription.findOne({}).sort({ createdAt: -1, _id: -1 }).byTenant(instituteId).lean();

const loadById = (instituteId, id) => Subscription.findOne({ _id: id }).byTenant(instituteId).lean();

const hasAnySubscription = async (instituteId) => !!(await Subscription.exists({}).byTenant(instituteId));

// ─── lapses (what time has already done to a subscription) ────────────────────
/** Persist ONE lapse computed by computeState(). Returns the updated record, or null if someone else changed it first. */
const persistLapse = async (sub, lapse) => {
  const patch = { status: lapse.to };
  if (lapse.to === S.PAST_DUE) {
    patch.pastDueSince = lapse.at;
  } else {
    patch.endedAt = lapse.at;
    if (lapse.to === S.CANCELLED) patch.cancelledAt = sub.cancelledAt || lapse.at;
  }
  const updated = await Subscription.findOneAndUpdate(
    { _id: sub._id, status: sub.status },
    { $set: { ...patch, updatedBy: null } }, // null = the system
    { new: true }
  )
    .byTenant(sub.instituteId)
    .lean();
  if (!updated) return null;
  try {
    await recordEvent(
      {
        instituteId: sub.instituteId,
        subscriptionId: sub._id,
        type: LAPSE_EVENT[lapse.to],
        fromStatus: sub.status,
        toStatus: lapse.to,
        fromPlanId: sub.planId,
        toPlanId: sub.planId,
        reason: LAPSE_REASONS[lapse.reason] || '',
      },
      null
    );
  } catch (err) {
    await revertChange(sub, updated).catch((e) => console.error('[subscription] compensation failed:', e.message));
    throw auditFailure(err);
  }
  return updated;
};

/** Bring a stored subscription up to date with the clock (may chain, e.g. active → past_due → expired). */
const reconcileSubscription = async (sub, now = clock.now()) => {
  let current = sub;
  for (let i = 0; i < 4; i += 1) {
    const { lapse } = computeState(current, now);
    if (!lapse) return current;
    // active → expired by the end of the grace window passes THROUGH past_due: persist that step first, so the stored
    // history (and the event log) show what really happened instead of a jump.
    const step = current.status === S.ACTIVE && lapse.reason === 'grace_ended'
      ? { to: S.PAST_DUE, reason: 'period_ended', at: new Date(current.currentPeriodEnd) }
      : lapse;
    const next = await persistLapse(current, step);
    current = next || (await loadById(current.instituteId, current._id)); // lost a race: re-read the truth
    if (!current) return null;
  }
  return current;
};

/**
 * Persist lapses for every subscription that needs it (platform job; idempotent).
 * @returns {Promise<{ examined: number, changed: number }>}
 */
const reconcileSubscriptions = async ({ now = clock.now(), batch = 500 } = {}) => {
  const candidates = await Subscription.find({
    $or: [
      { status: S.TRIALING, trialEnd: { $lte: now } },
      { status: { $in: [S.ACTIVE, S.PAST_DUE] }, currentPeriodEnd: { $ne: null, $lte: now } },
      { status: S.PAST_DUE }, // grace may be counted from pastDueSince, not from the period end
    ],
  })
    .unscoped()
    .limit(batch)
    .lean();

  let changed = 0;
  for (const sub of candidates) {
    const after = await reconcileSubscription(sub, now);
    if (after && after.status !== sub.status) changed += 1;
  }
  return { examined: candidates.length, changed };
};

// ─── views ────────────────────────────────────────────────────────────────────
const toPlanSummary = (plan, { platform = false } = {}) =>
  plan
    ? {
        id: String(plan._id),
        code: plan.code,
        name: plan.name,
        billingInterval: plan.billingInterval,
        priceMinor: plan.priceMinor === undefined ? null : plan.priceMinor,
        currency: plan.currency,
        priceFormatted: plan.priceMinor === null || plan.priceMinor === undefined ? null : formatMoney(plan.priceMinor, plan.currency),
        trialDays: plan.trialDays || 0,
        ...(platform ? { status: plan.status } : {}),
      }
    : null;

/** Actions the caller could take on this subscription RIGHT NOW (UI hints; every action is re-checked on the server). */
const availableActions = (access, sub, state, { trialEligible }) => {
  const actions = [];
  const eff = sub ? state.effectiveStatus : null; // what time has made of it, not merely what was last stored
  const platform = can(access, PERMISSIONS.SUBSCRIPTION_MANAGE);

  if (!sub || !isEffectiveStatus(eff)) {
    if (can(access, PERMISSIONS.SUBSCRIPTION_START_TRIAL) && trialEligible) actions.push('trial');
    if (platform) actions.push('assign');
    return actions;
  }
  if (platform) {
    if ([S.TRIALING, S.PAST_DUE, S.PAUSED].includes(eff)) actions.push('activate');
    if (eff === S.ACTIVE) actions.push('pause', 'past-due');
    if ([S.ACTIVE, S.PAST_DUE, S.PAUSED].includes(eff) && sub.currentPeriodEnd) actions.push('renew');
    actions.push('expire');
    if ([S.TRIALING, S.ACTIVE, S.PAST_DUE].includes(eff)) actions.push('change-plan');
  }
  if (can(access, PERMISSIONS.SUBSCRIPTION_CANCEL)) actions.push(sub.cancelAtPeriodEnd ? 'revoke-cancellation' : 'cancel');
  if (can(access, PERMISSIONS.SUBSCRIPTION_REQUEST_CHANGE)) actions.push('plan-change-request');
  return actions;
};

const toSubscriptionDTO = async (access, sub, now, { trialEligible }) => {
  if (!sub) return null;
  const platform = isPlatform(access);
  const state = computeState(sub, now);
  const plan = await Plan.findById(sub.planId).lean();
  return {
    id: String(sub._id),
    status: state.effectiveStatus,
    ...(platform ? { storedStatus: state.storedStatus, lapsePending: !!state.lapse } : {}),
    isCurrent: isEffectiveStatus(state.effectiveStatus), // the institute's current subscription (not history)
    plan: toPlanSummary(plan, { platform }),
    startedAt: sub.startedAt,
    trialStart: sub.trialStart || null,
    trialEnd: sub.trialEnd || null,
    currentPeriodStart: sub.currentPeriodStart || null,
    currentPeriodEnd: sub.currentPeriodEnd || null,
    cancelAtPeriodEnd: !!sub.cancelAtPeriodEnd,
    cancelledAt: sub.cancelledAt || null,
    endedAt: sub.endedAt || null,
    state: {
      isEntitled: state.isEntitled,
      isTrialActive: state.isTrialActive,
      trialDaysLeft: state.trialDaysLeft,
      graceEndsAt: state.graceEndsAt,
      cancelsAtPeriodEnd: state.cancelsAtPeriodEnd,
      denial: state.denial,
    },
    actions: availableActions(access, sub, state, { trialEligible }),
  };
};

/** The standard response of every subscription read/action: the current subscription (or the latest one) + context. */
const buildView = async (access, now = clock.now()) => {
  const [effective, any] = await Promise.all([loadEffective(access.instituteId), hasAnySubscription(access.instituteId)]);
  const sub = effective || (await loadLatest(access.instituteId));
  const trialEligible = !any;
  const state = computeState(sub, now);
  return {
    subscription: await toSubscriptionDTO(access, sub, now, { trialEligible }),
    hasCurrentSubscription: !!sub && isEffectiveStatus(state.effectiveStatus),
    trialEligible,
  };
};

// ─── read ─────────────────────────────────────────────────────────────────────
const getCurrentSubscription = async (access) => {
  assertCan(access, PERMISSIONS.SUBSCRIPTION_READ);
  const view = await buildView(access);
  if (!isPlatform(access)) return view;
  // The platform works on one institute at a time: say which one (an institute admin already knows)
  const institute = await Institute.findById(access.instituteId).select('name slug').lean();
  return { ...view, institute: institute ? { id: String(institute._id), name: institute.name, slug: institute.slug } : null };
};

// ─── lifecycle helpers ────────────────────────────────────────────────────────
/** The institute's current (effective) subscription after persisting any lapse; null when it has none. */
const loadCurrentForAction = async (access) => {
  const now = clock.now();
  let sub = await loadEffective(access.instituteId);
  if (sub) sub = await reconcileSubscription(sub, now);
  if (sub && !isEffectiveStatus(sub.status)) sub = null; // it ended while we were looking
  return { now, sub };
};

const requireCurrent = (sub) => {
  if (!sub) {
    throw AppError.conflict('There is no current subscription for this institute.', { code: 'NO_SUBSCRIPTION' });
  }
  return sub;
};

/** Validate the move against the lifecycle table and apply it, pinned to the status we validated against. */
const applyTransition = async (access, sub, to, patch = {}) => {
  if (!canTransition(sub.status, to)) {
    throw AppError.conflict(`A ${sub.status.replace('_', ' ')} subscription cannot become ${to.replace('_', ' ')}.`, { code: 'INVALID_TRANSITION' });
  }
  const updated = await Subscription.findOneAndUpdate(
    { _id: sub._id, status: sub.status },
    { $set: { status: to, ...patch, updatedBy: access.userId } },
    { new: true, runValidators: true }
  )
    .byTenant(access.instituteId)
    .lean();
  if (!updated) {
    throw AppError.conflict('This subscription was changed by someone else. Reload and try again.', { code: 'STALE_SUBSCRIPTION' });
  }
  return updated;
};

/** Patch of the fields that are modified WITHOUT a status change (cancellation scheduling). */
const applyFlagChange = async (access, sub, patch) => {
  // Pinned to everything the decision was based on: a concurrent cancel / renew makes this match nothing.
  const updated = await Subscription.findOneAndUpdate(
    {
      _id: sub._id,
      status: sub.status,
      cancelAtPeriodEnd: sub.cancelAtPeriodEnd ? true : { $ne: true },
      currentPeriodEnd: sub.currentPeriodEnd === undefined ? null : sub.currentPeriodEnd,
    },
    { $set: { ...patch, updatedBy: access.userId } },
    { new: true, runValidators: true }
  )
    .byTenant(access.instituteId)
    .lean();
  if (!updated) {
    throw AppError.conflict('This subscription was changed by someone else. Reload and try again.', { code: 'STALE_SUBSCRIPTION' });
  }
  return updated;
};

/** A plan a subscription may be started on. Non-platform callers cannot tell a hidden plan from a missing one. */
const loadOfferablePlan = async (access, planId) => {
  const plan = await Plan.findById(planId).lean();
  if (!plan || (plan.status !== PLAN_STATUS.ACTIVE && !isPlatform(access))) throw AppError.notFound('Plan not found.');
  if (plan.status !== PLAN_STATUS.ACTIVE) {
    throw AppError.conflict('This plan is not available for new subscriptions.', { code: 'PLAN_NOT_AVAILABLE' });
  }
  return plan;
};

const isOpenEnded = (plan) => plan.priceMinor === 0; // free plans have no billing period

const periodFor = (plan, from) => ({
  currentPeriodStart: from,
  currentPeriodEnd: isOpenEnded(plan) ? null : addInterval(from, plan.billingInterval),
});

const duplicateToConflict = (err) => {
  if (err && err.code === 11000) {
    return AppError.conflict('This institute already has a current subscription.', { code: 'SUBSCRIPTION_EXISTS' });
  }
  return err;
};

// ─── actions ──────────────────────────────────────────────────────────────────
/** Event fields for a change from `before` to `after`. */
const eventFor = (type, before, reason) => (after) => ({
  type,
  fromStatus: before.status,
  toStatus: after.status,
  fromPlanId: before.planId,
  toPlanId: after.planId,
  reason: reason || '',
});

/** Start a free trial. Once per institute, ever; only on an offered plan that has a trial. */
const startTrial = async (access, body) => {
  assertCan(access, PERMISSIONS.SUBSCRIPTION_START_TRIAL);
  const { planId } = parse(planBodySchema, body);
  const now = clock.now();

  if (await hasAnySubscription(access.instituteId)) {
    throw AppError.conflict('A free trial can only be started once, by an institute that has never had a subscription.', { code: 'TRIAL_NOT_AVAILABLE' });
  }
  const plan = await loadOfferablePlan(access, planId);
  if (!plan.trialDays || plan.trialDays <= 0) {
    throw AppError.conflict('This plan does not include a free trial.', { code: 'PLAN_NOT_TRIALABLE' });
  }

  try {
    await createWithEvent(
      access,
      {
        instituteId: access.instituteId,
        planId: plan._id,
        status: S.TRIALING,
        startedAt: now,
        trialStart: now,
        trialEnd: addDays(now, plan.trialDays),
        createdBy: access.userId,
        updatedBy: access.userId,
      },
      (created) => ({ type: 'TRIAL_STARTED', fromStatus: null, toStatus: S.TRIALING, fromPlanId: null, toPlanId: created.planId })
    );
  } catch (err) {
    throw duplicateToConflict(err);
  }
  return buildView(access, now);
};

/** PLATFORM: create the institute's subscription directly (offline sale, free plan, migration). */
const assignSubscription = async (access, body) => {
  assertCan(access, PERMISSIONS.SUBSCRIPTION_MANAGE);
  const { planId } = parse(planBodySchema, body);
  const { now, sub } = await loadCurrentForAction(access);
  if (sub) throw AppError.conflict('This institute already has a current subscription. Change its plan instead.', { code: 'SUBSCRIPTION_EXISTS' });
  const plan = await loadOfferablePlan(access, planId);

  try {
    await createWithEvent(
      access,
      {
        instituteId: access.instituteId,
        planId: plan._id,
        status: S.ACTIVE,
        startedAt: now,
        ...periodFor(plan, now),
        createdBy: access.userId,
        updatedBy: access.userId,
      },
      (created) => ({ type: 'SUBSCRIPTION_ACTIVATED', fromStatus: null, toStatus: S.ACTIVE, fromPlanId: null, toPlanId: created.planId })
    );
  } catch (err) {
    throw duplicateToConflict(err);
  }
  return buildView(access, now);
};

/** PLATFORM: trialing / past_due / paused → active (optionally on a different plan when converting a trial). */
const activateSubscription = async (access, body) => {
  assertCan(access, PERMISSIONS.SUBSCRIPTION_MANAGE);
  const { planId, reason } = parse(activateBodySchema, body);
  const { now, sub } = await loadCurrentForAction(access);
  requireCurrent(sub);

  let plan = await Plan.findById(sub.planId).lean();
  const patch = { pausedAt: null, pastDueSince: null };

  if (planId && String(planId) !== String(sub.planId)) {
    if (sub.status !== S.TRIALING) throw AppError.conflict('Use "change plan" to move a running subscription to another plan.', { code: 'USE_CHANGE_PLAN' });
    plan = await loadOfferablePlan(access, planId);
    patch.planId = plan._id;
  }

  if (sub.status === S.TRIALING) {
    Object.assign(patch, periodFor(plan, now)); // the paid/free period starts at conversion
  } else if (sub.currentPeriodEnd && new Date(sub.currentPeriodEnd) <= now) {
    throw AppError.conflict('The billing period has already ended. Renew the subscription instead.', { code: 'PERIOD_ENDED' });
  }

  await commitChange(access, sub, () => applyTransition(access, sub, S.ACTIVE, patch), eventFor('SUBSCRIPTION_ACTIVATED', sub, reason));
  return buildView(access, now);
};

/** PLATFORM: active → paused. Access stops; the billing period is not extended. */
const pauseSubscription = async (access, body) => {
  assertCan(access, PERMISSIONS.SUBSCRIPTION_MANAGE);
  const { reason } = parse(reasonBodySchema, body);
  const { now, sub } = await loadCurrentForAction(access);
  requireCurrent(sub);
  await commitChange(access, sub, () => applyTransition(access, sub, S.PAUSED, { pausedAt: now }), eventFor('SUBSCRIPTION_PAUSED', sub, reason));
  return buildView(access, now);
};

/** PLATFORM (future: payment module): active → past_due. Starts the grace window now. */
const markPastDue = async (access, body) => {
  assertCan(access, PERMISSIONS.SUBSCRIPTION_MANAGE);
  const { reason } = parse(reasonBodySchema, body);
  const { now, sub } = await loadCurrentForAction(access);
  requireCurrent(sub);
  await commitChange(access, sub, () => applyTransition(access, sub, S.PAST_DUE, { pastDueSince: now }), eventFor('SUBSCRIPTION_PAST_DUE', sub, reason));
  return buildView(access, now);
};

/** PLATFORM (future: payment module): extend the billing period by one interval and make the subscription active. */
const renewSubscription = async (access, body) => {
  assertCan(access, PERMISSIONS.SUBSCRIPTION_MANAGE);
  const { reason } = parse(reasonBodySchema, body);
  const { now, sub } = await loadCurrentForAction(access);
  requireCurrent(sub);
  if (![S.ACTIVE, S.PAST_DUE, S.PAUSED].includes(sub.status)) {
    throw AppError.conflict(`A ${sub.status.replace('_', ' ')} subscription cannot be renewed.`, { code: 'INVALID_TRANSITION' });
  }
  if (!sub.currentPeriodEnd) throw AppError.conflict('This subscription has no billing period to renew.', { code: 'NOTHING_TO_RENEW' });
  if (sub.cancelAtPeriodEnd) throw AppError.conflict('A cancellation is scheduled. Revoke it before renewing.', { code: 'CANCELLATION_SCHEDULED' });

  const plan = await Plan.findById(sub.planId).lean();
  const start = new Date(sub.currentPeriodEnd) > now ? new Date(sub.currentPeriodEnd) : now; // early renewals extend, late ones restart
  const patch = { currentPeriodStart: start, currentPeriodEnd: addInterval(start, plan.billingInterval), pausedAt: null, pastDueSince: null };

  await commitChange(
    access,
    sub,
    () => (sub.status === S.ACTIVE ? applyFlagChange(access, sub, patch) : applyTransition(access, sub, S.ACTIVE, patch)),
    eventFor('SUBSCRIPTION_RENEWED', sub, reason)
  );
  return buildView(access, now);
};

/** PLATFORM: end the subscription without renewal. */
const expireSubscription = async (access, body) => {
  assertCan(access, PERMISSIONS.SUBSCRIPTION_MANAGE);
  const { reason } = parse(reasonBodySchema, body);
  const { now, sub } = await loadCurrentForAction(access);
  requireCurrent(sub);
  await commitChange(access, sub, () => applyTransition(access, sub, S.EXPIRED, { endedAt: now }), eventFor('SUBSCRIPTION_EXPIRED', sub, reason));
  return buildView(access, now);
};

/**
 * Cancel.
 *   trialing, paused, or an open-ended (free) subscription → cancelled immediately
 *   active / past_due with a billing period              → cancelAtPeriodEnd (access continues until the period ends)
 * Only the platform may cancel a running billing period immediately (`immediately: true`).
 */
const cancelSubscription = async (access, body) => {
  assertCan(access, PERMISSIONS.SUBSCRIPTION_CANCEL);
  const { immediately, reason } = parse(cancelBodySchema, body);
  const { now, sub } = await loadCurrentForAction(access);
  requireCurrent(sub);

  if (immediately && !isPlatform(access)) throw AppError.forbidden('Only the platform can end a running billing period immediately.');
  if (sub.cancelAtPeriodEnd) throw AppError.conflict('A cancellation is already scheduled.', { code: 'ALREADY_CANCELLING' });

  const hasPeriod = !!sub.currentPeriodEnd && [S.ACTIVE, S.PAST_DUE].includes(sub.status);
  if (!hasPeriod || immediately) {
    await commitChange(access, sub, () => applyTransition(access, sub, S.CANCELLED, { cancelledAt: now, endedAt: now }), eventFor('SUBSCRIPTION_CANCELLED', sub, reason));
  } else {
    await commitChange(access, sub, () => applyFlagChange(access, sub, { cancelAtPeriodEnd: true, cancelledAt: now }), eventFor('CANCELLATION_REQUESTED', sub, reason));
  }
  return buildView(access, now);
};

/** Undo a scheduled cancellation while the period is still running. */
const revokeCancellation = async (access, body) => {
  assertCan(access, PERMISSIONS.SUBSCRIPTION_CANCEL);
  parse(emptyBodySchema, body);
  const { now, sub } = await loadCurrentForAction(access);
  requireCurrent(sub);
  if (!sub.cancelAtPeriodEnd) throw AppError.conflict('No cancellation is scheduled.', { code: 'NO_CANCELLATION' });
  await commitChange(access, sub, () => applyFlagChange(access, sub, { cancelAtPeriodEnd: false, cancelledAt: null }), eventFor('CANCELLATION_REVOKED', sub, ''));
  return buildView(access, now);
};

// ─── platform overview ────────────────────────────────────────────────────────
const listSubscriptions = async (access, query = {}) => {
  assertCan(access, PERMISSIONS.SUBSCRIPTION_MANAGE);
  const { status, planId, search, page, limit } = parse(listSubscriptionsQuerySchema, query);
  const now = clock.now();

  const filter = {};
  if (status) filter.status = status;
  if (planId) filter.planId = planId;
  if (search) {
    const rx = new RegExp(escapeRegex(search), 'i');
    const matches = await Institute.find({ $or: [{ name: rx }, { slug: rx }] }).select('_id').limit(500).lean();
    filter.instituteId = { $in: matches.map((m) => m._id) };
  }

  const [subs, total] = await Promise.all([
    Subscription.find(filter).unscoped().sort({ createdAt: -1, _id: -1 }).skip((page - 1) * limit).limit(limit).lean(),
    Subscription.countDocuments(filter).unscoped(),
  ]);
  const [institutes, plans] = await Promise.all([
    Institute.find({ _id: { $in: subs.map((s) => s.instituteId) } }).select('name slug status').lean(),
    Plan.find({ _id: { $in: subs.map((s) => s.planId) } }).lean(),
  ]);
  const instituteById = new Map(institutes.map((i) => [String(i._id), i]));
  const planById = new Map(plans.map((p) => [String(p._id), p]));

  return {
    subscriptions: subs.map((s) => {
      const state = computeState(s, now);
      const inst = instituteById.get(String(s.instituteId));
      return {
        id: String(s._id),
        institute: inst ? { id: String(inst._id), name: inst.name, slug: inst.slug } : { id: String(s.instituteId), name: null, slug: null },
        plan: toPlanSummary(planById.get(String(s.planId)), { platform: true }),
        status: state.effectiveStatus,
        storedStatus: s.status,
        lapsePending: !!state.lapse,
        isCurrent: isEffectiveStatus(s.status),
        trialEnd: s.trialEnd || null,
        currentPeriodEnd: s.currentPeriodEnd || null,
        cancelAtPeriodEnd: !!s.cancelAtPeriodEnd,
        startedAt: s.startedAt,
      };
    }),
    pagination: { total, page, limit, pages: Math.max(1, Math.ceil(total / limit)) },
  };
};

/**
 * PLATFORM: institutes that have no current (effective) subscription — the ones a subscription can be assigned to.
 * Institutes that ended a previous subscription are included (`hadSubscription`), so a lapsed customer can be re-assigned.
 */
const listUnsubscribedInstitutes = async (access, query = {}) => {
  assertCan(access, PERMISSIONS.SUBSCRIPTION_MANAGE);
  const { search, page, limit } = parse(unsubscribedQuerySchema, query);

  const [subscribed, everSubscribed] = await Promise.all([
    Subscription.distinct('instituteId', { status: { $in: [...EFFECTIVE_STATUSES] } }).unscoped(),
    Subscription.distinct('instituteId', {}).unscoped(),
  ]);
  const filter = { _id: { $nin: subscribed } };
  if (search) {
    const rx = new RegExp(escapeRegex(search), 'i');
    filter.$or = [{ name: rx }, { slug: rx }];
  }
  const ever = new Set(everSubscribed.map(String));

  const [institutes, total] = await Promise.all([
    Institute.find(filter).select('name slug status').sort({ name: 1, _id: 1 }).skip((page - 1) * limit).limit(limit).lean(),
    Institute.countDocuments(filter),
  ]);
  return {
    institutes: institutes.map((i) => ({ id: String(i._id), name: i.name, slug: i.slug, status: i.status, hadSubscription: ever.has(String(i._id)) })),
    pagination: { total, page, limit, pages: Math.max(1, Math.ceil(total / limit)) },
  };
};

module.exports = {
  // reads
  getCurrentSubscription,
  listSubscriptions,
  listUnsubscribedInstitutes,
  // actions
  startTrial,
  assignSubscription,
  activateSubscription,
  pauseSubscription,
  markPastDue,
  renewSubscription,
  expireSubscription,
  cancelSubscription,
  revokeCancellation,
  // time-driven
  reconcileSubscription,
  reconcileSubscriptions,
  // shared with later modules / sprints
  loadEffective,
  loadCurrentForAction,
  requireCurrent,
  applyTransition,
  applyFlagChange,
  commitChange,
  eventFor,
  loadLatest,
  loadById,
  hasAnySubscription,
  loadOfferablePlan,
  buildView,
  toPlanSummary,
  isOpenEnded,
};
