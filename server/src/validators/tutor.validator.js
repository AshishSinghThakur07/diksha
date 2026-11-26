// server/src/validators/tutor.validator.js
// Input validation for the Tutor API (zod). The SERVER is the authority: the client mirrors these rules for UX only.
//
// Body schemas are STRICT: unknown keys (instituteId, status, tutorCode, archivedAt, linkedUserId, searchTerms, createdBy, updatedBy, …) are
// rejected by name, never silently ignored — the mass-assignment defence. Query schemas strip unknown keys instead (a stray ?instituteId= on a
// list must not change what is returned).

const { z } = require('zod');
const { TUTOR_STATUS, EMPLOYMENT_TYPES, MAX_EXPERTISE_SUBJECTS } = require('../models/Tutor');
const { parse, normalizePhone, objectIdSchema } = require('./branch.validator');

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE_REGEX = /^[6-9]\d{9}$/;
const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;
// Letters of any script (Devanagari, Tamil, Latin with accents …), combining marks, spaces and the punctuation names use. No digits, no markup.
const NAME_REGEX = /^[\p{L}\p{M}][\p{L}\p{M}\s'’.-]*$/u;

/** The personal fields: only a caller holding tutor.view_sensitive_fields may read OR change them. */
const SENSITIVE_FIELDS = Object.freeze(['dateOfBirth', 'phone', 'alternatePhone', 'email', 'internalNotes']);

const DAY_MS = 24 * 60 * 60 * 1000;
const EARLIEST_BIRTH = new Date('1900-01-01T00:00:00.000Z');
const MAX_EXPERIENCE_YEARS = 60;
const MAX_INITIAL_BRANCHES = 20;

const MSG = {
  firstName: 'First name is required (letters only, up to 60 characters).',
  name: 'Names may contain letters, spaces, apostrophes, hyphens and dots (up to 60 characters).',
  phone: 'Enter a valid 10-digit Indian mobile number.',
  email: 'Enter a valid email address.',
  status: `Status must be one of: ${Object.values(TUTOR_STATUS).join(', ')}.`,
  employmentType: `Employment type must be one of: ${EMPLOYMENT_TYPES.join(', ')}.`,
};

const text = (max, label) => z.string().trim().max(max, `${label} cannot exceed ${max} characters.`);
const nameField = (required) =>
  z.string().trim().refine((v) => (required ? v.length >= 1 : true) && v.length <= 60 && (v === '' || NAME_REGEX.test(v)), required ? MSG.firstName : MSG.name);

/** "2008-05-05" → Date at 00:00 UTC; anything else (other formats, impossible dates such as 2026-02-30) is refused. */
const dateOnly = (label) =>
  z.string().trim()
    .refine((v) => {
      if (!DATE_ONLY.test(v)) return false;
      const d = new Date(`${v}T00:00:00.000Z`);
      return !Number.isNaN(d.getTime()) && d.toISOString().startsWith(v);
    }, `${label} must be a valid date (YYYY-MM-DD).`)
    .transform((v) => new Date(`${v}T00:00:00.000Z`));

const birthDate = () =>
  dateOnly('Date of birth').refine((d) => d >= EARLIEST_BIRTH && d.getTime() <= Date.now(), 'Date of birth must be a past date after 1900.');
// up to one day ahead: an institute east of UTC entering "today" just after its local midnight
const joiningDate = () => dateOnly('Joining date').refine((d) => d.getTime() <= Date.now() + DAY_MS, 'Joining date cannot be in the future.');
const employmentEndDate = () => dateOnly('Employment end date');

const fields = {
  firstName: () => nameField(true),
  middleName: () => nameField(false),
  lastName: () => nameField(false),
  phone: () => z.string().trim().transform(normalizePhone).refine((v) => v === '' || PHONE_REGEX.test(v), MSG.phone),
  email: () => z.string().trim().toLowerCase().refine((v) => v === '' || (v.length <= 254 && EMAIL_REGEX.test(v)), MSG.email),
  qualificationSummary: () => text(300, 'Qualification summary'),
  experienceYears: () => z.coerce.number('Experience must be a number.').int().min(0, 'Experience cannot be negative.').max(MAX_EXPERIENCE_YEARS, `Experience cannot exceed ${MAX_EXPERIENCE_YEARS} years.`),
  specialization: () => text(150, 'Specialization'),
  bio: () => text(1000, 'Bio'),
  employmentType: () => z.enum(EMPLOYMENT_TYPES, MSG.employmentType),
  internalNotes: () => text(2000, 'Internal notes'),
};

const expertiseSubjectsSchema = z
  .array(z.string().trim().min(1).max(60, 'Each subject can be at most 60 characters.'))
  .max(MAX_EXPERTISE_SUBJECTS, `A tutor cannot have more than ${MAX_EXPERTISE_SUBJECTS} subjects of expertise.`)
  .transform((arr) => {
    const seen = new Set();
    const out = [];
    for (const raw of arr) {
      const key = raw.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(raw);
    }
    return out;
  });

const hasAnyValue = (obj) => Object.values(obj).some((v) => v !== undefined);

// ─── Requests ─────────────────────────────────────────────────────────────────
/** A required field: a missing / null value is reported with the field's own message, not zod's generic one. */
const required = (schema) => z.preprocess((v) => (v === undefined || v === null ? '' : v), schema);

// CREATE. The client names WHO the tutor is. Everything else is the server's: the institute (from the session), the tutor code (generated),
// the status (always `active`), the audit fields, the plan. A phone number or an e-mail is required — checked by the service so the error is
// reported on `phone` like an edit's. `branchIds` is OPTIONAL and does not become profile data: when present, each id is a claim resolved and
// authorized inside the caller's own scope, and the service creates ordinary TutorBranchAssignment rows for it (see tutor.service.js
// createTutor and docs/modules/module-11/API.md). It exists so a branch administrator's newly created tutor is immediately visible to them
// (branch-scoped roles only see tutors assigned to one of their granted branches).
const createTutorSchema = z.strictObject({
  firstName:  required(fields.firstName()),
  middleName: fields.middleName().optional(),
  lastName:   fields.lastName().optional(),
  phone:      fields.phone().optional(),
  email:      fields.email().optional(),
  alternatePhone: fields.phone().optional(),
  dateOfBirth: birthDate().nullable().optional(),
  qualificationSummary: fields.qualificationSummary().optional(),
  experienceYears: fields.experienceYears().nullable().optional(),
  specialization: fields.specialization().optional(),
  bio: fields.bio().optional(),
  employmentType: fields.employmentType().nullable().optional(),
  joiningDate: joiningDate().nullable().optional(),
  employmentEndDate: employmentEndDate().nullable().optional(),
  branchIds: z.array(objectIdSchema).max(MAX_INITIAL_BRANCHES, `At most ${MAX_INITIAL_BRANCHES} branches can be assigned at once.`).optional(),
});

// null is a real value for nullable fields ("clear it"); only undefined means "not provided". `internalNotes` is included here but the SERVICE
// refuses it (and every SENSITIVE_FIELDS entry) without tutor.view_sensitive_fields — the status, tutorCode, archive fields and branches are NOT
// editable here (a status changes only through the lifecycle endpoints; branches only through the branch-association endpoints).
const updateTutorSchema = z
  .strictObject({
    firstName:  fields.firstName().optional(),
    middleName: fields.middleName().optional(),
    lastName:   fields.lastName().optional(),
    phone:      fields.phone().optional(),
    email:      fields.email().optional(),
    alternatePhone: fields.phone().optional(),
    dateOfBirth: birthDate().nullable().optional(),
    qualificationSummary: fields.qualificationSummary().optional(),
    experienceYears: fields.experienceYears().nullable().optional(),
    specialization: fields.specialization().optional(),
    bio: fields.bio().optional(),
    employmentType: fields.employmentType().nullable().optional(),
    joiningDate: joiningDate().nullable().optional(),
    employmentEndDate: employmentEndDate().nullable().optional(),
    internalNotes: fields.internalNotes().optional(),
  })
  .refine(hasAnyValue, 'Provide at least one field to update.');

const expertiseSchema = z.strictObject({ expertiseSubjects: expertiseSubjectsSchema });

// A status change names the target only; the reason is optional, short, and meant for the institute's own records. `archived` is refused here
// (409 at the service layer) — archiving is its own permission and endpoint.
const changeStatusSchema = z.strictObject({
  status: z.enum(Object.values(TUTOR_STATUS), MSG.status),
  reason: text(200, 'Reason').optional(),
});

const archiveSchema = z.strictObject({ reason: text(200, 'Reason').optional() });

const branchAssignSchema = z.strictObject({ branchId: objectIdSchema });

const linkExistingUserSchema = z.strictObject({ userId: objectIdSchema });
const linkAccountSchema = linkExistingUserSchema;

const provisionAndLinkUserSchema = z.strictObject({
  email: z.preprocess(
    (v) => (v === undefined || v === null ? '' : v),
    z
      .string()
      .trim()
      .toLowerCase()
      .min(1, 'Email is required.')
      .max(254, 'Email cannot exceed 254 characters.')
      .refine((v) => EMAIL_REGEX.test(v), MSG.email)
  ),
  password: z.preprocess(
    (v) => (v === undefined || v === null ? '' : v),
    z.string().min(8, 'Password must be at least 8 characters long.').max(128, 'Password cannot exceed 128 characters.')
  ),
  fullName: z.string().trim().min(2, 'Full name must be at least 2 characters.').max(100, 'Full name cannot exceed 100 characters.').optional(),
  phone: fields.phone().optional(),
  preferredLanguage: z.enum(['en', 'hi'], { message: 'Preferred language must be "en" or "hi".' }).optional(),
});

const parseLinkTutorAccount = (body) => {
  if (body && typeof body === 'object' && Object.hasOwn(body, 'userId')) {
    return parse(linkExistingUserSchema, body);
  }
  return parse(provisionAndLinkUserSchema, body);
};

const unlinkTutorAccountSchema = z.strictObject({
  reason: text(200, 'Reason').optional(),
});

// ─── List query (stray parameters are stripped) ───────────────────────────────
const SORTS = ['name', '-name', 'tutorCode', '-tutorCode', '-createdAt', 'createdAt'];
const MAX_SEARCH_LENGTH = 100;

const listQuerySchema = z.object({
  search: z.string().trim().max(MAX_SEARCH_LENGTH).optional(),
  status: z.enum(Object.values(TUTOR_STATUS), MSG.status).optional(),
  branch: objectIdSchema.optional(),
  sort:   z.enum(SORTS, 'Unsupported sort order.').default('name'),
  page:   z.coerce.number('Page must be a number.').int().min(1).max(100000).default(1),
  limit:  z.coerce.number('Limit must be a number.').int().min(1).max(50).default(20),
});

module.exports = {
  parse,
  SENSITIVE_FIELDS,
  SORTS,
  fields,
  birthDate,
  joiningDate,
  hasAnyValue,
  createTutorSchema,
  updateTutorSchema,
  expertiseSchema,
  changeStatusSchema,
  archiveSchema,
  branchAssignSchema,
  linkExistingUserSchema,
  provisionAndLinkUserSchema,
  linkAccountSchema,
  parseLinkTutorAccount,
  unlinkTutorAccountSchema,
  listQuerySchema,
  objectIdSchema,
  NAME_REGEX,
  MAX_INITIAL_BRANCHES,
};
