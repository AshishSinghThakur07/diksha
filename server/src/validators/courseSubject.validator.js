// server/src/validators/courseSubject.validator.js
// Input validation for attaching/reordering/detaching a Subject on a Course (zod).

const { z } = require('zod');
const AppError = require('../utils/AppError');
const { MAX_ORDER } = require('../models/CourseSubject');

const OBJECT_ID_REGEX = /^[a-f\d]{24}$/i;
const objectIdSchema = z.string().refine((v) => OBJECT_ID_REGEX.test(v), 'Invalid id.');

const metadataSchema = z
  .strictObject({
    weeklyHours: z.coerce.number('Weekly hours must be a number.').min(0).max(200).nullable(),
    weightage:   z.coerce.number('Weightage must be a number.').min(0).max(100).nullable(),
    notes:       z.string().trim().max(500, 'Notes cannot exceed 500 characters.'),
  })
  .partial();

// order is OPTIONAL on attach: the service appends to the end of the syllabus when omitted.
const attachSubjectSchema = z.strictObject({
  subjectId: objectIdSchema,
  order:     z.coerce.number('Order must be a number.').int().min(1).max(MAX_ORDER).optional(),
  metadata:  metadataSchema.optional(),
});

const updateLinkSchema = z
  .strictObject({
    order:    z.coerce.number('Order must be a number.').int().min(1).max(MAX_ORDER).optional(),
    metadata: metadataSchema.optional(),
  })
  .refine((v) => v.order !== undefined || v.metadata !== undefined, 'Provide at least one field to update.');

// A full reorder: the new order (1..N) of every currently-active link of the course, named by subjectId.
const reorderSchema = z.strictObject({
  order: z.array(objectIdSchema).min(1, 'Provide at least one subject.').max(500, 'Too many subjects.'),
});

const detachSchema = z.strictObject({ reason: z.string().trim().max(200, 'Reason cannot exceed 200 characters.').optional() });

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

module.exports = { parse, objectIdSchema, attachSubjectSchema, updateLinkSchema, reorderSchema, detachSchema };
