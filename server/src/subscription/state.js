// server/src/subscription/state.js
// Effective state of a subscription at a moment in time — PURE (no database, no hidden clock).
//
// The stored `status` is what was last persisted. Time passes without anyone writing, so the state that matters for
// access is COMPUTED on every read from the stored record and the server clock:
//
//   trialing  and now ≥ trialEnd                                  → expired     (trial ended)
//   active    and now ≥ periodEnd and cancelAtPeriodEnd           → cancelled   (cancellation took effect)
//   active    and now ≥ periodEnd                                 → past_due    (period ended without renewal; grace starts at periodEnd)
//   past_due  and cancelAtPeriodEnd and now ≥ periodEnd           → cancelled
//   past_due  and now ≥ pastDueSince + grace                      → expired
//
// `reconcileSubscriptions()` persists these lapses; because the effective state is computed on read, access is correct
// even if the reconcile job has not run yet.

const { SUBSCRIPTION_STATUS: S } = require('./constants');
const { addDays, getGraceDays, DAY_MS } = require('./time');

const ENTITLED_STATUSES = Object.freeze([S.TRIALING, S.ACTIVE, S.PAST_DUE]);

const toDate = (v) => (v ? new Date(v) : null);

/**
 * @param {object|null} subscription  stored record (lean or document); null = the institute has none
 * @param {Date} now                  server clock
 * @param {{ graceDays?: number }} [options]
 */
const computeState = (subscription, now, { graceDays = getGraceDays() } = {}) => {
  if (!subscription) {
    return {
      hasSubscription: false,
      storedStatus: null,
      effectiveStatus: null,
      lapse: null,
      isEntitled: false,
      isTrialActive: false,
      trialDaysLeft: null,
      periodEndsAt: null,
      graceEndsAt: null,
      cancelsAtPeriodEnd: false,
      denial: { code: 'SUBSCRIPTION_REQUIRED', message: 'Your institute does not have an active subscription.' },
    };
  }

  const stored = subscription.status;
  const trialEnd = toDate(subscription.trialEnd);
  const periodEnd = toDate(subscription.currentPeriodEnd);
  const cancelAtEnd = subscription.cancelAtPeriodEnd === true;

  let effective = stored;
  let lapse = null;
  let pastDueSince = toDate(subscription.pastDueSince);

  if (stored === S.TRIALING) {
    if (trialEnd && now >= trialEnd) {
      effective = S.EXPIRED;
      lapse = { to: S.EXPIRED, reason: 'trial_ended', at: trialEnd };
    }
  } else if (stored === S.ACTIVE) {
    if (periodEnd && now >= periodEnd) {
      if (cancelAtEnd) {
        effective = S.CANCELLED;
        lapse = { to: S.CANCELLED, reason: 'cancelled_at_period_end', at: periodEnd };
      } else {
        pastDueSince = periodEnd; // the grace window starts when the period ended
        if (now >= addDays(pastDueSince, graceDays)) {
          effective = S.EXPIRED;
          lapse = { to: S.EXPIRED, reason: 'grace_ended', at: addDays(pastDueSince, graceDays) };
        } else {
          effective = S.PAST_DUE;
          lapse = { to: S.PAST_DUE, reason: 'period_ended', at: periodEnd };
        }
      }
    }
  } else if (stored === S.PAST_DUE) {
    if (cancelAtEnd && periodEnd && now >= periodEnd) {
      effective = S.CANCELLED;
      lapse = { to: S.CANCELLED, reason: 'cancelled_at_period_end', at: periodEnd };
    } else {
      const since = pastDueSince || periodEnd || toDate(subscription.updatedAt);
      if (since && now >= addDays(since, graceDays)) {
        effective = S.EXPIRED;
        lapse = { to: S.EXPIRED, reason: 'grace_ended', at: addDays(since, graceDays) };
      }
      pastDueSince = since;
    }
  }

  const isEntitled = ENTITLED_STATUSES.includes(effective);
  const isTrialActive = effective === S.TRIALING;
  const graceBase = effective === S.PAST_DUE ? pastDueSince : null;

  let denial = null;
  if (!isEntitled) {
    if (effective === S.PAUSED) {
      denial = { code: 'SUBSCRIPTION_PAUSED', message: 'Your subscription is paused.' };
    } else if (effective === S.EXPIRED && (lapse ? lapse.reason === 'trial_ended' : !subscription.currentPeriodStart)) {
      denial = { code: 'TRIAL_EXPIRED', message: 'Your free trial has ended.' };
    } else {
      denial = { code: 'SUBSCRIPTION_INACTIVE', message: 'Your subscription has ended.' };
    }
  }

  return {
    hasSubscription: true,
    storedStatus: stored,
    effectiveStatus: effective,
    lapse, // what reconcile would persist (null = stored state is current)
    isEntitled,
    isTrialActive,
    trialDaysLeft: isTrialActive && trialEnd ? Math.max(0, Math.ceil((trialEnd.getTime() - now.getTime()) / DAY_MS)) : null,
    periodEndsAt: periodEnd,
    graceEndsAt: graceBase ? addDays(graceBase, graceDays) : null,
    cancelsAtPeriodEnd: cancelAtEnd && ENTITLED_STATUSES.includes(effective),
    denial,
  };
};

module.exports = { computeState, ENTITLED_STATUSES };
