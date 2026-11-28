// server/src/validators/advancedEngine.validator.js
// Strict Zod schemas for Unified Polymorphic Question Engine endpoints (/api/question-engine, Module 28).

const { z } = require('zod');
const { parse, objectIdSchema } = require('./branch.validator');

const responseEnvelopeSchema = z.strictObject({
  selectedOptionIds: z.array(z.string().trim().min(1).max(80)).max(20).optional(),
  textResponse: z.string().max(25000).optional(),
  blankResponses: z.record(z.string().trim().min(1).max(40), z.string().max(1500)).optional(),
  matchingPairs: z
    .array(
      z.strictObject({
        leftId: z.string().trim().min(1).max(40),
        rightId: z.string().trim().min(1).max(40),
      })
    )
    .max(25)
    .optional(),
  orderedIds: z.array(z.string().trim().min(1).max(40)).max(25).optional(),
  numericalValue: z.union([z.number().finite(), z.string().trim().max(40), z.null()]).optional(),
  subResponses: z
    .record(
      z.string().trim().min(1).max(40),
      z.strictObject({
        selectedOptionIds: z.array(z.string().trim().min(1).max(80)).max(20).optional(),
        textResponse: z.string().max(20000).optional(),
        blankResponses: z.record(z.string().trim().min(1).max(40), z.string().max(1500)).optional(),
        numericalValue: z.union([z.number().finite(), z.string().trim().max(40), z.null()]).optional(),
      })
    )
    .optional(),
  attachmentFileIds: z.array(objectIdSchema).max(10).optional(),
});

const unifiedDeliverySchema = z
  .strictObject({
    questionIds: z.array(objectIdSchema).min(1).max(50).optional(),
    questionBankId: objectIdSchema.optional(),
    seed: z.string().trim().min(1).max(120).optional().default('diksha-delivery'),
  })
  .refine((v) => (v.questionIds && v.questionIds.length > 0) || Boolean(v.questionBankId), 'Provide questionIds or questionBankId.');

const unifiedValidateSchema = z.strictObject({
  questionId: objectIdSchema,
  version: z.coerce.number().int().min(1).max(100000).optional(),
  seed: z.string().trim().min(1).max(120).optional().default('diksha-delivery'),
  response: responseEnvelopeSchema.default({}),
});

const unifiedEvaluateSchema = z.strictObject({
  items: z
    .array(
      z.strictObject({
        questionId: objectIdSchema,
        version: z.coerce.number().int().min(1).max(100000).optional(),
        response: responseEnvelopeSchema.default({}),
      })
    )
    .min(1)
    .max(50),
  seed: z.string().trim().min(1).max(120).optional().default('diksha-delivery'),
  includeAnswerKey: z.boolean().optional().default(true),
});

const manualGradePreviewSchema = z.strictObject({
  evaluationRecord: z.object({
    maxMarks: z.coerce.number().min(0.25).max(1000),
    awardedMarks: z.coerce.number().optional().default(0),
    rawResponse: z.record(z.string(), z.any()).optional().default({}),
    manualReviewHistory: z.array(z.any()).optional().default([]),
  }),
  awardedMarks: z.coerce.number().min(0).max(1000),
  feedback: z.string().max(5000).optional().default(''),
  criterionScores: z
    .array(
      z.strictObject({
        criterion: z.string().trim().min(1).max(120),
        marks: z.coerce.number().min(0).max(1000),
      })
    )
    .max(20)
    .optional()
    .default([]),
});

module.exports = {
  parse,
  responseEnvelopeSchema,
  unifiedDeliverySchema,
  unifiedValidateSchema,
  unifiedEvaluateSchema,
  manualGradePreviewSchema,
};
