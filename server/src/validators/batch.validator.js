// server/src/validators/batch.validator.js
// Input validation for the Batch API (zod). The SERVER is the authority: the client mirrors these rules for UX only.
//
// Body schemas are STRICT: unknown keys (instituteId, branchId on an update, status, students, tutors, archivedAt,
// createdBy, …) are rejected by name, never silently ignored — the mass-assignment defence. Query schemas strip unknown
// keys instead (a stray ?instituteId= on a list must not change what is returned).

const { z } = require('zod');
const { BATCH_STATUS, BATCH_CODE_REGEX } = require('../models/Batch');
const { parse, objectIdSchema } = require('./branch.validator');

const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;

const MSG = {
  name: 'Batch name must be 2–150 characters.',
  code: 'Batch code must be 1–20 characters: letters or digits, with hyphens allowed inside.',
  status: `Status must be one of: ${Object.values(BATCH_STATUS).join(', ')}.`,
};

const text = (max, label) => z.string().trim().max(max, `${label} cannot exceed ${max} characters.`);

/** A required field: a missing / null value is reported with the field's own message, not zod's generic one. */
const required = (schema) => z.preprocess((v) => (v === undefined || v === null ? '' : v), schema);

/** "2026-05-05" → Date at 00:00 UTC; anything else (other formats, impossible dates) is refused. */
const dateOnly = (label) =>
  z.string().trim()
    .refine((v) => {
      if (!DATE_ONLY.test(v)) return false;
      const d = new Date(`${v}T00:00:00.000Z`);
      return !Number.isNaN(d.getTime()) && d.toISOString().startsWith(v);
    }, `${label} must be a valid date (YYYY-MM-DD).`)
    .transform((v) => new Date(`${v}T00:00:00.000Z`));

const fields = {
  name: () => z.string().trim().min(2, MSG.name).max(150, MSG.name),
  batchCode: () => z.string().trim().toUpperCase().refine((v) => BATCH_CODE_REGEX.test(v), MSG.code),
  description: () => text(1000, 'Description'),
  capacity: () => z.coerce.number('Capacity must be a number.').int().min(1).max(500),
};

const hasAnyValue = (obj) => Object.values(obj).some((v) => v !== undefined);

// CREATE. The client names the branch (a claim, resolved inside the caller's scope) and the batch's own fields. The
// institute comes from the session, the status is always `active`, the rosters start empty, the audit fields are the server's.
const createBatchSchema = z
  .strictObject({
    branchId:    required(z.string('Choose a branch.').trim().refine((v) => objectIdSchema.safeParse(v).success, 'Choose a branch.')),
    name:        required(fields.name()),
    batchCode:   required(fields.batchCode()),
    description: fields.description().optional(),
    capacity:    fields.capacity().nullable().optional(),
    startDate:   dateOnly('Start date').nullable().optional(),
    endDate:     dateOnly('End date').nullable().optional(),
  })
  .refine((v) => !v.startDate || !v.endDate || v.endDate >= v.startDate, { message: 'End date cannot be before the start date.', path: ['endDate'] });

// null clears an optional field ("no capacity limit" / "no end date"); undefined means "not provided". The branch and the
// batch code are NOT editable here: the branch is immutable, the code is how staff already refer to the batch.
const updateBatchSchema = z
  .strictObject({
    name:        fields.name().optional(),
    description: fields.description().optional(),
    capacity:    fields.capacity().nullable().optional(),
    startDate:   dateOnly('Start date').nullable().optional(),
    endDate:     dateOnly('End date').nullable().optional(),
  })
  .refine(hasAnyValue, 'Provide at least one field to update.')
  .refine((v) => !v.startDate || !v.endDate || v.endDate >= v.startDate, { message: 'End date cannot be before the start date.', path: ['endDate'] });

const archiveBatchSchema = z.strictObject({ reason: text(200, 'Reason').optional() });

const enrollStudentSchema = z.strictObject({
  studentId: required(z.string('Choose a student.').trim().refine((v) => objectIdSchema.safeParse(v).success, 'Choose a student.')),
});

const assignTutorSchema = z.strictObject({
  tutorId: required(z.string('Choose a tutor.').trim().refine((v) => objectIdSchema.safeParse(v).success, 'Choose a tutor.')),
});

// ─── List query (stray parameters are stripped) ───────────────────────────────
const SORTS = ['-createdAt', 'createdAt', 'name', '-name', 'batchCode', '-batchCode'];

const listQuerySchema = z.object({
  status: z.enum(Object.values(BATCH_STATUS), MSG.status).optional(),
  branch: objectIdSchema.optional(),
  sort:   z.enum(SORTS, 'Unsupported sort order.').default('-createdAt'),
  page:   z.coerce.number('Page must be a number.').int().min(1).max(100000).default(1),
  limit:  z.coerce.number('Limit must be a number.').int().min(1).max(50).default(20),
});

module.exports = {
  parse,
  objectIdSchema,
  SORTS,
  fields,
  createBatchSchema,
  updateBatchSchema,
  archiveBatchSchema,
  enrollStudentSchema,
  assignTutorSchema,
  listQuerySchema,
};
