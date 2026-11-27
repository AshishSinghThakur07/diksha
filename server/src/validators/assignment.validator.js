// server/src/validators/assignment.validator.js
// Strict Zod schemas for DIKSHA Assignment Management System (Module 24).

const { z } = require('zod');
const { parse, objectIdSchema } = require('./branch.validator');
const {
  ASSIGNMENT_STATUS,
  ASSIGNMENT_TYPES,
  DIFFICULTY_LEVELS,
  SUBMISSION_TYPES,
  ALLOWED_SUBMISSION_EXTENSIONS,
} = require('../models/Assignment');

const optionalObjectId = z
  .union([objectIdSchema, z.null(), z.literal('')])
  .optional()
  .transform((v) => (v === undefined ? undefined : v || null));

const optionalDate = z
  .union([z.coerce.date(), z.null(), z.literal('')])
  .optional()
  .transform((v) => (v === undefined ? undefined : v === '' ? null : v));

const optionalChapterNumber = z
  .union([z.coerce.number().int().min(1).max(999), z.null(), z.literal('')])
  .optional()
  .transform((v) => (v === undefined ? undefined : v === '' ? null : v));

const assignmentIdParamSchema = z.strictObject({ id: objectIdSchema });
const submissionIdParamSchema = z.strictObject({ id: objectIdSchema });

const createAssignmentSchema = z.strictObject({
  title:                  z.string().trim().min(3, 'Title must be at least 3 characters.').max(200),
  description:            z.string().trim().max(3000).optional().default(''),
  instructions:           z.string().trim().max(8000).optional().default(''),
  branchId:               optionalObjectId,
  academicSessionId:      optionalObjectId,
  courseId:               optionalObjectId,
  subjectId:              optionalObjectId,
  chapterNumber:          optionalChapterNumber,
  chapterTitle:           z.string().trim().max(150).optional().default(''),
  topic:                  z.string().trim().max(150).optional().default(''),
  assignmentType:         z.enum(ASSIGNMENT_TYPES).optional().default('homework'),
  difficultyLevel:        z.enum(DIFFICULTY_LEVELS).optional().default('all'),
  batchIds:               z.array(objectIdSchema).max(100).optional().default([]),
  studentIds:             z.array(objectIdSchema).max(200).optional().default([]),
  referenceFileIds:       z.array(objectIdSchema).max(10).optional().default([]),
  referenceMaterialIds:   z.array(objectIdSchema).max(10).optional().default([]),
  maximumMarks:           z.coerce.number().min(1).max(10000),
  passingMarks:           z.union([z.coerce.number().min(0).max(10000), z.null(), z.literal('')]).optional().transform((v) => (v === '' || v === undefined ? null : v)),
  availableFrom:          optionalDate,
  dueAt:                  z.coerce.date(),
  allowLateSubmission:    z.boolean().optional().default(false),
  allowResubmission:      z.boolean().optional().default(false),
  maximumAttempts:        z.coerce.number().int().min(1).max(20).optional().default(1),
  allowedSubmissionTypes: z.array(z.enum(SUBMISSION_TYPES)).min(1).optional().default(['file', 'text', 'file_and_text']),
  allowedFileTypes:       z.array(z.enum(ALLOWED_SUBMISSION_EXTENSIONS)).min(1).optional().default(['pdf', 'doc', 'docx', 'jpg', 'jpeg', 'png', 'webp']),
  maximumFileCount:       z.coerce.number().int().min(1).max(10).optional().default(5),
  maximumTextLength:      z.coerce.number().int().min(100).max(50000).optional().default(10000),
  status:                 z.enum([ASSIGNMENT_STATUS.DRAFT, ASSIGNMENT_STATUS.SCHEDULED, ASSIGNMENT_STATUS.PUBLISHED]).optional().default(ASSIGNMENT_STATUS.DRAFT),
  scheduledAt:            optionalDate,
  clientRequestId:        z.string().trim().min(1).max(120).optional(),
});

