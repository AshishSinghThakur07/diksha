// server/src/validators/attendance.validator.js
// Strict Zod input validation for Attendance Management (/api/attendance).

const { z } = require('zod');
const { parse, objectIdSchema } = require('./branch.validator');
const {
  RECORD_STATUS_VALUES,
  SESSION_STATUS_VALUES,
  parseDateInfo,
  monthBounds,
} = require('../attendance/calculations');

const required = (schema) => z.preprocess((v) => (v === undefined || v === null ? '' : v), schema);
const nullableId = () => z.union([objectIdSchema, z.null()]);

const dateKeyField = (label = 'Attendance date') =>
  required(
    z.string().trim().refine((v) => Boolean(parseDateInfo(v)), `${label} must be a valid YYYY-MM-DD calendar date.`)
  );

const optionalDateKeyField = (label = 'Date') =>
  z.string().trim().refine((v) => Boolean(parseDateInfo(v)), `${label} must be a valid YYYY-MM-DD calendar date.`);

const recordEntrySchema = z.strictObject({
  studentId: required(objectIdSchema),
  status: required(
    z.enum(RECORD_STATUS_VALUES, {
      message: `Status must be one of: ${RECORD_STATUS_VALUES.join(', ')}.`,
    })
  ),
  remarks: z.string().trim().max(300, 'Remarks cannot exceed 300 characters.').optional().default(''),
});

const createSessionSchema = z.strictObject({
  batchId: required(objectIdSchema),
  attendanceDate: dateKeyField('Attendance date'),
  timetableEntryId: nullableId().optional(),
  academicSessionId: nullableId().optional(),
  subjectId: nullableId().optional(),
  teacherId: nullableId().optional(),
  lateCountsAsPresent: z.boolean().optional(),
  notes: z.string().trim().max(500, 'Notes cannot exceed 500 characters.').optional().default(''),
  sessionStatus: z.enum(SESSION_STATUS_VALUES).optional(),
  records: z.array(recordEntrySchema).max(500, 'Too many student records in one session.').optional().default([]),
});

const updateSessionSchema = z
  .strictObject({
    academicSessionId: nullableId().optional(),
    subjectId: nullableId().optional(),
    teacherId: nullableId().optional(),
    lateCountsAsPresent: z.boolean().optional(),
    notes: z.string().trim().max(500, 'Notes cannot exceed 500 characters.').optional(),
    sessionStatus: z.enum(SESSION_STATUS_VALUES).optional(),
    reason: z.string().trim().max(250, 'Reason cannot exceed 250 characters.').optional(),
    expectedUpdatedAt: z.string().trim().datetime({ offset: true }).optional(),
  })
  .refine((d) => Object.values(d).some((v) => v !== undefined), 'Provide at least one field to update.');

const bulkMarkRecordsSchema = z.strictObject({
  records: z
    .array(recordEntrySchema)
    .min(1, 'Provide at least one student attendance record.')
    .max(500, 'Too many student records in one request.'),
  sessionStatus: z.enum(SESSION_STATUS_VALUES).optional(),
  reason: z.string().trim().max(250, 'Reason cannot exceed 250 characters.').optional().default(''),
  expectedUpdatedAt: z.string().trim().datetime({ offset: true }).optional(),
});

const updateSingleRecordSchema = z
  .strictObject({
    status: z
      .enum(RECORD_STATUS_VALUES, {
        message: `Status must be one of: ${RECORD_STATUS_VALUES.join(', ')}.`,
      })
      .optional(),
    remarks: z.string().trim().max(300, 'Remarks cannot exceed 300 characters.').optional(),
    reason: z.string().trim().max(250, 'Reason cannot exceed 250 characters.').optional().default(''),
    expectedUpdatedAt: z.string().trim().datetime({ offset: true }).optional(),
  })
  .refine(
    (d) => d.status !== undefined || d.remarks !== undefined,
    'Provide status or remarks to update.'
  );

const listSessionsQuerySchema = z.object({
  branchId: objectIdSchema.optional(),
  batchId: objectIdSchema.optional(),
  studentId: objectIdSchema.optional(),
  teacherId: objectIdSchema.optional(),
  subjectId: objectIdSchema.optional(),
  academicSessionId: objectIdSchema.optional(),
  timetableEntryId: objectIdSchema.optional(),
  sessionStatus: z.enum(SESSION_STATUS_VALUES).optional(),
  status: z.enum(RECORD_STATUS_VALUES).optional(),
  date: optionalDateKeyField('Date').optional(),
  startDate: optionalDateKeyField('Start date').optional(),
  endDate: optionalDateKeyField('End date').optional(),
  page: z.coerce.number().int().min(1).optional().default(1),
  limit: z.coerce.number().int().min(1).max(100).optional().default(20),
});

const dateRangeFilterQuerySchema = z.object({
  month: z
    .string()
    .trim()
    .refine((v) => Boolean(monthBounds(v)), 'Month must be in YYYY-MM format.')
    .optional(),
  date: optionalDateKeyField('Date').optional(),
  startDate: optionalDateKeyField('Start date').optional(),
  endDate: optionalDateKeyField('End date').optional(),
  batchId: objectIdSchema.optional(),
  studentId: objectIdSchema.optional(),
  teacherId: objectIdSchema.optional(),
  subjectId: objectIdSchema.optional(),
  academicSessionId: objectIdSchema.optional(),
  status: z.enum(RECORD_STATUS_VALUES).optional(),
  page: z.coerce.number().int().min(1).optional().default(1),
  limit: z.coerce.number().int().min(1).max(100).optional().default(20),
});

const analyticsQuerySchema = z.object({
  branchId: objectIdSchema.optional(),
  batchId: objectIdSchema.optional(),
  academicSessionId: objectIdSchema.optional(),
  teacherId: objectIdSchema.optional(),
  subjectId: objectIdSchema.optional(),
  studentId: objectIdSchema.optional(),
  status: z.enum(RECORD_STATUS_VALUES).optional(),
  date: optionalDateKeyField('Date').optional(),
  startDate: optionalDateKeyField('Start date').optional(),
  endDate: optionalDateKeyField('End date').optional(),
  lowAttendanceThreshold: z.coerce.number().min(0).max(100).optional().default(75),
});

const reportsQuerySchema = z.object({
  branchId: objectIdSchema.optional(),
  batchId: objectIdSchema.optional(),
  academicSessionId: objectIdSchema.optional(),
  subjectId: objectIdSchema.optional(),
  studentId: objectIdSchema.optional(),
  teacherId: objectIdSchema.optional(),
  status: z.enum(RECORD_STATUS_VALUES).optional(),
  date: optionalDateKeyField('Date').optional(),
  startDate: optionalDateKeyField('Start date').optional(),
  endDate: optionalDateKeyField('End date').optional(),
  page: z.coerce.number().int().min(1).optional().default(1),
  limit: z.coerce.number().int().min(1).max(500).optional().default(50),
});

const teacherMeQuerySchema = z.object({
  date: optionalDateKeyField('Date').optional(),
});

module.exports = {
  parse,
  objectIdSchema,
  createSessionSchema,
  updateSessionSchema,
  bulkMarkRecordsSchema,
  updateSingleRecordSchema,
  listSessionsQuerySchema,
  dateRangeFilterQuerySchema,
  analyticsQuerySchema,
  reportsQuerySchema,
  teacherMeQuerySchema,
};
