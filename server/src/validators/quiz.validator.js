// server/src/validators/quiz.validator.js
// Strict Zod schemas for Quiz System REST APIs (/api/quizzes, Module 32).

const { z } = require('zod');
const { parse, objectIdSchema } = require('./branch.validator');
const { sanitizePlainText, DANGEROUS_HTML_PATTERN } = require('./questionBank.validator');
const { responsePayloadSchema } = require('./assessmentAttempt.validator');
const {
  QUIZ_TYPES,
  QUIZ_VISIBILITIES,
  QUIZ_STATUSES,
  QUIZ_SCORING_POLICIES,
  QUIZ_RESULT_VISIBILITIES,
} = require('../models/Quiz');

const safeShortText = (max, label) =>
  z
    .string()
    .transform(sanitizePlainText)
    .refine((v) => v.length <= max, `${label} cannot exceed ${max} characters.`)
    .refine((v) => !DANGEROUS_HTML_PATTERN.test(v), `${label} contains unsafe script or event-handler markup.`);

const quizIdParamSchema = z.strictObject({ quizId: objectIdSchema });
const quizAttemptParamSchema = z.strictObject({
  quizId: objectIdSchema,
  attemptId: objectIdSchema,
});
const quizAttemptQuestionParamSchema = z.strictObject({
  quizId: objectIdSchema,
  attemptId: objectIdSchema,
  questionId: objectIdSchema,
});

const createQuizSchema = z
  .strictObject({
    title: safeShortText(200, 'Title').refine((v) => v.length >= 3, 'Quiz title must be at least 3 characters.'),
    description: safeShortText(3000, 'Description').optional().default(''),
    instructions: safeShortText(5000, 'Instructions').optional().default(''),
    quizType: z.enum(QUIZ_TYPES.filter((t) => t !== 'self_practice')).default('practice'),
    branchId: objectIdSchema.nullable().optional(),
    academicSessionId: objectIdSchema.nullable().optional(),
    courseId: objectIdSchema.nullable().optional(),
    subjectId: objectIdSchema.nullable().optional(),
    chapterNumbers: z.array(z.coerce.number().int().min(1).max(999)).max(50).optional().default([]),
    topics: z.array(safeShortText(120, 'Topic')).max(50).optional().default([]),
    visibility: z.enum(Object.values(QUIZ_VISIBILITIES).filter((v) => v !== 'self_only')).default('batch_restricted'),
    batchIds: z.array(objectIdSchema).max(50).optional().default([]),
    durationMinutes: z.coerce.number().int().min(1).max(360).nullable().optional().default(null),
    attemptLimit: z.coerce.number().int().min(0).max(50).optional().default(0),
    passingMarks: z.coerce.number().min(0).max(10000).optional().default(0),
    randomizeQuestions: z.boolean().optional().default(false),
    randomizeOptions: z.boolean().optional().default(true),
    scoringPolicy: z.enum(Object.values(QUIZ_SCORING_POLICIES)).optional().default(QUIZ_SCORING_POLICIES.NO_NEGATIVE),
    customNegativeRatio: z.coerce.number().min(0).max(1).optional().default(0.25),
    partialMarkingEnabled: z.boolean().optional().default(true),
    startsAt: z.string().datetime().nullable().optional(),
    endsAt: z.string().datetime().nullable().optional(),
    scheduledPublishAt: z.string().datetime().nullable().optional(),
    resultVisibility: z
      .enum(Object.values(QUIZ_RESULT_VISIBILITIES))
      .optional()
      .default(QUIZ_RESULT_VISIBILITIES.IMMEDIATE_WITH_EXPLANATIONS),
    showExplanations: z.boolean().optional().default(true),
    allowReview: z.boolean().optional().default(true),
  })
  .superRefine((d, ctx) => {
    if (d.startsAt && d.endsAt && new Date(d.endsAt) <= new Date(d.startsAt)) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['endsAt'], message: 'End date must be after start date.' });
    }
  });

const updateQuizSchema = z
  .strictObject({
    title: safeShortText(200, 'Title').refine((v) => v.length >= 3, 'Quiz title must be at least 3 characters.').optional(),
    description: safeShortText(3000, 'Description').optional(),
    instructions: safeShortText(5000, 'Instructions').optional(),
    quizType: z.enum(QUIZ_TYPES.filter((t) => t !== 'self_practice')).optional(),
    subjectId: objectIdSchema.nullable().optional(),
    courseId: objectIdSchema.nullable().optional(),
    chapterNumbers: z.array(z.coerce.number().int().min(1).max(999)).max(50).optional(),
    topics: z.array(safeShortText(120, 'Topic')).max(50).optional(),
    visibility: z.enum(Object.values(QUIZ_VISIBILITIES).filter((v) => v !== 'self_only')).optional(),
    batchIds: z.array(objectIdSchema).max(50).optional(),
    durationMinutes: z.coerce.number().int().min(1).max(360).nullable().optional(),
    attemptLimit: z.coerce.number().int().min(0).max(50).optional(),
    passingMarks: z.coerce.number().min(0).max(10000).optional(),
    randomizeQuestions: z.boolean().optional(),
    randomizeOptions: z.boolean().optional(),
    scoringPolicy: z.enum(Object.values(QUIZ_SCORING_POLICIES)).optional(),
    customNegativeRatio: z.coerce.number().min(0).max(1).optional(),
    partialMarkingEnabled: z.boolean().optional(),
    startsAt: z.string().datetime().nullable().optional(),
    endsAt: z.string().datetime().nullable().optional(),
    resultVisibility: z.enum(Object.values(QUIZ_RESULT_VISIBILITIES)).optional(),
    showExplanations: z.boolean().optional(),
    allowReview: z.boolean().optional(),
  });

