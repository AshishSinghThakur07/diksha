// server/src/validators/branch.validator.js
// Input validation for the Branch API (zod). The SERVER is the authority: the client mirrors these
// rules for UX only.
//
// Body schemas are STRICT: unknown keys (instituteId, createdBy, status, isHeadOffice, role, …) are
// rejected, never silently ignored — that is the mass-assignment defence. Query schemas strip unknown
// keys instead (a stray ?instituteId= on a list request must not change what is returned).

const { z } = require('zod');
const AppError = require('../utils/AppError');
const { BRANCH_CODE_REGEX, BRANCH_STATUS } = require('../models/Branch');
const { LANGUAGES, DATE_FORMATS, TIME_FORMATS, SETTING_KEYS, isValidTimezone, isValidCurrency } = require('../config/localization');

const SLUG_REGEX  = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE_REGEX = /^[6-9]\d{9}$/;
const PINCODE_REGEX = /^\d{6}$/;
const OBJECT_ID_REGEX = /^[a-f\d]{24}$/i;

// ─── Normalizers ──────────────────────────────────────────────────────────────
/** "+91 98765-43210", "098765 43210", "919876543210" → "9876543210" (validation happens afterwards). */
const normalizePhone = (value) => {
  let s = value.replace(/[\s\-().]/g, '');
  if (s.startsWith('+91')) s = s.slice(3);
  else if (/^91\d{10}$/.test(s)) s = s.slice(2);
  else if (/^0\d{10}$/.test(s)) s = s.slice(1);
  return s;
};

/** Unicode-safe, URL-safe slug. "Lucknow — Main Branch!" → "lucknow-main-branch". */
const slugify = (value) =>
  String(value)
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80)
    .replace(/-+$/g, '');

// ─── Field definitions ────────────────────────────────────────────────────────
const MSG = {
  name:    'Branch name must be 2–200 characters.',
  code:    'Branch code must be 1–10 characters: letters or digits, with hyphens allowed inside.',
  slug:    'Slug may contain lowercase letters, numbers and single hyphens (max 80 characters).',
  phone:   'Enter a valid 10-digit Indian mobile number.',
  email:   'Enter a valid email address.',
  pincode: 'PIN code must be exactly 6 digits.',
};

const text = (max, label) => z.string().trim().max(max, `${label} cannot exceed ${max} characters.`);

const fields = {
  name: () => z.string().trim().min(2, MSG.name).max(200, MSG.name),
  code: () => z.string().trim().toUpperCase().refine((v) => BRANCH_CODE_REGEX.test(v), MSG.code),
  slug: () => z.string().trim().toLowerCase().refine((v) => v.length <= 80 && SLUG_REGEX.test(v), MSG.slug),
  description: () => text(1000, 'Description'),
  phone: () => z.string().trim().transform(normalizePhone).refine((v) => v === '' || PHONE_REGEX.test(v), MSG.phone),
  email: () =>
    z.string().trim().toLowerCase().refine((v) => v === '' || (v.length <= 254 && EMAIL_REGEX.test(v)), MSG.email),
  pincode: () => z.string().trim().refine((v) => v === '' || PINCODE_REGEX.test(v), MSG.pincode),
};

/** A required field: a missing/null value is reported with the field's own message, not zod's generic one. */
const required = (schema) => z.preprocess((v) => (v === undefined || v === null ? '' : v), schema);

const addressSchema = z
  .strictObject({
    line1:   text(200, 'Address line 1'),
    line2:   text(200, 'Address line 2'),
    city:    text(100, 'City'),
    state:   text(100, 'State'),
    pincode: fields.pincode(),
    country: text(100, 'Country'),
  })
  .partial();

const contactPersonSchema = z
  .strictObject({
    name:  text(100, 'Contact person name'),
    phone: fields.phone(),
  })
  .partial();

// ─── Request schemas ──────────────────────────────────────────────────────────
// null is a real value ("clear this override"); only undefined means "not provided".
const hasAnyValue = (obj) => Object.values(obj).some((v) => v !== undefined);

const createBranchSchema = z.strictObject({
  name:          required(fields.name()),
  code:          required(fields.code()),
  slug:          fields.slug().optional(), // generated from the name when omitted
  description:   fields.description().optional(),
  phone:         fields.phone().optional(),
  email:         fields.email().optional(),
  contactPerson: contactPersonSchema.optional(),
  address:       addressSchema.optional(),
});

