// server/src/validators/plan.validator.js
// Input validation for the plan-management API (zod). Bodies are STRICT: `status`, `code` on update,
// `id`, `createdBy`, entitlement values inside the plan body, … are rejected, never ignored.

const { z } = require('zod');
const { PLAN_CODE_REGEX, PLAN_STATUS, BILLING_INTERVAL, MAX_PRICE_MINOR, MAX_TRIAL_DAYS } = require('../subscription/constants');
const { isValidCurrency } = require('../config/localization');
const { parse, objectIdSchema } = require('./branch.validator');

const MSG = {
  name: 'Plan name must be 2–100 characters.',
  code: 'Plan code must be 2–32 characters: A–Z, 0–9 and underscore, starting with a letter.',
  price: 'Price must be a whole number of minor units (e.g. paise), 0 or more — or null for custom pricing.',
  currency: 'Enter a valid ISO-4217 currency code, e.g. INR.',
  trial: `Trial length must be a whole number of days from 0 to ${MAX_TRIAL_DAYS}.`,
  sort: 'Sort order must be a whole number from 0 to 1000.',
};

const fields = {
  name: () => z.string().trim().min(2, MSG.name).max(100, MSG.name),
  code: () => z.string().trim().toUpperCase().refine((v) => PLAN_CODE_REGEX.test(v), MSG.code),
  description: () => z.string().trim().max(500, 'Description cannot exceed 500 characters.'),
  billingInterval: () => z.enum(Object.values(BILLING_INTERVAL), 'Billing interval must be monthly or yearly.'),
  // Integer minor units or null. Floats, strings, negatives are refused — money never arrives as a float.
  priceMinor: () => z.number(MSG.price).int(MSG.price).min(0, MSG.price).max(MAX_PRICE_MINOR, MSG.price).nullable(),
  currency: () => z.string().trim().toUpperCase().refine(isValidCurrency, MSG.currency),
  trialDays: () => z.number(MSG.trial).int(MSG.trial).min(0, MSG.trial).max(MAX_TRIAL_DAYS, MSG.trial),
  sortOrder: () => z.number(MSG.sort).int(MSG.sort).min(0, MSG.sort).max(1000, MSG.sort),
};

const required = (schema) => z.preprocess((v) => (v === undefined || v === null ? '' : v), schema);
const hasAnyValue = (obj) => Object.values(obj).some((v) => v !== undefined);

const createPlanSchema = z.strictObject({
  name: required(fields.name()),
  code: required(fields.code()),
  description: fields.description().optional(),
  billingInterval: fields.billingInterval().optional(),
  priceMinor: fields.priceMinor(),
  currency: required(fields.currency()),
  trialDays: fields.trialDays().optional(),
  sortOrder: fields.sortOrder().optional(),
});

// `code` is immutable and `status` changes only through the lifecycle actions.
const updatePlanSchema = z
  .strictObject({
    name: fields.name().optional(),
    description: fields.description().optional(),
    billingInterval: fields.billingInterval().optional(),
    priceMinor: fields.priceMinor().optional(),
    currency: fields.currency().optional(),
    trialDays: fields.trialDays().optional(),
    sortOrder: fields.sortOrder().optional(),
  })
  .refine(hasAnyValue, 'Provide at least one field to update.');

// The entitlement set is validated key by key in subscription/entitlements.js (keys contain dots).
// Deliberately NOT z.record(): zod builds its result with plain assignment, which silently DROPS a "__proto__" key — a body that
// carried one was read as a smaller (even empty) set and wiped the plan's entitlements instead of failing. The raw object goes
// to parseEntitlementInput, which inspects every own key and rejects what is not in the catalog.
const entitlementsBodySchema = z.strictObject({
  entitlements: z.custom((v) => v !== null && typeof v === 'object' && !Array.isArray(v), 'Entitlements must be an object.'),
});

const listPlansQuerySchema = z.object({
  status: z.enum(Object.values(PLAN_STATUS), 'Status must be active, inactive or archived.').optional(),
  search: z.string().trim().max(100, 'Search text is too long.').optional(),
  page: z.coerce.number('Page must be a number.').int().min(1).max(100000).default(1),
  limit: z.coerce.number('Limit must be a number.').int().min(1).max(100).default(50),
});

module.exports = {
  parse,
  objectIdSchema,
  createPlanSchema,
  updatePlanSchema,
  entitlementsBodySchema,
  listPlansQuerySchema,
};
