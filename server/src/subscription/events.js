// server/src/subscription/events.js
// The ONLY way a subscription event comes into existence. Called by the lifecycle services after a state change;
// nothing exposed over HTTP can create one. Events record who / what / when / from / to / why — never payment data.

const SubscriptionEvent = require('../models/SubscriptionEvent');
const clock = require('./clock');
const { EVENT_TYPES } = require('../models/SubscriptionEvent');

/** Actor of an event: the authenticated user (id + canonical role at the time) or the system (time-driven lapses). */
const actorOf = (access) =>
  access
    ? { actorType: 'user', actorId: access.userId, actorRole: access.role }
    : { actorType: 'system', actorId: null, actorRole: null };

/**
 * @param {{ instituteId, subscriptionId?, type, fromStatus?, toStatus?, fromPlanId?, toPlanId?, reason? }} event
 * @param {object|null} access  null = the system
 */
const recordEvent = async (event, access = null) => {
  if (!EVENT_TYPES.includes(event.type)) throw new TypeError(`Unknown subscription event type "${event.type}"`);
  return SubscriptionEvent.create({
    instituteId: event.instituteId,
    subscriptionId: event.subscriptionId || null,
    type: event.type,
    fromStatus: event.fromStatus || null,
    toStatus: event.toStatus || null,
    fromPlanId: event.fromPlanId || null,
    toPlanId: event.toPlanId || null,
    reason: event.reason || '',
    createdAt: clock.now(), // the same server clock that dates the subscription itself
    ...actorOf(access),
  });
};

/** Human wording for the reason of a time-driven (system) lapse. */
const LAPSE_REASONS = Object.freeze({
  trial_ended: 'The free trial ended.',
  period_ended: 'The billing period ended without renewal.',
  grace_ended: 'The grace period after the billing period ended.',
  cancelled_at_period_end: 'The scheduled cancellation took effect at the end of the billing period.',
});

/** Event type for a persisted lapse to `status`. */
const LAPSE_EVENT = Object.freeze({
  past_due: 'SUBSCRIPTION_PAST_DUE',
  expired: 'SUBSCRIPTION_EXPIRED',
  cancelled: 'SUBSCRIPTION_CANCELLED',
});

module.exports = { recordEvent, actorOf, LAPSE_REASONS, LAPSE_EVENT, EVENT_TYPES };
