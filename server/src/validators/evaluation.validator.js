// server/src/validators/evaluation.validator.js
// Strict Zod schemas for Assessment Evaluation REST APIs (/api/evaluations, Module 31).

const { z } = require('zod');
const { parse, objectIdSchema } = require('./branch.validator');
const { sanitizePlainText, DANGEROUS_HTML_PATTERN } = require('./questionBank.validator');
const { EVALUATION_STATUSES } = require('../models/AssessmentEvaluation');
const { QUESTION_EVAL_STATUSES } = require('../models/QuestionEvaluation');
const {
  PARTIAL_MARKING_MODES,
  PARTIAL_WRONG_PENALTY_MODES,
  UNANSWERED_POLICIES,
} = require('../services/mcq/mcqContracts');

const safeShortText = (max, label) =>
  z
    .string()
    .transform(sanitizePlainText)
    .refine((v) => v.length <= max, `${label} cannot exceed ${max} characters.`)
    .refine((v) => !DANGEROUS_HTML_PATTERN.test(v), `${label} contains unsafe script or event-handler markup.`);

const attemptIdParamSchema = z.strictObject({ attemptId: objectIdSchema });
const assessmentIdParamSchema = z.strictObject({ assessmentId: objectIdSchema });
const attemptQuestionParamSchema = z.strictObject({
  attemptId: objectIdSchema,
  questionId: objectIdSchema,
});

const triggerEvaluationSchema = z.strictObject({
  partialMarkingMode: z.enum(Object.values(PARTIAL_MARKING_MODES)).optional(),
  partialWrongPenaltyMode: z.enum(Object.values(PARTIAL_WRONG_PENALTY_MODES)).optional(),
  unansweredPolicy: z.enum(Object.values(UNANSWERED_POLICIES)).optional(),
  roundDecimals: z.coerce.number().int().min(0).max(4).optional(),
});

const getEvaluationQuerySchema = z.object({
  includeQuestions: z
    .union([z.boolean(), z.enum(['true', 'false'])])
    .optional()
    .default(true)
    .transform((v) => v === true || v === 'true'),
  includeAnswerKey: z
    .union([z.boolean(), z.enum(['true', 'false'])])
    .optional()
    .default(false)
    .transform((v) => v === true || v === 'true'),
});

const manualQueueQuerySchema = z.object({
  assessmentId: objectIdSchema.optional(),
  status: z.enum(Object.values(QUESTION_EVAL_STATUSES)).optional(),
  questionType: safeShortText(40, 'Question type').optional(),
  page: z.coerce.number().int().min(1).optional().default(1),
  limit: z.coerce.number().int().min(1).max(50).optional().default(20),
});

const manualGradeQuestionSchema = z.strictObject({
  awardedMarks: z.number().finite(),
  feedback: safeShortText(2000, 'Feedback').optional(),
  isDraft: z.boolean().optional().default(false),
  reason: safeShortText(500, 'Reason').optional().default(''),
});

const finalizeEvaluationSchema = z.strictObject({
  reason: safeShortText(500, 'Finalization note').optional().default(''),
});

const reEvaluateQuestionUpdateSchema = z.strictObject({
  questionId: objectIdSchema,
  awardedMarks: z.number().finite(),
  feedback: safeShortText(2000, 'Feedback').optional(),
});

const reEvaluateSchema = z.strictObject({
  reason: safeShortText(500, 'Reason').refine((v) => v.length >= 3, 'Reason must be at least 3 characters.'),
  questionUpdates: z.array(reEvaluateQuestionUpdateSchema).max(200).optional(),
});

const listAssessmentEvaluationsQuerySchema = z.object({
  evaluationStatus: z.enum(Object.values(EVALUATION_STATUSES)).optional(),
  page: z.coerce.number().int().min(1).optional().default(1),
  limit: z.coerce.number().int().min(1).max(50).optional().default(20),
});

module.exports = {
  parse,
  attemptIdParamSchema,
  assessmentIdParamSchema,
  attemptQuestionParamSchema,
  triggerEvaluationSchema,
  getEvaluationQuerySchema,
  manualQueueQuerySchema,
  manualGradeQuestionSchema,
  finalizeEvaluationSchema,
  reEvaluateSchema,
  listAssessmentEvaluationsQuerySchema,
};
