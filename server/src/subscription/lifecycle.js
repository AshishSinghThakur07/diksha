// server/src/subscription/lifecycle.js
// Subscription lifecycle — the ONLY place status transition rules live (see docs/modules/module-07/LIFECYCLE.md).
//
//   TRIALING  ──► ACTIVE | EXPIRED | CANCELLED
//   ACTIVE    ──► PAST_DUE | PAUSED | CANCELLED | EXPIRED
//   PAST_DUE  ──► ACTIVE | CANCELLED | EXPIRED
//   PAUSED    ──► ACTIVE | CANCELLED
//   CANCELLED, EXPIRED  terminal (a NEW subscription may be created; history is kept)
//
// The client can never send a status: transitions are made only by the named actions in the subscription service,
// each of which passes through assertTransition().

const { SUBSCRIPTION_STATUS: S, EFFECTIVE_STATUSES } = require('./constants');

const TRANSITIONS = Object.freeze({
  [S.TRIALING]:  Object.freeze([S.ACTIVE, S.EXPIRED, S.CANCELLED]),
  [S.ACTIVE]:    Object.freeze([S.PAST_DUE, S.PAUSED, S.CANCELLED, S.EXPIRED]),
  [S.PAST_DUE]:  Object.freeze([S.ACTIVE, S.CANCELLED, S.EXPIRED]),
  [S.PAUSED]:    Object.freeze([S.ACTIVE, S.CANCELLED]),
  [S.CANCELLED]: Object.freeze([]),
  [S.EXPIRED]:   Object.freeze([]),
});

const isKnownStatus = (status) => typeof status === 'string' && Object.hasOwn(TRANSITIONS, status);

const canTransition = (from, to) => isKnownStatus(from) && TRANSITIONS[from].includes(to);

const isTerminal = (status) => isKnownStatus(status) && TRANSITIONS[status].length === 0;

/** Is this the institute's "current" subscription (at most one per institute)? */
const isEffectiveStatus = (status) => EFFECTIVE_STATUSES.includes(status);

module.exports = { TRANSITIONS, isKnownStatus, canTransition, isTerminal, isEffectiveStatus };
