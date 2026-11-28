// server/src/validators/assessment.validator.js
// Strict Zod schemas and sanitization helpers for DIKSHA Assessment Builder (Module 29).

const { z } = require('zod');
const { parse, objectIdSchema } = require('./branch.validator');
const { sanitizePlainText, DANGEROUS_HTML_PATTERN } = require('./questionBank.validator');
const {
  ASSESSMENT_TYPES,
  ASSESSMENT_STATUSES,
  ASSESSMENT_VISIBILITY,
  NEGATIVE_MARKING_POLICIES,
  NAVIGATION_POLICIES,
  REVIEW_POLICIES,
  RESULT_RELEASE_POLICIES,
  SUBMISSION_POLICIES,
} = require('../models/Assessment');
const { DIFFICULTY_LEVELS, QUESTION_TYPES } = require('../models/Question');

const safeText = (min, max, label) =>
  z
    .string()
    .transform(sanitizePlainText)
    .refine((v) => v.length >= min, `${label} must be at least ${min} character(s).`)
    .refine((v) => v.length <= max, `${label} cannot exceed ${max} characters.`)
    .refine((v) => !DANGEROUS_HTML_PATTERN.test(v), `${label} contains unsafe script or event-handler markup.`);

const safeOptionalText = (max, label) =>
  z
    .string()
    .transform(sanitizePlainText)
    .refine((v) => v.length <= max, `${label} cannot exceed ${max} characters.`)
    .refine((v) => !DANGEROUS_HTML_PATTERN.test(v), `${label} contains unsafe script or event-handler markup.`);

const optionalObjectId = z
  .union([objectIdSchema, z.null(), z.literal('')])
  .optional()
  .transform((v) => (v === undefined ? undefined : v || null));

const optionalDate = z
  .union([z.coerce.date(), z.null(), z.literal('')])
  .optional()
  .transform((v) => (v === undefined ? undefined : v === '' ? null : v));

const booleanQueryFlag = z
  .union([z.boolean(), z.enum(['true', 'false', '1', '0'])])
  .optional()
  .transform((v) => {
    if (v === undefined) return undefined;
    return v === true || v === 'true' || v === '1';
  });

const assessmentIdParamSchema = z.strictObject({ id: objectIdSchema });
const assessmentQuestionParamSchema = z.strictObject({
  id: objectIdSchema,
  questionId: objectIdSchema,
});

const batchIdsSchema = z.array(objectIdSchema).max(50, 'Cannot assign more than 50 batches.');
const chapterNumbersSchema = z.array(z.coerce.number().int().min(1).max(999)).max(50);
const topicsSchema = z.array(safeText(1, 150, 'Topic')).max(50);

const createAssessmentSchema = z.strictObject({
  branchId: optionalObjectId,
  academicSessionId: optionalObjectId,
  courseId: optionalObjectId,
  subjectId: optionalObjectId,
  chapterNumbers: chapterNumbersSchema.optional().default([]),
  topics: topicsSchema.optional().default([]),
  batchIds: batchIdsSchema.optional().default([]),
  assessmentType: z.enum(ASSESSMENT_TYPES).optional().default('class_test'),
  title: safeText(3, 200, 'Assessment title'),
  description: safeOptionalText(3000, 'Description').optional().default(''),
  instructions: safeOptionalText(10000, 'Instructions').optional().default(''),
  passingMarks: z.coerce.number().min(0).max(50000).optional().default(0),
  negativeMarkingPolicy: z.enum(Object.values(NEGATIVE_MARKING_POLICIES)).optional().default(NEGATIVE_MARKING_POLICIES.USE_QUESTION_DEFAULT),
  customNegativeRatio: z.coerce.number().min(0).max(1).optional().default(0.25),
  durationMinutes: z.coerce.number().int().min(1).max(1440).optional().default(60),
  startsAt: optionalDate,
  endsAt: optionalDate,
  scheduledPublishAt: optionalDate,
  lateStartGraceMinutes: z.coerce.number().int().min(0).max(180).optional().default(0),
  maxAttempts: z.coerce.number().int().min(1).max(100).optional().default(1),
  shuffleQuestions: z.boolean().optional().default(false),
  shuffleOptions: z.boolean().optional().default(false),
  navigationPolicy: z.enum(Object.values(NAVIGATION_POLICIES)).optional().default(NAVIGATION_POLICIES.FREE),
  reviewPolicy: z.enum(Object.values(REVIEW_POLICIES)).optional().default(REVIEW_POLICIES.ALLOW_REVIEW_BEFORE_SUBMIT),
  resultReleasePolicy: z.enum(Object.values(RESULT_RELEASE_POLICIES)).optional().default(RESULT_RELEASE_POLICIES.IMMEDIATE),
  submissionPolicy: z.enum(Object.values(SUBMISSION_POLICIES)).optional().default(SUBMISSION_POLICIES.STRICT_AUTO_SUBMIT),
  visibility: z.enum(Object.values(ASSESSMENT_VISIBILITY)).optional().default(ASSESSMENT_VISIBILITY.BATCH_RESTRICTED),
  clientRequestId: z.string().trim().min(1).max(120).optional(),
});

