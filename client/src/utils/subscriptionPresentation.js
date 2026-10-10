// client/src/utils/subscriptionPresentation.js
// How subscription data is presented. PURE (no imports), so it is unit-tested in Node against the server's vocabulary.
// Nothing here decides what a user may do: the server returns `actions` and re-checks every request. These maps only
// turn the server's codes into words, badges and confirmation copy.

// ─── status ───────────────────────────────────────────────────────────────────
// Meaning is carried by the LABEL (and the description), never by colour alone.
export const STATUS_META = Object.freeze({
  trialing:  { label: 'Free trial', variant: 'info',    description: 'You are exploring DIKSHA on a free trial.' },
  active:    { label: 'Active',     variant: 'success', description: 'Your subscription is active.' },
  past_due:  { label: 'Past due',   variant: 'warning', description: 'Your billing period has ended. Access continues for a short grace period.' },
  paused:    { label: 'Paused',     variant: 'warning', description: 'Your subscription is paused. Contact support to resume it.' },
  cancelled: { label: 'Cancelled',  variant: 'default', description: 'Your subscription was cancelled.' },
  expired:   { label: 'Expired',    variant: 'error',   description: 'Your subscription has ended.' },
});

export const statusMeta = (status) => STATUS_META[status] || { label: 'No subscription', variant: 'default', description: 'Your institute does not have a subscription.' };

export const PLAN_STATUS_META = Object.freeze({
  active:   { label: 'On offer',  variant: 'success', description: 'Visible to institutes and available for new subscriptions.' },
  inactive: { label: 'Draft',     variant: 'default', description: 'Not visible to institutes yet.' },
  archived: { label: 'Archived',  variant: 'default', description: 'Retired. Existing subscriptions keep working; no new ones.' },
});

export const planStatusMeta = (status) => PLAN_STATUS_META[status] || { label: status || 'Unknown', variant: 'default', description: '' };

// ─── why access is denied ─────────────────────────────────────────────────────
export const DENIAL_MESSAGES = Object.freeze({
  SUBSCRIPTION_REQUIRED: 'Your institute does not have an active subscription.',
  TRIAL_EXPIRED: 'Your free trial has ended.',
  SUBSCRIPTION_PAUSED: 'Your subscription is paused.',
  SUBSCRIPTION_INACTIVE: 'Your subscription has ended.',
  FEATURE_UNAVAILABLE: 'This feature is not included in your current plan.',
  PLAN_LIMIT_REACHED: 'You have reached a limit of your current plan.',
  USAGE_UNKNOWN: 'We could not verify your current usage. Please try again later.',
});

export const SUBSCRIPTION_GATE_CODES = Object.freeze(Object.keys(DENIAL_MESSAGES));

/** Is this API error code one of the "your plan does not allow this" gates? */
export const isPlanGate = (code) => typeof code === 'string' && SUBSCRIPTION_GATE_CODES.includes(code);

/**
 * Friendly, actionable wording for a gate error. `info` is the result of describeError().
 * Never invents numbers: it only repeats what the server sent in `details`.
 */
export const describeGate = (info) => {
  const code = info && info.code;
  if (!isPlanGate(code)) return null;
  const details = (info && info.details) || {};
  if (code === 'PLAN_LIMIT_REACHED' && Number.isInteger(details.limit)) {
    return {
      code,
      title: 'Plan limit reached',
      message: info.message || DENIAL_MESSAGES[code],
      hint: `Your plan allows ${details.limit}. Request a plan change, or free up a place and try again.`,
    };
  }
  return { code, title: gateTitle(code), message: info.message || DENIAL_MESSAGES[code], hint: gateHint(code) };
};

const gateTitle = (code) => ({
  SUBSCRIPTION_REQUIRED: 'Subscription needed',
  TRIAL_EXPIRED: 'Your trial has ended',
  SUBSCRIPTION_PAUSED: 'Subscription paused',
  SUBSCRIPTION_INACTIVE: 'Subscription ended',
  FEATURE_UNAVAILABLE: 'Not in your plan',
  PLAN_LIMIT_REACHED: 'Plan limit reached',
  USAGE_UNKNOWN: 'Could not check your plan',
}[code] || 'Not available');

