// server/src/validators/assessmentAttempt.validator.js
// Strict Zod schemas for Assessment Attempt Runtime (/api/assessment-attempts, Module 30).

const { z } = require('zod');
const { parse, objectIdSchema } = require('./branch.validator');
const { sanitizePlainText, DANGEROUS_HTML_PATTERN } = require('./questionBank.validator');
const { ATTEMPT_STATUSES } = require('../models/AssessmentAttempt');

const safeShortText = (max, label) =>
  z
    .string()
    .transform(sanitizePlainText)
    .refine((v) => v.length <= max, `${label} cannot exceed ${max} characters.`)
    .refine((v) => !DANGEROUS_HTML_PATTERN.test(v), `${label} contains unsafe script or event-handler markup.`);

const assessmentIdParamSchema = z.strictObject({ assessmentId: objectIdSchema });
const attemptIdParamSchema = z.strictObject({ attemptId: objectIdSchema });
const attemptQuestionParamSchema = z.strictObject({
  attemptId: objectIdSchema,
  questionId: objectIdSchema,
});

const listAvailableQuerySchema = z.object({
  assessmentType: safeShortText(40, 'Assessment type').optional(),
  subjectId: objectIdSchema.optional(),
  courseId: objectIdSchema.optional(),
  page: z.coerce.number().int().min(1).optional().default(1),
  limit: z.coerce.number().int().min(1).max(50).optional().default(20),
});

const listAssessmentAttemptsQuerySchema = z.object({
  status: z.enum(Object.values(ATTEMPT_STATUSES)).optional(),
  page: z.coerce.number().int().min(1).optional().default(1),
  limit: z.coerce.number().int().min(1).max(50).optional().default(20),
});

const startAttemptSchema = z.strictObject({
  clientStartRequestId: safeShortText(120, 'Client start ID').optional(),
});

const responsePayloadSchema = z.strictObject({
  selectedOptionIds: z.array(safeShortText(80, 'Option ID')).max(25).optional(),
  textResponse: safeShortText(20000, 'Text response').optional(),
  blankResponses: z.record(z.string().max(40), safeShortText(1000, 'Blank answer')).optional(),
  matchingPairs: z
    .array(
      z.strictObject({
        leftId: safeShortText(40, 'Left ID'),
        rightId: safeShortText(40, 'Right ID'),
      })
    )
    .max(25)
    .optional(),
  orderedIds: z.array(safeShortText(40, 'Order ID')).max(25).optional(),
  numericalValue: z.union([z.number().finite(), safeShortText(60, 'Numerical response'), z.null()]).optional(),
  subResponses: z.record(z.string().max(40), z.any()).optional(),
  attachmentFileIds: z.array(objectIdSchema).max(5).optional(),
});

const saveResponseSchema = z.strictObject({
  response: responsePayloadSchema.optional().default({}),
  markedForReview: z.boolean().optional(),
  markVisitedOnly: z.boolean().optional().default(false),
  expectedRevision: z.coerce.number().int().min(0).max(1000000).optional(),
  clientSaveId: safeShortText(120, 'Client save ID').optional(),
  timeSpentSeconds: z.coerce.number().int().min(0).max(86400).optional(),
  currentQuestionIndex: z.coerce.number().int().min(0).max(1000).optional(),
});

const batchSaveItemSchema = z.strictObject({
  questionId: objectIdSchema,
  response: responsePayloadSchema.optional().default({}),
  markedForReview: z.boolean().optional(),
  expectedRevision: z.coerce.number().int().min(0).max(1000000).optional(),
  clientSaveId: safeShortText(120, 'Client save ID').optional(),
  timeSpentSeconds: z.coerce.number().int().min(0).max(86400).optional(),
});

const batchSaveResponsesSchema = z.strictObject({
  items: z.array(batchSaveItemSchema).min(1).max(100),
  currentQuestionIndex: z.coerce.number().int().min(0).max(1000).optional(),
});

const markReviewSchema = z.strictObject({
  markedForReview: z.boolean(),
});

const submitAttemptSchema = z.strictObject({
  clientSubmitRequestId: safeShortText(120, 'Client submit ID').optional(),
});

const invalidateAttemptSchema = z.strictObject({
  reason: safeShortText(500, 'Invalidation reason').refine((v) => v.length >= 3, 'Reason must be at least 3 characters.'),
});

module.exports = {
  parse,
  assessmentIdParamSchema,
  attemptIdParamSchema,
  attemptQuestionParamSchema,
  listAvailableQuerySchema,
  listAssessmentAttemptsQuerySchema,
  startAttemptSchema,
  responsePayloadSchema,
  saveResponseSchema,
  batchSaveResponsesSchema,
  markReviewSchema,
  submitAttemptSchema,
  invalidateAttemptSchema,
};