const updateAssessmentSchema = z
  .strictObject({
    branchId: optionalObjectId,
    academicSessionId: optionalObjectId,
    courseId: optionalObjectId,
    subjectId: optionalObjectId,
    chapterNumbers: chapterNumbersSchema.optional(),
    topics: topicsSchema.optional(),
    batchIds: batchIdsSchema.optional(),
    assessmentType: z.enum(ASSESSMENT_TYPES).optional(),
    title: safeText(3, 200, 'Assessment title').optional(),
    description: safeOptionalText(3000, 'Description').optional(),
    instructions: safeOptionalText(10000, 'Instructions').optional(),
    passingMarks: z.coerce.number().min(0).max(50000).optional(),
    negativeMarkingPolicy: z.enum(Object.values(NEGATIVE_MARKING_POLICIES)).optional(),
    customNegativeRatio: z.coerce.number().min(0).max(1).optional(),
    durationMinutes: z.coerce.number().int().min(1).max(1440).optional(),
    startsAt: optionalDate,
    endsAt: optionalDate,
    scheduledPublishAt: optionalDate,
    lateStartGraceMinutes: z.coerce.number().int().min(0).max(180).optional(),
    maxAttempts: z.coerce.number().int().min(1).max(100).optional(),
    shuffleQuestions: z.boolean().optional(),
    shuffleOptions: z.boolean().optional(),
    navigationPolicy: z.enum(Object.values(NAVIGATION_POLICIES)).optional(),
    reviewPolicy: z.enum(Object.values(REVIEW_POLICIES)).optional(),
    resultReleasePolicy: z.enum(Object.values(RESULT_RELEASE_POLICIES)).optional(),
    submissionPolicy: z.enum(Object.values(SUBMISSION_POLICIES)).optional(),
    visibility: z.enum(Object.values(ASSESSMENT_VISIBILITY)).optional(),
    expectedUpdatedAt: optionalDate,
  })
  .refine(
    (obj) => Object.entries(obj).some(([k, v]) => k !== 'expectedUpdatedAt' && v !== undefined),
    'Provide at least one field to update.'
  );

const listAssessmentsQuerySchema = z.object({
  search: safeOptionalText(120, 'Search').optional(),
  assessmentType: z.enum(ASSESSMENT_TYPES).optional(),
  status: z.enum(Object.values(ASSESSMENT_STATUSES)).optional(),
  branchId: objectIdSchema.optional(),
  academicSessionId: objectIdSchema.optional(),
  courseId: objectIdSchema.optional(),
  subjectId: objectIdSchema.optional(),
  batchId: objectIdSchema.optional(),
  chapterNumber: z.coerce.number().int().min(1).max(999).optional(),
  topic: safeOptionalText(150, 'Topic').optional(),
  createdBy: objectIdSchema.optional(),
  page: z.coerce.number().int().min(1).optional().default(1),
  limit: z.coerce.number().int().min(1).max(50).optional().default(20),
  sortBy: z.enum(['createdAt', 'updatedAt', 'startsAt', 'endsAt', 'totalMarks', 'title']).optional().default('createdAt'),
  sortOrder: z.enum(['asc', 'desc']).optional().default('desc'),
});

