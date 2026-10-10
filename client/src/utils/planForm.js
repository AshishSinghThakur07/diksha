// client/src/utils/planForm.js
// Platform plan editor: form values ⇄ API payloads, client-side validation and the plan lifecycle presentation.
// PURE (only imports money.js), unit-tested against the server's rules. Client validation is a convenience for fast
// feedback; the server validates everything again and is the only authority.

import { currencyExponent, minorToMajorText, parseMajorToMinor } from './money.js';

export const PLAN_CODE_REGEX = /^[A-Z][A-Z0-9_]{1,31}$/;
export const MAX_TRIAL_DAYS = 365;
export const MAX_LIMIT = 1_000_000_000;
export const BILLING_INTERVALS = Object.freeze(['monthly', 'yearly']);

export const EMPTY_PLAN_FORM = Object.freeze({
  name: '',
  code: '',
  description: '',
  billingInterval: 'monthly',
  currency: 'INR',
  customPricing: false,
  price: '', // major units as typed, e.g. "999.00"
  trialDays: '0',
  sortOrder: '100',
});

export const planToFormValues = (plan) => ({
  name: plan.name,
  code: plan.code,
  description: plan.description || '',
  billingInterval: plan.billingInterval,
  currency: plan.currency,
  customPricing: plan.priceMinor === null,
  price: plan.priceMinor === null ? '' : minorToMajorText(plan.priceMinor, plan.currency),
  trialDays: String(plan.trialDays),
  sortOrder: String(plan.sortOrder),
});

const wholeNumber = (text, min, max) => {
  const t = String(text).trim();
  if (!/^\d{1,10}$/.test(t)) return null; // 10 digits: the server maximum (1,000,000,000) has 10
  const n = Number(t);
  return n >= min && n <= max ? n : null;
};

/**
 * @returns {{ errors: Record<string,string>, isValid: boolean, normalized: object|null }}
 *   normalized: the values the payload is built from (price already converted to integer minor units, or null)
 */
export const validatePlanForm = (values, { mode = 'create' } = {}) => {
  const errors = {};
  const name = values.name.trim();
  if (name.length < 2 || name.length > 100) errors.name = 'Plan name must be 2–100 characters.';

  const code = values.code.trim().toUpperCase();
  if (mode === 'create' && !PLAN_CODE_REGEX.test(code)) {
    errors.code = 'Use 2–32 characters: A–Z, 0–9 and underscore, starting with a letter.';
  }

  if (values.description.trim().length > 500) errors.description = 'Description cannot exceed 500 characters.';
  if (!BILLING_INTERVALS.includes(values.billingInterval)) errors.billingInterval = 'Choose monthly or yearly.';

  const currency = values.currency.trim().toUpperCase();
  if (currencyExponent(currency) === null) errors.currency = 'Enter a valid currency code, e.g. INR.';

  let priceMinor = null;
  if (!values.customPricing) {
    if (values.price.trim() === '') {
      errors.price = 'Enter a price, or choose custom pricing.';
    } else {
      priceMinor = parseMajorToMinor(values.price, currency);
      if (priceMinor === null) {
        const exponent = currencyExponent(currency);
        errors.price = exponent === null
          ? 'Fix the currency first.'
          : `Enter an amount with at most ${exponent} decimal place${exponent === 1 ? '' : 's'}, e.g. ${exponent === 0 ? '999' : `999.${'0'.repeat(exponent)}`}.`;
      }
    }
  }

  const trialDays = wholeNumber(values.trialDays, 0, MAX_TRIAL_DAYS);
  if (trialDays === null) errors.trialDays = `Enter a whole number of days from 0 to ${MAX_TRIAL_DAYS}.`;
  const sortOrder = wholeNumber(values.sortOrder, 0, 1000);
  if (sortOrder === null) errors.sortOrder = 'Enter a whole number from 0 to 1000.';

  const isValid = Object.keys(errors).length === 0;
  return {
    errors,
    isValid,
    normalized: isValid
      ? { name, code, description: values.description.trim(), billingInterval: values.billingInterval, currency, priceMinor, trialDays, sortOrder }
      : null,
  };
};

/** Create payload: everything the API accepts, nothing it does not (no status, no entitlements, no ids). */
export const toCreatePlanPayload = (n) => ({
  name: n.name,
  code: n.code,
  description: n.description,
  billingInterval: n.billingInterval,
  priceMinor: n.priceMinor,
  currency: n.currency,
  trialDays: n.trialDays,
  sortOrder: n.sortOrder,
});