const gateHint = (code) => ({
  SUBSCRIPTION_REQUIRED: 'Start a free trial or ask the DIKSHA team to set up your plan.',
  TRIAL_EXPIRED: 'Ask the DIKSHA team to activate a plan. Your data is safe and can still be viewed.',
  SUBSCRIPTION_PAUSED: 'Contact the DIKSHA team to resume it. Your data is safe and can still be viewed.',
  SUBSCRIPTION_INACTIVE: 'Ask the DIKSHA team to set up a plan. Your data is safe and can still be viewed.',
  FEATURE_UNAVAILABLE: 'Request a plan change to get this feature.',
  PLAN_LIMIT_REACHED: 'Request a plan change, or free up a place and try again.',
  USAGE_UNKNOWN: 'Try again in a moment.',
}[code] || '');

// ─── usage ────────────────────────────────────────────────────────────────────
/** 'ok' | 'near' (≥ 80 %) | 'full' (≥ 100 %) | 'unlimited' | 'unknown'. */
export const usageLevel = (entitlement) => {
  if (!entitlement || entitlement.type !== 'number') return 'unknown';
  if (entitlement.limit === null) return 'unlimited';
  if (entitlement.used === null || entitlement.used === undefined) return 'unknown';
  if (entitlement.limit === 0) return entitlement.used > 0 ? 'full' : 'ok';
  const ratio = entitlement.used / entitlement.limit;
  if (ratio >= 1) return 'full';
  if (ratio >= 0.8) return 'near';
  return 'ok';
};

/** Whole percentage 0–100 for a progress bar (0 when it cannot be computed). */
export const usagePercent = (entitlement) => {
  if (!entitlement || entitlement.type !== 'number' || entitlement.limit === null || entitlement.used === null || entitlement.used === undefined) return 0;
  if (entitlement.limit === 0) return entitlement.used > 0 ? 100 : 0;
  return Math.min(100, Math.max(0, Math.round((entitlement.used / entitlement.limit) * 100)));
};

const fmt = (n) => new Intl.NumberFormat('en-IN').format(n);

/** "3 of 5 branches", "12 students (unlimited)", "Not measured yet". */
export const usageText = (entitlement) => {
  const unit = entitlement.unit ? ` ${entitlement.unit}` : '';
  if (entitlement.limit === null) {
    return entitlement.used === null || entitlement.used === undefined ? 'Unlimited' : `${fmt(entitlement.used)}${unit} used · unlimited`;
  }
  if (entitlement.used === null || entitlement.used === undefined) return `Up to ${fmt(entitlement.limit)}${unit}`;
  return `${fmt(entitlement.used)} of ${fmt(entitlement.limit)}${unit}`;
};

/** The limit as a short phrase for plan comparison: "5", "Unlimited", "None". */
export const limitText = (entitlement) => {
  if (entitlement.limit === null) return 'Unlimited';
  if (entitlement.limit === 0) return 'None';
  return `${fmt(entitlement.limit)}${entitlement.unit === 'MB' ? ' MB' : ''}`;
};

export const LEVEL_STYLES = Object.freeze({
  ok: { bar: 'bg-primary-600', text: 'text-slate-600', note: '' },
  near: { bar: 'bg-amber-500', text: 'text-amber-800', note: 'Almost at your limit' },
  full: { bar: 'bg-red-500', text: 'text-red-800', note: 'Limit reached' },
  unlimited: { bar: 'bg-green-500', text: 'text-slate-600', note: '' },
  unknown: { bar: 'bg-slate-300', text: 'text-slate-500', note: '' },
});

// ─── history ──────────────────────────────────────────────────────────────────
export const EVENT_LABELS = Object.freeze({
  TRIAL_STARTED: 'Free trial started',
  SUBSCRIPTION_ACTIVATED: 'Subscription activated',
  SUBSCRIPTION_RENEWED: 'Subscription renewed',
  SUBSCRIPTION_PAUSED: 'Subscription paused',
  SUBSCRIPTION_PAST_DUE: 'Marked past due',
  PLAN_CHANGE_REQUESTED: 'Plan change requested',
  PLAN_CHANGED: 'Plan changed',
  CANCELLATION_REQUESTED: 'Cancellation scheduled',
  CANCELLATION_REVOKED: 'Cancellation revoked',
  SUBSCRIPTION_CANCELLED: 'Subscription cancelled',
  SUBSCRIPTION_EXPIRED: 'Subscription expired',
});

