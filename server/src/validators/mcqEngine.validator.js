// server/src/validators/mcqEngine.validator.js
// Strict Zod schemas for DIKSHA MCQ Engine preview, delivery, validation, and evaluation APIs (Module 27).

const { z } = require('zod');
const { parse, objectIdSchema } = require('./branch.validator');
const { mcqEvaluationPolicySchema } = require('../services/mcq/mcqContracts');

const deliveryPreviewSchema = z
  .strictObject({
    questionIds: z.array(objectIdSchema).min(1).max(50).optional(),
    questionBankId: objectIdSchema.optional(),
    seed: z.string().trim().min(1).max(120).optional().default('diksha-mcq-preview'),
    shuffleQuestions: z.boolean().optional().default(false),
    shuffleOptions: z.boolean().optional().default(false),
    forceShuffleTrueFalse: z.boolean().optional().default(false),
    maskOptionIds: z.boolean().optional().default(false),
  })
  .refine(
    (v) => (Array.isArray(v.questionIds) && v.questionIds.length > 0) || Boolean(v.questionBankId),
    'Provide questionIds or a questionBankId.'
  );

const validateResponseSchema = z.strictObject({
  questionId: objectIdSchema,
  version: z.coerce.number().int().min(1).max(100000).optional(),
  selectedOptionIds: z.array(z.string().trim().min(1).max(80)).max(20).optional().default([]),
  flaggedForReview: z.boolean().optional().default(false),
  visited: z.boolean().optional().default(true),
  seed: z.string().trim().min(1).max(120).optional(),
  shuffleOptions: z.boolean().optional().default(false),
  forceShuffleTrueFalse: z.boolean().optional().default(false),
  maskOptionIds: z.boolean().optional().default(false),
});

const evaluatePreviewItemSchema = z.strictObject({
  questionId: objectIdSchema,
  version: z.coerce.number().int().min(1).max(100000).optional(),
  selectedOptionIds: z.array(z.string().trim().min(1).max(80)).max(20).optional().default([]),
});

const evaluatePreviewSchema = z.strictObject({
  items: z.array(evaluatePreviewItemSchema).min(1).max(50),
  policy: mcqEvaluationPolicySchema.optional(),
  seed: z.string().trim().min(1).max(120).optional().default('diksha-mcq-preview'),
  shuffleQuestions: z.boolean().optional().default(false),
  shuffleOptions: z.boolean().optional().default(false),
  forceShuffleTrueFalse: z.boolean().optional().default(false),
  maskOptionIds: z.boolean().optional().default(false),
  includeAnswerKey: z.boolean().optional().default(true),
});

module.exports = {
  parse,
  deliveryPreviewSchema,
  validateResponseSchema,
  evaluatePreviewSchema,
};
