// server/src/validators/timetable.validator.js
// Strict Zod input validation for Timetable Management (/api/timetables).

const { z } = require('zod');
const { DAYS_OF_WEEK, TIMETABLE_STATUS, ENTRY_TYPES, TIME_REGEX, toMinutes } = require('../models/Timetable');
const { parse, objectIdSchema } = require('./branch.validator');

const required = (schema) => z.preprocess((v) => (v === undefined || v === null ? '' : v), schema);
const nullableId = () => z.union([objectIdSchema, z.null()]);
const timeField = (label) =>
  required(
    z.string().trim().refine((v) => TIME_REGEX.test(v), `${label} must be in HH:MM (24-hour) format.`)
  );

const createTimetableSchema = z
  .strictObject({
    academicSessionId: nullableId().optional(),
    batchId: required(objectIdSchema),
    subjectId: nullableId().optional(),
    teacherId: nullableId().optional(),
    entryType: z.enum(ENTRY_TYPES).optional().default('class'),
    title: z.string().trim().max(150, 'Title cannot exceed 150 characters.').optional().default(''),
    room: z.string().trim().max(80, 'Classroom/room cannot exceed 80 characters.').optional().default(''),
    dayOfWeek: required(z.enum(DAYS_OF_WEEK, { message: `Day of week must be one of: ${DAYS_OF_WEEK.join(', ')}.` })),
    startTime: timeField('Start time'),
    endTime: timeField('End time'),
    description: z.string().trim().max(500, 'Description cannot exceed 500 characters.').optional().default(''),
    status: z.enum(Object.values(TIMETABLE_STATUS)).optional().default(TIMETABLE_STATUS.ACTIVE),
  })
  .refine((d) => toMinutes(d.endTime) > toMinutes(d.startTime), {
    message: 'End time must be after start time.',
    path: ['endTime'],
  });

const updateTimetableSchema = z
  .strictObject({
    academicSessionId: nullableId().optional(),
    batchId: objectIdSchema.optional(),
    subjectId: nullableId().optional(),
    teacherId: nullableId().optional(),
    entryType: z.enum(ENTRY_TYPES).optional(),
    title: z.string().trim().max(150, 'Title cannot exceed 150 characters.').optional(),
    room: z.string().trim().max(80, 'Classroom/room cannot exceed 80 characters.').optional(),
    dayOfWeek: z.enum(DAYS_OF_WEEK, { message: `Day of week must be one of: ${DAYS_OF_WEEK.join(', ')}.` }).optional(),
    startTime: z.string().trim().refine((v) => TIME_REGEX.test(v), 'Start time must be in HH:MM (24-hour) format.').optional(),
    endTime: z.string().trim().refine((v) => TIME_REGEX.test(v), 'End time must be in HH:MM (24-hour) format.').optional(),
    description: z.string().trim().max(500, 'Description cannot exceed 500 characters.').optional(),
    status: z.enum(Object.values(TIMETABLE_STATUS)).optional(),
  })
  .refine((d) => Object.values(d).some((v) => v !== undefined), 'Provide at least one field to update.');

const listTimetablesQuerySchema = z.object({
  academicSessionId: objectIdSchema.optional(),
  batchId: objectIdSchema.optional(),
  teacherId: objectIdSchema.optional(),
  subjectId: objectIdSchema.optional(),
  branchId: objectIdSchema.optional(),
  dayOfWeek: z.enum(DAYS_OF_WEEK).optional(),
  room: z.string().trim().max(80).optional(),
  status: z.enum(Object.values(TIMETABLE_STATUS)).optional(),
  page: z.coerce.number().int().min(1).optional().default(1),
  limit: z.coerce.number().int().min(1).max(200).optional().default(100),
});

const conflictCheckQuerySchema = z.object({
  excludeId: objectIdSchema.optional(),
  academicSessionId: objectIdSchema.optional(),
  batchId: objectIdSchema,
  teacherId: objectIdSchema.optional(),
  room: z.string().trim().max(80).optional(),
  dayOfWeek: z.enum(DAYS_OF_WEEK),
  startTime: z.string().trim().refine((v) => TIME_REGEX.test(v), 'Start time must be in HH:MM format.'),
  endTime: z.string().trim().refine((v) => TIME_REGEX.test(v), 'End time must be in HH:MM format.'),
});

module.exports = {
  parse,
  objectIdSchema,
  createTimetableSchema,
  updateTimetableSchema,
  listTimetablesQuerySchema,
  conflictCheckQuerySchema,
};
