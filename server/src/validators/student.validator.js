// server/src/validators/student.validator.js
// Input validation for the Student API (zod). The SERVER is the authority: the client mirrors these rules for UX only.
//
// Body schemas are STRICT: unknown keys (instituteId, branchId on an update, status, admissionNumber, enrollments, archivedAt, createdBy, …) are
// rejected by name, never silently ignored — the mass-assignment defence. Query schemas strip unknown keys instead (a stray ?instituteId= on a list
// must not change what is returned).

const { z } = require('zod');
const { STUDENT_STATUS, GENDERS } = require('../models/Student');
const { parse, normalizePhone, objectIdSchema } = require('./branch.validator');

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE_REGEX = /^[6-9]\d{9}$/;
const PINCODE_REGEX = /^\d{6}$/;
const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;
// Letters of any script (Devanagari, Tamil, Latin with accents …), combining marks, spaces and the punctuation names use. No digits, no markup.
const NAME_REGEX = /^[\p{L}\p{M}][\p{L}\p{M}\s'’.-]*$/u;

/** The personal fields: only a caller holding student.view_sensitive_fields may read OR change them. */
const SENSITIVE_FIELDS = Object.freeze(['dateOfBirth', 'gender', 'email', 'phone', 'address']);

const DAY_MS = 24 * 60 * 60 * 1000;
const EARLIEST_BIRTH = new Date('1900-01-01T00:00:00.000Z');

const MSG = {
  firstName: 'First name is required (letters only, up to 60 characters).',
  name: 'Names may contain letters, spaces, apostrophes, hyphens and dots (up to 60 characters).',
  phone: 'Enter a valid 10-digit Indian mobile number.',
  email: 'Enter a valid email address.',
  pincode: 'PIN code must be exactly 6 digits.',
  gender: 'Gender must be male, female or other.',
  status: `Status must be one of: ${Object.values(STUDENT_STATUS).join(', ')}.`,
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
      // an impossible date ("2026-02-30", "2008-13-01") is an Invalid Date, and toISOString() on it would THROW (a 500), so check first;
      // a date that JavaScript would roll over ("2026-02-31" is not produced by the constructor above, but be explicit) must round-trip
      return !Number.isNaN(d.getTime()) && d.toISOString().startsWith(v);
    }, `${label} must be a valid date (YYYY-MM-DD).`)
    .transform((v) => new Date(`${v}T00:00:00.000Z`));

const birthDate = () =>
  dateOnly('Date of birth').refine((d) => d >= EARLIEST_BIRTH && d.getTime() <= Date.now(), 'Date of birth must be a past date after 1900.');
// up to one day ahead: an institute east of UTC entering "today" just after its local midnight
const admissionDate = () => dateOnly('Admission date').refine((d) => d.getTime() <= Date.now() + DAY_MS, 'Admission date cannot be in the future.');

const fields = {
  firstName: () => nameField(true),
  middleName: () => nameField(false),
  lastName: () => nameField(false),
  gender: () => z.enum(GENDERS, MSG.gender),
  phone: () => z.string().trim().transform(normalizePhone).refine((v) => v === '' || PHONE_REGEX.test(v), MSG.phone),
  email: () => z.string().trim().toLowerCase().refine((v) => v === '' || (v.length <= 254 && EMAIL_REGEX.test(v)), MSG.email),
  grade: () => text(50, 'Grade'),
  schoolName: () => text(150, 'School name'),
};

const addressSchema = z
  .strictObject({
    line1:   text(200, 'Address line 1'),
    line2:   text(200, 'Address line 2'),
    city:    text(100, 'City'),
    state:   text(100, 'State'),
    pincode: z.string().trim().refine((v) => v === '' || PINCODE_REGEX.test(v), MSG.pincode),
    country: text(100, 'Country'),
  })
  .partial();

const hasAnyValue = (obj) => Object.values(obj).some((v) => v !== undefined);

// ─── Requests ─────────────────────────────────────────────────────────────────
const OBJECT_ID = /^[a-f\d]{24}$/i;

/** A required field: a missing / null value is reported with the field's own message, not zod's generic one. */
const required = (schema) => z.preprocess((v) => (v === undefined || v === null ? '' : v), schema);