const updateBranchSchema = z
  .strictObject({
    name:          fields.name().optional(),
    code:          fields.code().optional(),
    slug:          fields.slug().optional(),
    description:   fields.description().optional(),
    phone:         fields.phone().optional(),
    email:         fields.email().optional(),
    contactPerson: contactPersonSchema.optional(),
    address:       addressSchema.optional(),
  })
  .refine(hasAnyValue, 'Provide at least one field to update.');

// Lifecycle actions carry no payload: the action itself implies the target status.
const emptyBodySchema = z.strictObject({});

const SORTS = ['name', '-name', 'code', '-code', 'createdAt', '-createdAt', 'status', '-status'];

const listQuerySchema = z.object({
  search: z.string().trim().max(100, 'Search text is too long.').optional(),
  status: z.enum(Object.values(BRANCH_STATUS), 'Status must be active, suspended or archived.').optional(),
  sort:   z.enum(SORTS, 'Unsupported sort order.').default('name'),
  page:   z.coerce.number('Page must be a number.').int().min(1).max(100000).default(1),
  limit:  z.coerce.number('Limit must be a number.').int().min(1).max(100).default(20),
});

const objectIdSchema = z.string().refine((v) => OBJECT_ID_REGEX.test(v), 'Invalid id.');

// ─── Active branch (Sprint 08) ─────────────────────────────────────────────────
// null = clear the selection. Anything else must be an id; whether it is allowed is decided server-side.
const activeBranchSchema = z.strictObject({ branchId: objectIdSchema.nullable() });

// ─── Members (Sprint 06) ───────────────────────────────────────────────────────
// The client names WHO; the server derives the role and the institute. Nothing else is accepted.
const memberAssignmentSchema = z.strictObject({ userId: objectIdSchema });
const candidateQuerySchema = z.object({ search: z.string().trim().max(100, 'Search text is too long.').optional() });

// ─── Settings (Sprint 07) ─────────────────────────────────────────────────────
// Every setting is a nullable override: null = inherit from the institute / platform default.
const nullable = (schema) => schema.nullable();
const updateSettingsSchema = z
  .strictObject({
    language:   nullable(z.enum(LANGUAGES, `Language must be one of: ${LANGUAGES.join(', ')}.`)),
    timezone:   nullable(z.string().trim().refine(isValidTimezone, 'Enter a valid IANA time zone, e.g. Asia/Kolkata.')),
    currency:   nullable(z.string().trim().toUpperCase().refine(isValidCurrency, 'Enter a valid ISO-4217 currency code, e.g. INR.')),
    dateFormat: nullable(z.enum(DATE_FORMATS, `Date format must be one of: ${DATE_FORMATS.join(', ')}.`)),
    timeFormat: nullable(z.enum(TIME_FORMATS, `Time format must be one of: ${TIME_FORMATS.join(', ')}.`)),
  })
  .partial()
  .refine(hasAnyValue, `Provide at least one setting (${SETTING_KEYS.join(', ')}).`);

// ─── Parse helper ─────────────────────────────────────────────────────────────
/**
 * Validate `data` against `schema`; throws AppError(400) with per-field messages.
 * Unknown keys are reported by name only (their values are never echoed back).
 */
const parse = (schema, data) => {
  const result = schema.safeParse(data === undefined ? {} : data);
  if (result.success) return result.data;

  const errors = {};
  // defineProperty, not `errors[path] = …`: a hostile key such as "__proto__" would otherwise be swallowed by the prototype setter and the
  // caller would get a 400 that names nothing
  const report = (path, message) => Object.defineProperty(errors, path, { value: message, enumerable: true, writable: true, configurable: true });
  for (const issue of result.error.issues) {
    if (issue.code === 'unrecognized_keys') {
      for (const key of issue.keys) report([...issue.path, key].join('.'), 'This field is not allowed.');
      continue;
    }
    const path = issue.path.length ? issue.path.join('.') : '_';
    if (!Object.hasOwn(errors, path)) report(path, issue.message);
  }
  throw AppError.badRequest('Validation failed. Please check the highlighted fields.', {
    code: 'VALIDATION_ERROR',
    errors,
  });
};

module.exports = {
  parse,
  slugify,
  normalizePhone,
  emptyBodySchema,
  createBranchSchema,
  updateBranchSchema,
  updateSettingsSchema,
  listQuerySchema,
  objectIdSchema,
  memberAssignmentSchema,
  candidateQuerySchema,
  activeBranchSchema,
};
