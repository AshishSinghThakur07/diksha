// client/src/utils/dashboardPresentation.js
// How dashboard data is presented. PURE (no imports) so it is unit-tested in Node. Nothing here computes a metric: it only formats what
// the server returned, and it never turns "unknown" into a number — a missing figure is shown as unavailable, never as 0.

const NUMBER = new Intl.NumberFormat('en-IN');

/** 1234 → "1,234". Anything that is not a finite non-negative integer is NOT a count: it returns null so the caller shows "Unavailable". */
export const formatCount = (value) => (Number.isSafeInteger(value) && value >= 0 ? NUMBER.format(value) : null);

export const pluralize = (n, one, many) => `${formatCount(n) ?? '—'} ${n === 1 ? one : many}`;

// ─── empty states of the branch dashboard ─────────────────────────────────────
export const BRANCH_REASONS = Object.freeze({
  NO_BRANCH_ASSIGNED: {
    title: 'You have not been added to a branch yet',
    description: 'Ask your institute administrator to add you to a branch. Your dashboard appears here as soon as you are.',
  },
  NO_OPERATIONAL_BRANCH: {
    title: 'None of your branches is active right now',
    description: 'Your branches are suspended or archived. Ask your institute administrator to activate one.',
  },
  NO_BRANCHES: {
    title: 'Your institute has no branches yet',
    description: 'Create your first branch to see its dashboard.',
  },
});

export const describeBranchReason = (reason) =>
  (typeof reason === 'string' && Object.hasOwn(BRANCH_REASONS, reason) ? BRANCH_REASONS[reason] : { title: 'No branch to show', description: 'There is no branch to show right now.' });

// ─── activity ─────────────────────────────────────────────────────────────────
export const ACTIVITY_SOURCES = Object.freeze({ subscription: 'Subscription', branch: 'Branch' });

export const activitySourceLabel = (source) => (typeof source === 'string' && Object.hasOwn(ACTIVITY_SOURCES, source) ? ACTIVITY_SOURCES[source] : 'Activity');

export const ACTIVITY_ACTORS = Object.freeze({ platform: 'DIKSHA team', institute: 'Your institute', system: 'Automatically' });

export const activityActorLabel = (by) => (typeof by === 'string' && Object.hasOwn(ACTIVITY_ACTORS, by) ? ACTIVITY_ACTORS[by] : null);

