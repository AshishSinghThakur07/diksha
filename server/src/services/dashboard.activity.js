// server/src/services/dashboard.activity.js
// Recent activity of the dashboards — built ONLY from sources that can prove what they claim:
//
//   subscription_events   an append-only history (Module 07); read through the audience-safe events service, so an institute never sees
//                         the platform's internal notes or actor identities
//   branches.createdAt    the creation of a branch is proven by its creation timestamp
//
// There is no institute / branch audit log in the product yet, so nothing here claims to know WHAT changed on an update or WHO did
// it: `updatedAt` is not an event. When an audit service exists it replaces these sources; the item contract stays the same.
//
// Item:  { id, source: 'subscription'|'branch', type, title, detail, at (ISO string), by: 'platform'|'institute'|'system'|null }
// Sorted by `at` (newest first, id as the tie-break so the order is stable), limited, and merged in memory from at most `limit` rows
// per source — no N+1 and no unbounded read.

const MAX_ITEMS = 10;

// Wording lives on the server so the DTO is self-describing and the client cannot drift. A test asserts every event type is labelled.
const SUBSCRIPTION_TITLES = Object.freeze({
  TRIAL_STARTED: 'Free trial started',
  SUBSCRIPTION_ACTIVATED: 'Subscription activated',
  SUBSCRIPTION_RENEWED: 'Subscription renewed',
  SUBSCRIPTION_PAUSED: 'Subscription paused',
  SUBSCRIPTION_PAST_DUE: 'Subscription marked past due',
  PLAN_CHANGE_REQUESTED: 'Plan change requested',
  PLAN_CHANGED: 'Plan changed',
  CANCELLATION_REQUESTED: 'Cancellation scheduled',
  CANCELLATION_REVOKED: 'Cancellation revoked',
  SUBSCRIPTION_CANCELLED: 'Subscription cancelled',
  SUBSCRIPTION_EXPIRED: 'Subscription expired',
});

// A missing timestamp must stay missing: `new Date(null)` is 1970-01-01, which would put an invented event in the feed.
const toIso = (value) => {
  if (value === null || value === undefined || value === '') return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
};

/** subscriptionEvents.service DTO → activity item (null when the timestamp is unusable). */
const fromSubscriptionEvent = (event) => {
  const at = toIso(event.createdAt);
  if (!at) return null;
  const planChange = event.fromPlan && event.toPlan && event.fromPlan.id !== event.toPlan.id ? `${event.fromPlan.name} → ${event.toPlan.name}` : null;
  return {
    id: `subscription:${event.id}`,
    source: 'subscription',
    type: event.type,
    title: SUBSCRIPTION_TITLES[event.type] || 'Subscription updated',
    detail: planChange || (event.toPlan ? event.toPlan.name : '') || '',
    at,
    by: event.by || null,
  };
};

/** A branch document (lean) → "branch created" item. */
const fromBranchCreation = (branch) => {
  const at = toIso(branch.createdAt);
  if (!at) return null;
  return {
    id: `branch:${String(branch._id)}`,
    source: 'branch',
    type: 'BRANCH_CREATED',
    title: 'Branch created',
    detail: branch.name || '',
    at,
    by: null,
  };
};

/**
 * Merge already-limited sources into one feed. Pure.
 * @param {{ subscriptionEvents?: object[], branches?: object[], limit?: number }} sources
 */
const mergeActivity = ({ subscriptionEvents = [], branches = [], limit = MAX_ITEMS } = {}) => {
  const cap = Number.isInteger(limit) && limit > 0 ? Math.min(limit, MAX_ITEMS) : MAX_ITEMS;
  return [...subscriptionEvents.map(fromSubscriptionEvent), ...branches.map(fromBranchCreation)]
    .filter(Boolean)
    .sort((a, b) => (a.at === b.at ? (a.id < b.id ? 1 : -1) : a.at < b.at ? 1 : -1))
    .slice(0, cap);
};

module.exports = { mergeActivity, fromSubscriptionEvent, fromBranchCreation, SUBSCRIPTION_TITLES, MAX_ITEMS };