const updateAssignmentSchema = z.strictObject({
  title:                  z.string().trim().min(3).max(200).optional(),
  description:            z.string().trim().max(3000).optional(),
  instructions:           z.string().trim().max(8000).optional(),
  branchId:               optionalObjectId,
  academicSessionId:      optionalObjectId,
  courseId:               optionalObjectId,
  subjectId:              optionalObjectId,
  chapterNumber:          optionalChapterNumber,
  chapterTitle:           z.string().trim().max(150).optional(),
  topic:                  z.string().trim().max(150).optional(),
  assignmentType:         z.enum(ASSIGNMENT_TYPES).optional(),
  difficultyLevel:        z.enum(DIFFICULTY_LEVELS).optional(),
  batchIds:               z.array(objectIdSchema).max(100).optional(),
  studentIds:             z.array(objectIdSchema).max(200).optional(),
  referenceFileIds:       z.array(objectIdSchema).max(10).optional(),
  referenceMaterialIds:   z.array(objectIdSchema).max(10).optional(),
  maximumMarks:           z.coerce.number().min(1).max(10000).optional(),
  passingMarks:           z.union([z.coerce.number().min(0).max(10000), z.null(), z.literal('')]).optional().transform((v) => (v === '' ? null : v)),
  availableFrom:          optionalDate,
  dueAt:                  z.coerce.date().optional(),
  allowLateSubmission:    z.boolean().optional(),
  allowResubmission:      z.boolean().optional(),
  maximumAttempts:        z.coerce.number().int().min(1).max(20).optional(),
  allowedSubmissionTypes: z.array(z.enum(SUBMISSION_TYPES)).min(1).optional(),
  allowedFileTypes:       z.array(z.enum(ALLOWED_SUBMISSION_EXTENSIONS)).min(1).optional(),
  maximumFileCount:       z.coerce.number().int().min(1).max(10).optional(),
  maximumTextLength:      z.coerce.number().int().min(100).max(50000).optional(),
  scheduledAt:            optionalDate,
  expectedUpdatedAt:      optionalDate,
});

const publishAssignmentSchema = z.strictObject({
  scheduledAt: optionalDate,
});

const listAssignmentsQuerySchema = z.object({
  status:         z.string().trim().max(40).optional(),
  subjectId:      objectIdSchema.optional(),
  courseId:       objectIdSchema.optional(),
  batchId:        objectIdSchema.optional(),
  assignmentType: z.enum(ASSIGNMENT_TYPES).optional(),
  search:         z.string().trim().max(120).optional(),
  page:           z.coerce.number().int().min(1).optional().default(1),
  limit:          z.coerce.number().int().min(1).max(50).optional().default(20),
  sortBy:         z.enum(['dueAt', 'publishedAt', 'createdAt', 'title']).optional().default('dueAt'),
  sortOrder:      z.enum(['asc', 'desc']).optional().default('asc'),
});

const STUDENT_DERIVED_STATUSES = ['pending', 'overdue', 'submitted', 'under_review', 'evaluated', 'resubmission_requested'];

const studentAssignmentsQuerySchema = listAssignmentsQuerySchema.extend({
  studentStatus: z.enum(STUDENT_DERIVED_STATUSES).optional(),
});

const parentAssignmentsQuerySchema = studentAssignmentsQuerySchema.extend({
  studentId: objectIdSchema.optional(),
});

const createSubmissionSchema = z.strictObject({
  submissionType:  z.enum(SUBMISSION_TYPES),
  textResponse:    z.string().trim().max(50000).optional().default(''),
  fileIds:         z.array(objectIdSchema).max(10).optional().default([]),
  batchId:         optionalObjectId,
  clientRequestId: z.string().trim().min(1).max(120).optional(),
});

const evaluateSubmissionSchema = z.strictObject({
  marksAwarded:    z.coerce.number().min(0).max(10000),
  teacherFeedback: z.string().trim().max(4000).optional().default(''),
});

const requestResubmissionSchema = z.strictObject({
  reason:          z.string().trim().min(3, 'Please explain what needs to be revised.').max(2000),
  teacherFeedback: z.string().trim().max(4000).optional().default(''),
});

const listSubmissionsQuerySchema = z.object({
  status: z.enum(['submitted', 'under_review', 'evaluated', 'resubmission_requested']).optional(),
  batchId: objectIdSchema.optional(),
  isLate: z.enum(['true', 'false']).optional(),
  page:   z.coerce.number().int().min(1).optional().default(1),
  limit:  z.coerce.number().int().min(1).max(100).optional().default(25),
});

module.exports = {
  parse,
  assignmentIdParamSchema,
  submissionIdParamSchema,
  createAssignmentSchema,
  updateAssignmentSchema,
  publishAssignmentSchema,
  listAssignmentsQuerySchema,
  studentAssignmentsQuerySchema,
  parentAssignmentsQuerySchema,
  createSubmissionSchema,
  evaluateSubmissionSchema,
  requestResubmissionSchema,
  listSubmissionsQuerySchema,
};
