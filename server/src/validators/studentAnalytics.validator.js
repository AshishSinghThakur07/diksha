// server/src/validators/studentAnalytics.validator.js
// Strict Zod schemas for Student Performance Analytics APIs (/api/student-analytics, Module 34).

const { z } = require('zod');
const { parse, objectIdSchema } = require('./branch.validator');
const { sanitizePlainText, DANGEROUS_HTML_PATTERN } = require('./questionBank.validator');
const { RESULT_SOURCE_TYPES } = require('../models/Result');

const safeShortText = (max, label) =>
  z
    .string()
    .transform(sanitizePlainText)
    .refine((v) => v.length <= max, `${label} cannot exceed ${max} characters.`)
    .refine((v) => !DANGEROUS_HTML_PATTERN.test(v), `${label} contains unsafe script or event-handler markup.`);

const studentIdParamSchema = z.strictObject({ studentId: objectIdSchema });

const booleanQueryFlag = z
  .union([z.boolean(), z.enum(['true', 'false'])])
  .transform((v) => (v === 'true' ? true : v === 'false' ? false : v));

const studentAnalyticsQuerySchema = z
  .strictObject({
    subjectId: objectIdSchema.optional(),
    sourceType: z.enum(Object.values(RESULT_SOURCE_TYPES)).optional(),
    startDate: z.string().datetime().optional(),
    endDate: z.string().datetime().optional(),
    includeUnpublishedFinalized: booleanQueryFlag.optional(),
    includeProvisional: booleanQueryFlag.optional(),
    refresh: booleanQueryFlag.optional(),
    page: z.coerce.number().int().min(1).max(500).optional().default(1),
    limit: z.coerce.number().int().min(1).max(50).optional().default(15),
  })
  .superRefine((d, ctx) => {
    if (d.startDate && d.endDate && new Date(d.endDate) < new Date(d.startDate)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['endDate'],
        message: 'End date must be on or after start date.',
      });
    }
  });

const staffStudentListQuerySchema = z.strictObject({
  search: safeShortText(120, 'Search').optional(),
  branchId: objectIdSchema.optional(),
  batchId: objectIdSchema.optional(),
  page: z.coerce.number().int().min(1).max(500).optional().default(1),
  limit: z.coerce.number().int().min(1).max(50).optional().default(20),
});

module.exports = {
  parse,
  studentIdParamSchema,
  studentAnalyticsQuerySchema,
  staffStudentListQuerySchema,
};
