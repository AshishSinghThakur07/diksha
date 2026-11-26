// server/src/validators/attendanceAnalytics.validator.js
// Strict Zod input validation for Attendance Analytics & Insights (/api/attendance-analytics).

const { z } = require('zod');
const { parse, objectIdSchema } = require('./branch.validator');
const {
  RECORD_STATUS_VALUES,
  parseDateInfo,
  monthBounds,
} = require('../attendance/calculations');

const BAND_FILTERS = Object.freeze(['all', 'below', 'near', 'healthy', 'repeated_absences']);
const REPORT_TYPES = Object.freeze([
  'institute',
  'batch',
  'student',
  'teacher_activity',
  'daily',
  'weekly',
  'monthly',
  'date_range',
  'low_attendance',
]);

const optionalDateKeyField = (label = 'Date') =>
  z.string().trim().refine((v) => Boolean(parseDateInfo(v)), `${label} must be a valid YYYY-MM-DD calendar date.`);

const optionalBool = () =>
  z.preprocess((v) => {
    if (v === undefined || v === null || v === '') return undefined;
    if (typeof v === 'boolean') return v;
    if (v === 'true' || v === '1') return true;
    if (v === 'false' || v === '0') return false;
    return v;
  }, z.boolean().optional());

const validateDateRange = (val, ctx) => {
  if (val.startDate && val.endDate) {
    if (val.startDate > val.endDate) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['startDate'],
        message: 'startDate cannot be after endDate.',
      });
      return;
    }
    const startMs = parseDateInfo(val.startDate).attendanceDate.getTime();
    const endMs = parseDateInfo(val.endDate).attendanceDate.getTime();
    const days = (endMs - startMs) / 86400000;
    if (days > 731) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['endDate'],
        message: 'Date range cannot exceed 731 days in one analytics request.',
      });
    }
  }
};

const filterShape = {
  branchId: objectIdSchema.optional(),
  batchId: objectIdSchema.optional(),
  academicSessionId: objectIdSchema.optional(),
  subjectId: objectIdSchema.optional(),
  teacherId: objectIdSchema.optional(),
  studentId: objectIdSchema.optional(),
  status: z.enum(RECORD_STATUS_VALUES).optional(),
  date: optionalDateKeyField('Date').optional(),
  month: z
    .string()
    .trim()
    .refine((v) => Boolean(monthBounds(v)), 'Month must be in YYYY-MM format.')
    .optional(),
  startDate: optionalDateKeyField('Start date').optional(),
  endDate: optionalDateKeyField('End date').optional(),
  lowAttendanceThreshold: z.coerce.number().min(1).max(100).optional(),
  threshold: z.coerce.number().min(1).max(100).optional(),
  nearMargin: z.coerce.number().min(0).max(25).optional(),
  repeatedAbsencesMin: z.coerce.number().int().min(1).max(30).optional(),
  lateCountsAsPresent: optionalBool(),
  leaveCountsAsPresent: optionalBool(),
  includeFuture: optionalBool(),
  page: z.coerce.number().int().min(1).optional().default(1),
  limit: z.coerce.number().int().min(1).max(100).optional().default(20),
};

const baseAnalyticsFilterSchema = z.object(filterShape).superRefine(validateDateRange);

const lowAttendanceQuerySchema = z
  .object({
    ...filterShape,
    band: z.enum(BAND_FILTERS).optional().default('all'),
  })
  .superRefine(validateDateRange);

const batchComparisonQuerySchema = z
  .object({
    ...filterShape,
    sortBy: z.enum(['percentage_asc', 'percentage_desc', 'sessions_desc', 'name_asc']).optional().default('percentage_asc'),
  })
  .superRefine(validateDateRange);

const analyticsReportQuerySchema = z
  .object({
    ...filterShape,
    reportType: z.enum(REPORT_TYPES).optional().default('institute'),
    exportMode: z.enum(['page', 'export']).optional().default('page'),
    limit: z.coerce.number().int().min(1).max(500).optional().default(25),
  })
  .superRefine(validateDateRange);

module.exports = {
  parse,
  objectIdSchema,
  BAND_FILTERS,
  REPORT_TYPES,
  baseAnalyticsFilterSchema,
  lowAttendanceQuerySchema,
  batchComparisonQuerySchema,
  analyticsReportQuerySchema,
};