export const eventLabel = (type) => EVENT_LABELS[type] || 'Subscription updated';

export const EVENT_ACTORS = Object.freeze({ system: 'Automatically', platform: 'DIKSHA team', institute: 'Your institute' });

/** "Free trial → Professional" style summary of a history entry. */
export const eventDetail = (event) => {
  if (event.fromPlan && event.toPlan && event.fromPlan.id !== event.toPlan.id) return `${event.fromPlan.name} → ${event.toPlan.name}`;
  if (event.toPlan) return event.toPlan.name;
  return '';
};

// ─── actions (institute self-service + platform) ──────────────────────────────
// `confirm` copy is shown in a dialog before anything is sent. `reason` = the dialog offers an optional note.
export const ACTION_META = Object.freeze({
  trial:                { label: 'Start free trial',      kind: 'primary' },
  cancel:               { label: 'Cancel at period end',  kind: 'secondary', dangerous: true, reason: true, title: 'Cancel this subscription?', confirm: 'Cancel at period end',
    message: 'Your subscription stays active until the end of the current period and is then cancelled. You can revoke the cancellation before then.' },
  'revoke-cancellation':{ label: 'Keep my subscription',  kind: 'secondary', title: 'Keep your subscription?', confirm: 'Keep subscription',
    message: 'The scheduled cancellation will be removed and your subscription will continue.' },
  'plan-change-request':{ label: 'Request plan change',   kind: 'secondary' },
  assign:               { label: 'Assign plan',           kind: 'primary' },
  activate:             { label: 'Activate',              kind: 'primary',   title: 'Activate this subscription?', confirm: 'Activate',
    message: 'The subscription becomes active and a new billing period starts today.' },
  pause:                { label: 'Pause',                 kind: 'secondary', reason: true, title: 'Pause this subscription?', confirm: 'Pause',
    message: 'The institute loses access to plan features until the subscription is activated again. Its data is kept.' },
  'past-due':           { label: 'Mark past due',         kind: 'secondary', reason: true, title: 'Mark as past due?', confirm: 'Mark past due',
    message: 'The institute keeps access during the grace period and is then expired.' },
  renew:                { label: 'Renew period',          kind: 'secondary', reason: true, title: 'Renew the billing period?', confirm: 'Renew',
    message: 'A new billing period starts from the end of the current one. Record this only after the payment was received.' },
  expire:               { label: 'Expire now',            kind: 'danger',    reason: true, title: 'Expire this subscription now?', confirm: 'Expire now', dangerous: true,
    message: 'The subscription ends immediately and the institute loses access to plan features. This cannot be undone; a new subscription would have to be assigned.' },
  'change-plan':        { label: 'Change plan',           kind: 'secondary' },
});

export const actionLabel = (action) => (ACTION_META[action] ? ACTION_META[action].label : action);

// ─── dates ────────────────────────────────────────────────────────────────────
export const formatDate = (value, locale) => {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleDateString(locale, { day: 'numeric', month: 'short', year: 'numeric' });
};

export const formatDateTime = (value, locale) => {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleString(locale, { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' });
};

// ─── plans ────────────────────────────────────────────────────────────────────
/** Is this entitlement part of the plan? (A boolean that is on, or a limit that is not zero.) */
export const isIncluded = (entitlement) => (entitlement.type === 'boolean' ? entitlement.enabled === true : entitlement.limit !== 0);

/** The price as people read it: "₹999.00", "Free", "Custom pricing". Uses the server's formatted value. */
export const priceText = (plan) => {
  if (plan.priceMinor === null || plan.priceMinor === undefined) return 'Custom pricing';
  if (plan.priceMinor === 0) return 'Free';
  return plan.priceFormatted || '';
};

/** "per month" / "per year" — empty for free and custom plans, where an interval means nothing to the buyer. */
export const intervalText = (plan) => {
  if (!plan.priceMinor) return '';
  return plan.billingInterval === 'yearly' ? 'per year' : 'per month';
};

/** One line under the price: "14-day free trial" or ''. */
export const trialText = (plan) => (plan.trialDays > 0 ? `${plan.trialDays}-day free trial` : '');