const summaryQuerySchema = z.object({
  branchId: objectIdSchema.optional(),
  subjectId: objectIdSchema.optional(),
  courseId: objectIdSchema.optional(),
  academicSessionId: objectIdSchema.optional(),
});

const detailQuerySchema = z.object({
  includeAnswerKey: booleanQueryFlag,
});

const addAssessmentQuestionItemSchema = z.strictObject({
  questionId: objectIdSchema,
  marks: z.coerce.number().min(0.25).max(1000).optional(),
  negativeMarks: z.coerce.number().min(0).max(1000).optional(),
  partialMarkingAllowed: z.boolean().optional(),
  sectionTitle: safeOptionalText(120, 'Section title').optional(),
  order: z.coerce.number().int().min(1).max(1000).optional(),
  isRequired: z.boolean().optional(),
});

const addAssessmentQuestionsSchema = z.strictObject({
  items: z.array(addAssessmentQuestionItemSchema).min(1, 'Select at least one question.').max(200),
});

const updateAssessmentQuestionSchema = z
  .strictObject({
    marks: z.coerce.number().min(0.25).max(1000).optional(),
    negativeMarks: z.coerce.number().min(0).max(1000).optional(),
    partialMarkingAllowed: z.boolean().optional(),
    sectionTitle: safeOptionalText(120, 'Section title').optional(),
    isRequired: z.boolean().optional(),
  })
  .refine((obj) => Object.values(obj).some((v) => v !== undefined), 'Provide at least one question setting to update.');

const reorderAssessmentQuestionsSchema = z.strictObject({
  orderedQuestionIds: z.array(objectIdSchema).min(1).max(500),
});

const poolRuleInputSchema = z.strictObject({
  questionBankId: optionalObjectId,
  subjectId: optionalObjectId,
  chapterNumber: z.union([z.coerce.number().int().min(1).max(999), z.null(), z.literal('')]).optional().transform((v) => (v === '' ? null : v ?? null)),
  topic: safeOptionalText(150, 'Topic').optional(),
  difficulty: z.enum(['all', ...DIFFICULTY_LEVELS]).optional().default('all'),
  questionType: z.enum(['all', ...QUESTION_TYPES]).optional().default('all'),
  requestedCount: z.coerce.number().int().min(1).max(200),
});

const sampleRandomPoolSchema = z.strictObject({
  seed: safeOptionalText(120, 'Sampling seed').optional(),
  replaceExisting: z.boolean().optional().default(true),
  sectionTitle: safeOptionalText(120, 'Section title').optional().default('General'),
  rules: z.array(poolRuleInputSchema).min(1, 'Provide at least one sampling rule.').max(15),
});

const publishAssessmentSchema = z.strictObject({
  scheduledPublishAt: optionalDate,
  startsAt: optionalDate,
  endsAt: optionalDate,
});

const createRevisionSchema = z.strictObject({
  title: safeText(3, 200, 'Assessment title').optional(),
  copyQuestions: z.boolean().optional().default(true),
});

module.exports = {
  parse,
  assessmentIdParamSchema,
  assessmentQuestionParamSchema,
  createAssessmentSchema,
  updateAssessmentSchema,
  listAssessmentsQuerySchema,
  summaryQuerySchema,
  detailQuerySchema,
  addAssessmentQuestionsSchema,
  updateAssessmentQuestionSchema,
  reorderAssessmentQuestionsSchema,
  sampleRandomPoolSchema,
  publishAssessmentSchema,
  createRevisionSchema,
};
