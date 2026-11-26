// server/src/validators/parent.validator.js
// Input validation for the Parent API (zod). The SERVER is the authority: the client mirrors these rules for UX only.
//
// Body schemas are STRICT: unknown keys (instituteId, status, createdBy, …) are rejected by name, never silently
// ignored — the mass-assignment defence. Query schemas strip unknown keys instead.

const { z } = require('zod');
const { LANGUAGES } = require('../config/localization');
const { RELATIONSHIP_TYPES } = require('../models/StudentGuardian');
const { parse, normalizePhone, objectIdSchema } = require('./branch.validator');
const { NAME_REGEX } = require('./student.validator');

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE_REGEX = /^[6-9]\d{9}$/;

/** The personal fields: only a caller holding parent.view_sensitive_fields may read OR change them. */
const SENSITIVE_FIELDS = Object.freeze(['email', 'phone', 'alternatePhone']);

const MSG = {
  firstName: 'First name is required (letters only, up to 60 characters).',
  name: 'Names may contain letters, spaces, apostrophes, hyphens and dots (up to 60 characters).',
  phone: 'Enter a valid 10-digit Indian mobile number.',
  email: 'Enter a valid email address.',
  language: `Preferred language must be one of: ${LANGUAGES.join(', ')}.`,
  relationshipType: `Relationship type must be one of: ${RELATIONSHIP_TYPES.join(', ')}.`,
};

const nameField = (required) =>
  z.string().trim().refine((v) => (required ? v.length >= 1 : true) && v.length <= 60 && (v === '' || NAME_REGEX.test(v)), required ? MSG.firstName : MSG.name);

const fields = {
  firstName: () => nameField(true),
  middleName: () => nameField(false),
  lastName: () => nameField(false),
  phone: () => z.string().trim().transform(normalizePhone).refine((v) => v === '' || PHONE_REGEX.test(v), MSG.phone),
  email: () => z.string().trim().toLowerCase().refine((v) => v === '' || (v.length <= 254 && EMAIL_REGEX.test(v)), MSG.email),
  preferredLanguage: () => z.enum(LANGUAGES, MSG.language),
};

const hasAnyValue = (obj) => Object.values(obj).some((v) => v !== undefined);

// ─── Parent requests ────────────────────────────────────────────────────────────
const createParentSchema = z.strictObject({
  firstName:         fields.firstName(),
  middleName:        fields.middleName().optional(),
  lastName:          fields.lastName().optional(),
  phone:             fields.phone().optional(),
  alternatePhone:    fields.phone().optional(),
  email:             fields.email().optional(),
  preferredLanguage: fields.preferredLanguage().optional(),
}).refine((v) => (v.phone || v.email), { message: 'Provide a phone number or an email address.', path: ['phone'] });

const updateParentSchema = z
  .strictObject({
    firstName:         fields.firstName().optional(),
    middleName:        fields.middleName().optional(),
    lastName:          fields.lastName().optional(),
    phone:             fields.phone().optional(),
    alternatePhone:    fields.phone().optional(),
    email:             fields.email().optional(),
    preferredLanguage: fields.preferredLanguage().optional(),
  })
  .refine(hasAnyValue, 'Provide at least one field to update.');

const archiveParentSchema = z.strictObject({ reason: z.string().trim().max(200, 'Reason cannot exceed 200 characters.').optional() });

const SORTS = ['name', '-name'];
const listParentsQuerySchema = z.object({
  status: z.enum(['active', 'archived'], 'Status must be active or archived.').optional(),
  search: z.string().trim().max(100, 'Search text is too long.').optional(),
  sort:   z.enum(SORTS, 'Unsupported sort order.').default('name'),
  page:   z.coerce.number('Page must be a number.').int().min(1).max(100000).default(1),
  limit:  z.coerce.number('Limit must be a number.').int().min(1).max(50).default(20),
});

// ─── Relationship requests ───────────────────────────────────────────────────────
const linkGuardianSchema = z.strictObject({
  studentId:          objectIdSchema,
  parentId:           objectIdSchema,
  relationshipType:   z.enum(RELATIONSHIP_TYPES, MSG.relationshipType),
  isPrimary:          z.boolean().optional().default(false),
  isEmergencyContact: z.boolean().optional().default(false),
});

const updateGuardianRelationshipSchema = z
  .strictObject({
    relationshipType:   z.enum(RELATIONSHIP_TYPES, MSG.relationshipType).optional(),
    isPrimary:          z.boolean().optional(),
    isEmergencyContact: z.boolean().optional(),
  })
  .refine(hasAnyValue, 'Provide at least one field to update.');

const unlinkGuardianSchema = z.strictObject({ reason: z.string().trim().max(200, 'Reason cannot exceed 200 characters.').optional() });

// ─── Parent ↔ User account linking ────────────────────────────────────────────
const linkExistingUserSchema = z.strictObject({
  userId: objectIdSchema,
});

const provisionAndLinkUserSchema = z.strictObject({
  email: z.preprocess((v) => (v === undefined || v === null ? '' : v),
    z.string().trim().toLowerCase().min(1, 'Email is required.').max(254, 'Email cannot exceed 254 characters.').refine((v) => EMAIL_REGEX.test(v), MSG.email)
  ),
  password: z.preprocess((v) => (v === undefined || v === null ? '' : v),
    z.string().min(8, 'Password must be at least 8 characters long.').max(128, 'Password cannot exceed 128 characters.')
  ),
  fullName: z.string().trim().min(2, 'Full name must be at least 2 characters.').max(100, 'Full name cannot exceed 100 characters.').optional(),
  phone: fields.phone().optional(),
  preferredLanguage: fields.preferredLanguage().optional(),
});

const linkParentAccountSchema = z.union([linkExistingUserSchema, provisionAndLinkUserSchema]);

const parseLinkParentAccount = (body) => {
  if (body && typeof body === 'object' && Object.hasOwn(body, 'userId')) {
    return parse(linkExistingUserSchema, body);
  }
  return parse(provisionAndLinkUserSchema, body);
};

const unlinkParentAccountSchema = z.strictObject({
  reason: z.string().trim().max(200, 'Reason cannot exceed 200 characters.').optional(),
});

module.exports = {
  parse,
  objectIdSchema,
  SENSITIVE_FIELDS,
  fields,
  hasAnyValue,
  createParentSchema,
  updateParentSchema,
  archiveParentSchema,
  listParentsQuerySchema,
  linkGuardianSchema,
  updateGuardianRelationshipSchema,
  unlinkGuardianSchema,
  linkExistingUserSchema,
  provisionAndLinkUserSchema,
  linkParentAccountSchema,
  parseLinkParentAccount,
  unlinkParentAccountSchema,
};