/** ISO timestamp → "10 Oct 2026, 2:05 pm"; '' when it is not a usable date (never "Invalid Date"). */
export const formatActivityTime = (iso, locale) => {
  if (typeof iso !== 'string') return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleString(locale, { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' });
};

// ─── setup checklist ──────────────────────────────────────────────────────────
/** "2 of 3 steps complete" — the same words a screen reader gets as the progress bar's value text. */
export const checklistSummary = (progress) => {
  if (!progress || !Number.isSafeInteger(progress.total) || progress.total <= 0) return 'No steps to complete right now';
  if (progress.complete >= progress.total) return 'All steps complete';
  return `${progress.complete} of ${progress.total} ${progress.total === 1 ? 'step' : 'steps'} complete`;
};

// ─── platform alerts ──────────────────────────────────────────────────────────
export const ALERT_TONES = Object.freeze({
  warning: { label: 'Needs attention', variant: 'warning' },
  info: { label: 'For your information', variant: 'info' },
});

export const alertTone = (severity) => (typeof severity === 'string' && Object.hasOwn(ALERT_TONES, severity) ? ALERT_TONES[severity] : ALERT_TONES.info);

// ─── branches ────────────────────────────────────────────────────────────────
const OBJECT_ID = /^[a-f0-9]{24}$/;

/** The details page of a branch, or null when the id is not one of our ids — a server value can never bend a path. */
export const branchPath = (id) => (typeof id === 'string' && OBJECT_ID.test(id) ? `/dashboard/branches/${id}` : null);

export const BRANCH_STATUS_META = Object.freeze({
  active: { label: 'Active', variant: 'success' },
  suspended: { label: 'Suspended', variant: 'warning' },
  archived: { label: 'Archived', variant: 'default' },
});

export const branchStatusMeta = (status) =>
  (typeof status === 'string' && Object.hasOwn(BRANCH_STATUS_META, status) ? BRANCH_STATUS_META[status] : { label: 'Unknown', variant: 'default' });

/** Why a branch is not operational, in a sentence; null for an operational branch (nothing to warn about). */
export const operationalNote = (branch) => {
  if (!branch || branch.operational === true) return null;
  if (branch.status === 'suspended') return 'This branch is suspended and is not operational right now.';
  if (branch.status === 'archived') return 'This branch is archived and is not operational.';
  return 'This branch is not operational right now.';
};

/** The address as the lines that exist (street, area, "city, state pincode", country) — empty when nothing is set. */
export const addressLines = (address) => {
  if (!address || typeof address !== 'object') return [];
  const clean = (v) => (typeof v === 'string' && v.trim() !== '' ? v.trim() : '');
  const region = [joinLocation(address.city, address.state), clean(address.pincode)].filter(Boolean).join(' ');
  return [clean(address.line1), clean(address.line2), region, clean(address.country)].filter(Boolean);
};

// ─── branch configuration (where each effective setting comes from) ──────────
export const SETTING_LABELS = Object.freeze({ language: 'Language', timezone: 'Time zone', currency: 'Currency' });

export const SETTING_SOURCES = Object.freeze({
  branch: { label: 'Branch override', variant: 'primary' },
  institute: { label: 'From institute', variant: 'default' },
  platform: { label: 'Platform default', variant: 'default' },
});

export const settingSource = (source) =>
  (typeof source === 'string' && Object.hasOwn(SETTING_SOURCES, source) ? SETTING_SOURCES[source] : { label: 'Unknown source', variant: 'default' });

const LANGUAGE_NAMES = Object.freeze({ en: 'English', hi: 'Hindi' });

/** "en" → "English"; any other value as it is; an empty or non-string value is "Not set" (never a guess). */
export const formatSettingValue = (key, value) => {
  if (typeof value !== 'string' || value.trim() === '') return 'Not set';
  if (key === 'language' && Object.hasOwn(LANGUAGE_NAMES, value)) return LANGUAGE_NAMES[value];
  return value;
};

// ─── subscription timing ─────────────────────────────────────────────────────
/**
 * The sentences under the plan name, from what the server computed (it owns the clock — nothing is derived from the browser's time).
 * `formatDate` is injected so this stays import-free; a date it cannot format is left out of the sentence, never shown as "—".
 */
export const describeSubscriptionTiming = (subscription, formatDate) => {
  const lines = [];
  if (!subscription || subscription.hasSubscription !== true) return lines;
  const date = (value) => {
    const out = typeof formatDate === 'function' ? formatDate(value) : '';
    return out && out !== '—' ? out : null;
  };

  if (subscription.trial) {
    const left = subscription.trial.daysLeft;
    const ends = date(subscription.trial.endsAt);
    if (Number.isSafeInteger(left) && left >= 0) lines.push(`${left === 1 ? '1 day' : `${left} days`} left in your free trial${ends ? ` (ends ${ends})` : ''}`);
    else if (ends) lines.push(`Your free trial ends ${ends}`);
  } else {
    const ends = date(subscription.periodEndsAt);
    if (ends) lines.push(`Current period ends ${ends}`);
  }
  if (subscription.cancelsAtPeriodEnd === true) lines.push('Cancellation is scheduled for the end of the current period.');
  return lines;
};

// ─── distributions (platform) ────────────────────────────────────────────────
export const INSTITUTE_STATUS_LABELS = Object.freeze({ active: 'Active', inactive: 'Inactive', suspended: 'Suspended', archived: 'Archived', pending: 'Pending' });

export const instituteStatusLabel = (status) => (typeof status === 'string' && Object.hasOwn(INSTITUTE_STATUS_LABELS, status) ? INSTITUTE_STATUS_LABELS[status] : 'Unknown');

/** `{ key: count }` → `[{ key, label, count }]` in the order the server sent; entries that are not counts are dropped, never shown as 0. */
export const distributionRows = (counts, labelOf) =>
  (counts && typeof counts === 'object' && !Array.isArray(counts)
    ? Object.entries(counts).filter(([, n]) => Number.isSafeInteger(n) && n >= 0).map(([key, count]) => ({ key, label: labelOf(key), count }))
    : []);

/** Whole percentage (0–100) of `count` in `total`; 0 when it cannot be computed. Arithmetic on two real counts — nothing estimated. */
export const sharePercent = (count, total) =>
  (Number.isSafeInteger(count) && Number.isSafeInteger(total) && count >= 0 && total > 0 ? Math.min(100, Math.round((count / total) * 100)) : 0);

// ─── links that come from the server ─────────────────────────────────────────
const SAFE_PATH = /^\/(?!\/)[A-Za-z0-9._~/-]*(\?[A-Za-z0-9._~=&%-]*)?$/;

/**
 * A path the server supplied (quick action, checklist action, alert), or null when it is not a plain in-app path: no scheme, no host,
 * no "//", no backslash, no ".." segment. The server's registry only produces such paths; this makes the client not depend on that.
 */
export const safePath = (value) => (typeof value === 'string' && SAFE_PATH.test(value) && !value.split('?')[0].split('/').includes('..') ? value : null);

// ─── generic ─────────────────────────────────────────────────────────────────
/** "Not set" for an empty string; a non-string is also "Not set". */
export const orNotSet = (value) => (typeof value === 'string' && value.trim() !== '' ? value : 'Not set');

/** "Delhi, Delhi" / "Delhi" / "" — the parts that exist, joined; empty when none. */
export const joinLocation = (city, state) => [city, state].filter((p) => typeof p === 'string' && p.trim() !== '').join(', ');
