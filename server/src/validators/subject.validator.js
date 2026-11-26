// server/src/validators/subject.validator.js
// Input validation for the Subject API (zod). Mirrors course.validator.js.

const { z } = require('zod');
const AppError = require('../utils/AppError');
const { SUBJECT_CODE_REGEX, SUBJECT_STATUS } = require('../models/Subject');

const OBJECT_ID_REGEX = /^[a-f\d]{24}$/i;

const MSG = {
  name: 'Subject name must be 2-200 characters.',
  code: 'Subject code must be 1-20 characters: letters or digits, with hyphens allowed inside.',
};

const text = (max, label) => z.string().trim().max(max, `${label} cannot exceed ${max} characters.`);
const required = (schema) => z.preprocess((v) => (v === undefined || v === null ? '' : v), schema);

const fields = {
  name:        () => z.string().trim().min(2, MSG.name).max(200, MSG.name),
  subjectCode: () => z.string().trim().toUpperCase().refine((v) => SUBJECT_CODE_REGEX.test(v), MSG.code),
  description: () => text(2000, 'Description'),
};

const hasAnyValue = (obj) => Object.values(obj).some((v) => v !== undefined);

const createSubjectSchema = z.strictObject({
  name:        required(fields.name()),
  subjectCode: required(fields.subjectCode()),
  description: fields.description().optional(),
});

const updateSubjectSchema = z
  .strictObject({
    name:        fields.name().optional(),
    description: fields.description().optional(),
  })
  .refine(hasAnyValue, 'Provide at least one field to update.');

const archiveSchema = z.strictObject({ reason: text(200, 'Reason').optional() });
const restoreSchema = z.strictObject({});

const SORTS = ['name', '-name', 'subjectCode', '-subjectCode', 'createdAt', '-createdAt'];

const listQuerySchema = z.object({
  search: z.string().trim().max(100, 'Search text is too long.').optional(),
  status: z.enum(Object.values(SUBJECT_STATUS), 'Status must be active, inactive or archived.').optional(),
  sort:   z.enum(SORTS, 'Unsupported sort order.').default('name'),
  page:   z.coerce.number('Page must be a number.').int().min(1).max(100000).default(1),
  limit:  z.coerce.number('Limit must be a number.').int().min(1).max(100).default(20),
});

const objectIdSchema = z.string().refine((v) => OBJECT_ID_REGEX.test(v), 'Invalid id.');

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
  createSubjectSchema,
  updateSubjectSchema,
  archiveSchema,
  restoreSchema,
  listQuerySchema,
  objectIdSchema,
};