const listQuizzesQuerySchema = z.object({
  quizType: z.enum(QUIZ_TYPES).optional(),
  status: z.enum(Object.values(QUIZ_STATUSES)).optional(),
  subjectId: objectIdSchema.optional(),
  batchId: objectIdSchema.optional(),
  studentId: objectIdSchema.optional(),
  selfPracticeOnly: z
    .union([z.boolean(), z.enum(['true', 'false'])])
    .optional()
    .transform((v) => v === true || v === 'true'),
  search: safeShortText(120, 'Search').optional(),
  page: z.coerce.number().int().min(1).optional().default(1),
  limit: z.coerce.number().int().min(1).max(50).optional().default(20),
});

const studentQuizDetailQuerySchema = z.object({
  studentId: objectIdSchema.optional(),
});

const quizOverviewQuerySchema = z.object({
  page: z.coerce.number().int().min(1).optional().default(1),
  limit: z.coerce.number().int().min(1).max(100).optional().default(25),
});

const selectQuizQuestionsSchema = z.strictObject({
  items: z
    .array(
      z.strictObject({
        questionId: objectIdSchema,
        marks: z.coerce.number().min(0.25).max(1000).optional(),
        negativeMarks: z.coerce.number().min(0).max(1000).optional(),
        partialMarkingAllowed: z.boolean().optional(),
      })
    )
    .min(1)
    .max(200),
  replaceExisting: z.boolean().optional().default(false),
});

const sampleQuizPoolSchema = z.strictObject({
  questionBankId: objectIdSchema.optional(),
  subjectId: objectIdSchema.optional(),
  chapterNumbers: z.array(z.coerce.number().int().min(1).max(999)).max(50).optional(),
  topics: z.array(safeShortText(120, 'Topic')).max(50).optional(),
  difficulty: z.enum(['all', 'easy', 'medium', 'hard']).optional().default('all'),
  questionType: safeShortText(40, 'Question type').optional().default('all'),
  count: z.coerce.number().int().min(1).max(100).default(10),
  replaceExisting: z.boolean().optional().default(false),
  seed: safeShortText(120, 'Seed').optional(),
});

const createSelfPracticeQuizSchema = z.strictObject({
  title: safeShortText(200, 'Title').optional(),
  subjectId: objectIdSchema.optional(),
  chapterNumbers: z.array(z.coerce.number().int().min(1).max(999)).max(20).optional().default([]),
  topics: z.array(safeShortText(120, 'Topic')).max(20).optional().default([]),
  difficulty: z.enum(['all', 'easy', 'medium', 'hard']).optional().default('all'),
  questionCount: z.coerce.number().int().min(1).max(50).optional().default(10),
  durationMinutes: z.coerce.number().int().min(1).max(180).nullable().optional().default(null),
});

const startQuizAttemptSchema = z.strictObject({
  clientStartRequestId: safeShortText(120, 'Client start ID').optional(),
});

const saveQuizResponseSchema = z.strictObject({
  questionId: objectIdSchema,
  response: responsePayloadSchema.optional().default({}),
  flaggedForReview: z.boolean().optional(),
});

const saveQuizResponsesPayloadSchema = z.union([
  saveQuizResponseSchema,
  z.strictObject({
    responses: z.array(saveQuizResponseSchema).min(1).max(200),
  }),
]);

const submitQuizSchema = z.strictObject({
  clientSubmitRequestId: safeShortText(120, 'Client submit ID').optional(),
  responses: z.array(saveQuizResponseSchema).max(200).optional(),
});

module.exports = {
  parse,
  quizIdParamSchema,
  quizAttemptParamSchema,
  quizAttemptQuestionParamSchema,
  createQuizSchema,
  updateQuizSchema,
  listQuizzesQuerySchema,
  studentQuizDetailQuerySchema,
  quizOverviewQuerySchema,
  selectQuizQuestionsSchema,
  sampleQuizPoolSchema,
  createSelfPracticeQuizSchema,
  startQuizAttemptSchema,
  saveQuizResponseSchema,
  saveQuizResponsesPayloadSchema,
  submitQuizSchema,
};
