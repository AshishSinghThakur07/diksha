// server/src/validators/course.validator.js
// Input validation for the Course API (zod). The SERVER is the authority: the client mirrors these
// rules for UX only.
//
// Body schemas are STRICT: unknown keys (instituteId, status, archivedAt, createdBy, …) are rejected by
// name, never silently ignored — the mass-assignment defence. Query schemas strip unknown keys instead.

const { z } = require('zod');
const AppError = require('../utils/AppError');
const { COURSE_CODE_REGEX, COURSE_STATUS, COURSE_LEVELS } = require('../models/Course');

const OBJECT_ID_REGEX = /^[a-f\d]{24}$/i;

const MSG = {
  name: 'Course name must be 2-200 characters.',
  code: 'Course code must be 1-20 characters: letters or digits, with hyphens allowed inside.',
};

const text = (max, label) => z.string().trim().max(max, `${label} cannot exceed ${max} characters.`);

/** A required field: a missing/null value is reported with the field's own message, not zod's generic one. */
const required = (schema) => z.preprocess((v) => (v === undefined || v === null ? '' : v), schema);

const fields = {
  name:        () => z.string().trim().min(2, MSG.name).max(200, MSG.name),
  courseCode:  () => z.string().trim().toUpperCase().refine((v) => COURSE_CODE_REGEX.test(v), MSG.code),
  description: () => text(2000, 'Description'),
  level:       () => z.enum(COURSE_LEVELS, `Level must be one of: ${COURSE_LEVELS.join(', ')}.`),
  duration:    () => text(50, 'Duration'),
};

const hasAnyValue = (obj) => Object.values(obj).some((v) => v !== undefined);

const createCourseSchema = z.strictObject({
  name:        required(fields.name()),
  courseCode:  required(fields.courseCode()),
  description: fields.description().optional(),
  level:       fields.level().nullable().optional(),
  duration:    fields.duration().optional(),
});

// The course code is immutable once created (mirrors admissionNumber / branch slug conventions): changing
// the identifier of a catalog entry that other records may reference by id is a replace, not an edit.
const updateCourseSchema = z
  .strictObject({
    name:        fields.name().optional(),
    description: fields.description().optional(),
    level:       fields.level().nullable().optional(),
    duration:    fields.duration().optional(),
  })
  .refine(hasAnyValue, 'Provide at least one field to update.');

const archiveSchema = z.strictObject({ reason: text(200, 'Reason').optional() });
const restoreSchema = z.strictObject({});

const SORTS = ['name', '-name', 'courseCode', '-courseCode', 'createdAt', '-createdAt'];

const listQuerySchema = z.object({
  search: z.string().trim().max(100, 'Search text is too long.').optional(),
  status: z.enum(Object.values(COURSE_STATUS), 'Status must be active, inactive or archived.').optional(),
  sort:   z.enum(SORTS, 'Unsupported sort order.').default('name'),
  page:   z.coerce.number('Page must be a number.').int().min(1).max(100000).default(1),
  limit:  z.coerce.number('Limit must be a number.').int().min(1).max(100).default(20),
});

const objectIdSchema = z.string().refine((v) => OBJECT_ID_REGEX.test(v), 'Invalid id.');

/**
 * Validate `data` against `schema`; throws AppError(400) with per-field messages.
 * Unknown keys are reported by name only (their values are never echoed back).
 */
const parse = (schema, data) => {
  const result = schema.safeParse(data === undefined ? {} : data);
  if (result.success) return result.data;

  const errors = {};
  const report = (path, message) => Object.defineProperty(errors, path, { value: message, enumerable: true, writable: true, configurable: true });
  for (const issue of result.error.issues) {
    if (issue.code === 'unrecognized_keys') {
      for (const key of issue.keys) report([...issue.path, key].join('.'), 'This field is not allowed.');
      continue;
    }
    const path = issue.path.length ? issue.path.join('.') : '_';
    if (!Object.hasOwn(errors, path)) report(path, issue.message);
  }
  throw AppError.badRequest('Validation failed. Please check the highlighted fields.', { code: 'VALIDATION_ERROR', errors });
};

module.exports = {
  parse,
  fields,
  createCourseSchema,
  updateCourseSchema,
  archiveSchema,
  restoreSchema,
  listQuerySchema,
  objectIdSchema,
};