/**
 * Update payload: only fields that changed. `locked` (plan in use) fields are never sent — the server would refuse them and
 * the person could not have edited them anyway. `code` is immutable and never sent.
 */
export const toUpdatePlanPayload = (n, plan, { locked = false } = {}) => {
  const payload = {};
  if (n.name !== plan.name) payload.name = n.name;
  if (n.description !== (plan.description || '')) payload.description = n.description;
  if (n.trialDays !== plan.trialDays) payload.trialDays = n.trialDays;
  if (n.sortOrder !== plan.sortOrder) payload.sortOrder = n.sortOrder;
  if (!locked) {
    if (n.billingInterval !== plan.billingInterval) payload.billingInterval = n.billingInterval;
    if (n.currency !== plan.currency) payload.currency = n.currency;
    if (n.priceMinor !== plan.priceMinor) payload.priceMinor = n.priceMinor;
  }
  return payload;
};

export const isPlanFormDirty = (initial, values) => Object.keys(initial).some((k) => initial[k] !== values[k]);

/** Server field errors → form field names (they already match; unknown keys are kept so nothing is silently dropped). */
export const mapPlanServerErrors = (fieldErrors = {}) => {
  const out = {};
  for (const [key, message] of Object.entries(fieldErrors)) out[key === 'priceMinor' ? 'price' : key] = message;
  return out;
};

// ─── entitlement editor ───────────────────────────────────────────────────────
/**
 * Plan entitlement list (API) → editable draft keyed by entitlement key:
 *   boolean → { enabled: boolean };  number → { unlimited: boolean, limit: string }
 */
export const entitlementsToDraft = (catalog, planEntitlements = []) => {
  const byKey = new Map(planEntitlements.map((e) => [e.key, e]));
  const draft = {};
  for (const entry of catalog) {
    const current = byKey.get(entry.key);
    if (entry.type === 'boolean') {
      draft[entry.key] = { enabled: Boolean(current && current.enabled) };
    } else {
      const unlimited = Boolean(current && current.limit === null);
      draft[entry.key] = { unlimited, limit: current && current.limit !== null && current.limit !== undefined ? String(current.limit) : '0' };
    }
  }
  return draft;
};

/** Validate a draft → { errors: {key: message}, payload: {key: value}|null } (payload is the API wire format). */
export const draftToEntitlements = (catalog, draft) => {
  const errors = {};
  const payload = {};
  for (const entry of catalog) {
    const d = draft[entry.key];
    if (entry.type === 'boolean') {
      payload[entry.key] = Boolean(d && d.enabled);
    } else if (d && d.unlimited) {
      payload[entry.key] = null;
    } else {
      const n = wholeNumber(d ? d.limit : '', 0, MAX_LIMIT);
      if (n === null) errors[entry.key] = `Enter a whole number from 0 to ${MAX_LIMIT.toLocaleString('en-IN')}, or choose unlimited.`;
      else payload[entry.key] = n;
    }
  }
  return { errors, payload: Object.keys(errors).length === 0 ? payload : null };
};

export const isDraftDirty = (a, b) => JSON.stringify(a) !== JSON.stringify(b);

// ─── plan lifecycle (mirrors server/src/subscription/planLifecycle.js) ────────
export const PLAN_LIFECYCLE = Object.freeze({
  activate: {
    from: ['inactive'], label: 'Put on offer', variant: 'primary', title: 'Put this plan on offer?', confirm: 'Put on offer', done: 'Plan is now on offer.',
    message: 'Institutes will see this plan and it can be assigned to them. Make sure the price and entitlements are right: the price cannot be changed once a subscription uses the plan.',
  },
  deactivate: {
    from: ['active'], label: 'Take off offer', variant: 'secondary', title: 'Take this plan off offer?', confirm: 'Take off offer', done: 'Plan taken off offer.',
    message: 'The plan is hidden from institutes and cannot be assigned. Institutes already on it keep working.',
  },
  archive: {
    from: ['active', 'inactive'], label: 'Archive', variant: 'danger', title: 'Archive this plan?', confirm: 'Archive', done: 'Plan archived.', dangerous: true,
    message: 'An archived plan is retired for good: it is read-only and can never be offered again. Existing subscriptions keep working.',
  },
});

export const availablePlanActions = (status) => Object.keys(PLAN_LIFECYCLE).filter((a) => PLAN_LIFECYCLE[a].from.includes(status));
