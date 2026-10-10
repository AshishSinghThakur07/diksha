// server/src/subscription/constants.js
// Controlled vocabularies for the SaaS subscription domain (Module 07).

const PLAN_STATUS = Object.freeze({
  ACTIVE:   'active',
  INACTIVE: 'inactive',
  ARCHIVED: 'archived',
});

const BILLING_INTERVAL = Object.freeze({
  MONTHLY: 'monthly',
  YEARLY:  'yearly',
});

const SUBSCRIPTION_STATUS = Object.freeze({
  TRIALING:  'trialing',
  ACTIVE:    'active',
  PAST_DUE:  'past_due',
  PAUSED:    'paused',
  CANCELLED: 'cancelled',
  EXPIRED:   'expired',
});

// Statuses that count as "the institute's current subscription" (at most ONE per institute — partial unique index).
const EFFECTIVE_STATUSES = Object.freeze([
  SUBSCRIPTION_STATUS.TRIALING,
  SUBSCRIPTION_STATUS.ACTIVE,
  SUBSCRIPTION_STATUS.PAST_DUE,
  SUBSCRIPTION_STATUS.PAUSED,
]);

const TERMINAL_STATUSES = Object.freeze([SUBSCRIPTION_STATUS.CANCELLED, SUBSCRIPTION_STATUS.EXPIRED]);

// Plan code: stable identifier, e.g. FREE, STARTER, PRO_PLUS
const PLAN_CODE_REGEX = /^[A-Z][A-Z0-9_]{1,31}$/;

const MAX_PRICE_MINOR = 1_000_000_000_000; // 10^12 minor units — far beyond any real price, well inside 2^53
const MAX_TRIAL_DAYS = 365;

module.exports = {
  PLAN_STATUS,
  BILLING_INTERVAL,
  SUBSCRIPTION_STATUS,
  EFFECTIVE_STATUSES,
  TERMINAL_STATUSES,
  PLAN_CODE_REGEX,
  MAX_PRICE_MINOR,
  MAX_TRIAL_DAYS,
};
