// server/src/validators/batchAnalytics.validator.js
// Strict Zod schemas for Batch Analytics REST endpoints (/api/batch-analytics, Module 35).

const { z } = require('zod');
const { parse, objectIdSchema } = require('./branch.validator');
const { sanitizePlainText, DANGEROUS_HTML_PATTERN } = require('./questionBank.validator');

const safeShortText = (max, label) =>
  z
    .string()
    .transform(sanitizePlainText)
    .refine((v) => v.length <= max, `${label} cannot exceed ${max} characters.`)
    .refine((v) => !DANGEROUS_HTML_PATTERN.test(v), `${label} contains unsafe script or event-handler markup.`);

const booleanQueryFlag = z
  .union([z.boolean(), z.enum(['true', 'false'])])
  .transform((v) => (v === 'true' ? true : v === 'false' ? false : v));

const validDateString = (label) =>
  z
    .string()
    .trim()
    .refine((v) => {
      const parsed = new Date(v);
      return !Number.isNaN(parsed.getTime());
    }, `${label} must be a valid ISO date or YYYY-MM-DD value.`);

const batchIdParamSchema = z.strictObject({
  batchId: objectIdSchema,
});

const batchListQuerySchema = z.strictObject({
  branchId: objectIdSchema.optional(),
  status: z.enum(['active', 'archived']).optional(),
  search: safeShortText(80, 'Search').optional(),
});

const batchAnalyticsQuerySchema = z
  .strictObject({
    academicSessionId: objectIdSchema.optional(),
    subjectId: objectIdSchema.optional(),
    assessmentId: objectIdSchema.optional(),
    attendancePeriod: z.enum(['7d', '30d', '90d', 'all', 'custom']).optional().default('all'),
    dateFrom: validDateString('dateFrom').optional(),
    dateTo: validDateString('dateTo').optional(),
    attendanceThreshold: z.coerce.number().min(1).max(100).optional().default(75),
    supportThreshold: z.coerce.number().min(1).max(100).optional().default(40),
    refresh: booleanQueryFlag.optional(),
    page: z.coerce.number().int().min(1).max(1000).optional().default(1),
    limit: z.coerce.number().int().min(1).max(50).optional().default(10),
    sortBy: z.enum(['averagePercentage', 'attendancePercentage', 'studentName', 'completedCount']).optional().default('averagePercentage'),
    sortDir: z.enum(['asc', 'desc']).optional().default('desc'),
    search: safeShortText(80, 'Search').optional(),
  })
  .superRefine((d, ctx) => {
    if (d.dateFrom && d.dateTo && new Date(d.dateTo) < new Date(d.dateFrom)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['dateTo'],
        message: 'dateTo must be on or after dateFrom.',
      });
    }
  });

const batchExportQuerySchema = batchAnalyticsQuerySchema.extend({
  format: z.enum(['csv', 'json']).optional().default('csv'),
});

module.exports = {
  parse,
  batchIdParamSchema,
  batchListQuerySchema,
  batchAnalyticsQuerySchema,
  batchExportQuerySchema,
};
