// server/src/validators/user.validator.js
// Input validation for the User Management API (/api/users).
//
// Body schemas use strictObject so unknown or privilege fields (instituteId, _id, status on create,
// passwordResetToken, isEmailVerified, createdBy, updatedBy) are explicitly rejected (400 VALIDATION_ERROR)
// rather than silently ignored — preventing mass-assignment attacks.

const { z } = require('zod');
const { STATUS, ROLES } = require('../utils/schema/baseSchema');
const { parse, normalizePhone, objectIdSchema } = require('./branch.validator');

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE_REGEX = /^[6-9]\d{9}$/;

const PROVISIONABLE_ROLES = Object.freeze([ROLES.ADMIN, ROLES.TEACHER, ROLES.STUDENT, ROLES.PARENT]);
const ALL_USER_ROLES = Object.freeze(Object.values(ROLES));
const LISTABLE_ROLES = Object.freeze([ROLES.OWNER, ROLES.ADMIN, ROLES.TEACHER, ROLES.STUDENT, ROLES.PARENT]);
const MANAGEABLE_STATUSES = Object.freeze([STATUS.ACTIVE, STATUS.INACTIVE, STATUS.SUSPENDED]);
const LISTABLE_STATUSES = Object.freeze(Object.values(STATUS));
const LANGUAGES = Object.freeze(['en', 'hi']);

const required = (schema) => z.preprocess((v) => (v === undefined || v === null ? '' : v), schema);

const fullNameSchema = () =>
  z.string()
    .trim()
    .min(2, 'Full name must be at least 2 characters.')
    .max(100, 'Full name cannot exceed 100 characters.');

const emailSchema = () =>
  z.string()
    .trim()
    .toLowerCase()
    .min(1, 'Email is required.')
    .max(254, 'Email cannot exceed 254 characters.')
    .refine((v) => EMAIL_REGEX.test(v), 'Enter a valid email address.');

const passwordSchema = () =>
  z.string()
    .min(8, 'Password must be at least 8 characters long.')
    .max(128, 'Password cannot exceed 128 characters.');

const phoneSchema = () =>
  z.string()
    .trim()
    .transform(normalizePhone)
    .refine((v) => v === '' || PHONE_REGEX.test(v), 'Enter a valid 10-digit Indian mobile number.');

// Allow any schema-known role string here so the service can return a clear 403 FORBIDDEN_ROLE for
// reserved roles ('owner', 'super_admin') while bogus strings ('root', 'hacker') fail Zod with 400.
const roleSchema = () =>
  z.string()
    .trim()
    .refine((v) => ALL_USER_ROLES.includes(v), `Role must be one of: ${PROVISIONABLE_ROLES.join(', ')}.`);

const createUserSchema = z.strictObject({
  fullName: required(fullNameSchema()),
  email: required(emailSchema()),
  password: required(passwordSchema()),
  role: required(roleSchema()),
  phone: phoneSchema().optional(),
  preferredLanguage: z.enum(LANGUAGES, { message: 'Preferred language must be "en" or "hi".' }).optional(),
});

const updateUserSchema = z
  .strictObject({
    fullName: fullNameSchema(),
    phone: phoneSchema(),
    preferredLanguage: z.enum(LANGUAGES, { message: 'Preferred language must be "en" or "hi".' }),
    role: roleSchema(),
  })
  .partial()
  .refine((data) => Object.values(data).some((v) => v !== undefined), 'Provide at least one field to update.');

const changeUserStatusSchema = z.strictObject({
  status: required(
    z.string().trim().refine((v) => MANAGEABLE_STATUSES.includes(v), `Status must be one of: ${MANAGEABLE_STATUSES.join(', ')}.`)
  ),
});

const listUsersQuerySchema = z.object({
  role: z.enum(LISTABLE_ROLES).optional(),
  status: z.enum(LISTABLE_STATUSES).optional(),
  search: z.string().trim().max(100, 'Search query cannot exceed 100 characters.').optional(),
  sort: z.enum(['name', '-name', 'role', 'createdAt', '-createdAt']).optional().default('-createdAt'),
  page: z.coerce.number().int().min(1).optional().default(1),
  limit: z.coerce.number().int().min(1).max(100).optional().default(20),
});

const linkStudentSchema = z.strictObject({
  studentId: objectIdSchema,
});

const unlinkStudentSchema = z.strictObject({
  reason: z.string().trim().max(200, 'Reason cannot exceed 200 characters.').optional(),
});

module.exports = {
  parse,
  objectIdSchema,
  PROVISIONABLE_ROLES,
  MANAGEABLE_STATUSES,
  createUserSchema,
  updateUserSchema,
  changeUserStatusSchema,
  listUsersQuerySchema,
  linkStudentSchema,
  unlinkStudentSchema,
};
