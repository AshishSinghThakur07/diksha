// server/src/validators/result.validator.js
// Strict Zod schemas & sanitization helpers for Module 33 Result Management APIs (/api/results).

const { z } = require('zod');
const { parse, objectIdSchema } = require('./branch.validator');
const { sanitizePlainText, DANGEROUS_HTML_PATTERN } = require('./questionBank.validator');
const { RESULT_SOURCE_TYPES, RESULT_STATUSES, ROUNDING_MODES } = require('../models/Result');

const safeShortText = (max, label) =>
  z
    .string()
    .transform(sanitizePlainText)
    .refine((v) => v.length <= max, `${label} cannot exceed ${max} characters.`)
    .refine((v) => !DANGEROUS_HTML_PATTERN.test(v), `${label} contains unsafe script or event-handler markup.`);

const resultIdParamSchema = z.strictObject({ resultId: objectIdSchema });
const assessmentIdParamSchema = z.strictObject({ assessmentId: objectIdSchema });
const quizIdParamSchema = z.strictObject({ quizId: objectIdSchema });
const studentIdParamSchema = z.strictObject({ studentId: objectIdSchema });

const gradeBandSchema = z.strictObject({
  label: safeShortText(16, 'Grade label').refine((v) => v.length >= 1, 'Grade label is required.'),
  minPercentage: z.coerce.number().min(0).max(100),
  gradePoint: z.coerce.number().min(0).max(10).optional().default(0),
});

const consolidationPolicySchema = z.strictObject({
  allowProvisional: z.boolean().optional().default(false),
  passPercentage: z.coerce.number().min(0).max(100).optional(),
  passingMarks: z.coerce.number().min(0).max(50000).nullable().optional(),
  roundingMode: z.enum(Object.values(ROUNDING_MODES)).optional().default(ROUNDING_MODES.HALF_UP),
  roundDecimals: z.coerce.number().int().min(0).max(4).optional().default(2),
  rankEnabled: z.boolean().optional().default(false),
  gradeScaleName: safeShortText(80, 'Grade scale name').optional(),
  gradeScale: z.array(gradeBandSchema).max(20).optional(),
});

const consolidateTermSchema = z.strictObject({
  batchId: objectIdSchema,
  academicSessionId: objectIdSchema.nullable().optional(),
  termCode: safeShortText(60, 'Term code').optional(),
  title: safeShortText(200, 'Term report title').optional(),
  assessmentIds: z.array(objectIdSchema).max(50).optional().default([]),
  quizIds: z.array(objectIdSchema).max(50).optional().default([]),
  allowProvisional: z.boolean().optional().default(false),
  passPercentage: z.coerce.number().min(0).max(100).optional().default(40),
  roundingMode: z.enum(Object.values(ROUNDING_MODES)).optional().default(ROUNDING_MODES.HALF_UP),
  roundDecimals: z.coerce.number().int().min(0).max(4).optional().default(2),
  rankEnabled: z.boolean().optional().default(false),
  gradeScaleName: safeShortText(80, 'Grade scale name').optional(),
  gradeScale: z.array(gradeBandSchema).max(20).optional(),
});

const listResultsQuerySchema = z.strictObject({
  sourceType: z.enum(Object.values(RESULT_SOURCE_TYPES)).optional(),
  status: z.enum(Object.values(RESULT_STATUSES)).optional(),
  assessmentId: objectIdSchema.optional(),
  quizId: objectIdSchema.optional(),
  batchId: objectIdSchema.optional(),
  subjectId: objectIdSchema.optional(),
  academicSessionId: objectIdSchema.optional(),
  studentId: objectIdSchema.optional(),
  isProvisional: z
    .union([z.boolean(), z.enum(['true', 'false'])])
    .transform((v) => (v === 'true' ? true : v === 'false' ? false : v))
    .optional(),
  search: safeShortText(120, 'Search').optional(),
  page: z.coerce.number().int().min(1).max(1000).optional().default(1),
  limit: z.coerce.number().int().min(1).max(100).optional().default(25),
});

const transitionReasonSchema = z.strictObject({
  reason: safeShortText(1000, 'Reason').optional().default(''),
});

const requiredReasonSchema = z.strictObject({
  reason: safeShortText(1000, 'Reason').refine((v) => v.length >= 5, 'Reason must be at least 5 characters.'),
});

const subjectCorrectionItemSchema = z.strictObject({
  index: z.coerce.number().int().min(0).max(100).optional(),
  sourceId: objectIdSchema.optional(),
  subjectId: objectIdSchema.optional(),
  obtainedMarks: z.coerce.number().min(-50000).max(50000),
  feedback: safeShortText(1000, 'Subject feedback').optional(),
});

const correctResultSchema = z.strictObject({
  reason: safeShortText(1000, 'Correction reason').refine(
    (v) => v.length >= 5,
    'Correction reason must be at least 5 characters.'
  ),
  obtainedMarks: z.coerce.number().min(-50000).max(50000).optional(),
  teacherFeedback: safeShortText(2000, 'Teacher feedback').optional(),
  rankEnabled: z.boolean().optional(),
  subjectUpdates: z.array(subjectCorrectionItemSchema).max(50).optional(),
});

const bulkTransitionSchema = z.strictObject({
  resultIds: z.array(objectIdSchema).min(1).max(100),
  action: z.enum(['submit_review', 'finalize', 'publish', 'archive']),
  reason: safeShortText(1000, 'Reason').optional().default(''),
});

const exportResultsQuerySchema = z.strictObject({
  format: z.enum(['csv', 'json']).optional().default('csv'),
  sourceType: z.enum(Object.values(RESULT_SOURCE_TYPES)).optional(),
  status: z.enum(Object.values(RESULT_STATUSES)).optional(),
  assessmentId: objectIdSchema.optional(),
  quizId: objectIdSchema.optional(),
  batchId: objectIdSchema.optional(),
  subjectId: objectIdSchema.optional(),
});

module.exports = {
  parse,
  resultIdParamSchema,
  assessmentIdParamSchema,
  quizIdParamSchema,
  studentIdParamSchema,
  consolidationPolicySchema,
  consolidateTermSchema,
  listResultsQuerySchema,
  transitionReasonSchema,
  requiredReasonSchema,
  correctResultSchema,
  bulkTransitionSchema,
  exportResultsQuerySchema,
};