// ADMISSION. The client names WHO the student is and WHICH branch (a claim, resolved inside the caller's scope). Everything else is the server's:
// the institute (from the session), the admission number (generated), the status (always `active`), the enrollment, the audit fields, the plan.
// A phone number or an e-mail is required — checked by the service so the error is reported on `phone` like an edit's.
const createStudentSchema = z.strictObject({
  branchId:      required(z.string('Choose a branch.').trim().refine((v) => OBJECT_ID.test(v), 'Choose a branch.')),
  firstName:     required(fields.firstName()),
  middleName:    fields.middleName().optional(),
  lastName:      fields.lastName().optional(),
  dateOfBirth:   birthDate().nullable().optional(),
  gender:        fields.gender().nullable().optional(),
  phone:         fields.phone().optional(),
  email:         fields.email().optional(),
  address:       addressSchema.optional(),
  grade:         fields.grade().optional(),
  schoolName:    fields.schoolName().optional(),
  admissionDate: admissionDate().optional(), // defaults to today (server clock)
});

// null is a real value for the two nullable personal fields ("clear it"); only undefined means "not provided". The branch, the status and the
// admission number are NOT editable here: a status changes only through the lifecycle, the branch is immutable, the number is the server's.
const updateStudentSchema = z
  .strictObject({
    firstName:   fields.firstName().optional(),
    middleName:  fields.middleName().optional(),
    lastName:    fields.lastName().optional(),
    dateOfBirth: birthDate().nullable().optional(),
    gender:      fields.gender().nullable().optional(),
    phone:       fields.phone().optional(),
    email:       fields.email().optional(),
    address:     addressSchema.optional(),
    grade:       fields.grade().optional(),
    schoolName:  fields.schoolName().optional(),
  })
  .refine(hasAnyValue, 'Provide at least one field to update.');

// A status change names the target only; the reason is optional, short, and meant for the institute's own records.
const changeStatusSchema = z.strictObject({
  status: z.enum(Object.values(STUDENT_STATUS), MSG.status),
  reason: text(200, 'Reason').optional(),
});

const archiveSchema = z.strictObject({ reason: text(200, 'Reason').optional() });

// ─── List query (stray parameters are stripped) ───────────────────────────────
const SORTS = ['-admissionDate', 'admissionDate', 'name', '-name', 'admissionNumber', '-admissionNumber'];
const ARCHIVED_MODES = ['exclude', 'include', 'only'];

// Every parameter is validated BEFORE the query is built, and none of them can widen the caller's tenant or branch scope (the service applies that
// first). `search` is plain text: it is split into words and matched as a literal prefix — never interpreted as a pattern or an operator.
const listQuerySchema = z
  .object({
    search:       z.string('Search text must be text.').trim().max(100, 'Search text is too long.').optional(),
    status:       z.enum(Object.values(STUDENT_STATUS), MSG.status).optional(),
    branch:       objectIdSchema.optional(),
    admittedFrom: dateOnly('Admitted from').optional(), // inclusive; a calendar day (any real day — a filter may look at the future too)
    admittedTo:   dateOnly('Admitted to').optional(),   // inclusive
    archived:     z.enum(ARCHIVED_MODES, 'Archived must be exclude, include or only.').default('exclude'),
    sort:         z.enum(SORTS, 'Unsupported sort order.').default('-admissionDate'),
    page:         z.coerce.number('Page must be a number.').int().min(1).max(100000).default(1),
    limit:        z.coerce.number('Limit must be a number.').int().min(1).max(50).default(20),
  })
  .superRefine((q, ctx) => {
    if (q.admittedFrom && q.admittedTo && q.admittedFrom > q.admittedTo) {
      ctx.addIssue({ code: 'custom', path: ['admittedTo'], message: 'The end date must be on or after the start date.' });
    }
  });

module.exports = {
  parse,
  SENSITIVE_FIELDS,
  SORTS,
  ARCHIVED_MODES,
  fields,
  addressSchema,
  birthDate,
  admissionDate,
  hasAnyValue,
  createStudentSchema,
  updateStudentSchema,
  changeStatusSchema,
  archiveSchema,
  listQuerySchema,
  objectIdSchema,
  NAME_REGEX,
};
