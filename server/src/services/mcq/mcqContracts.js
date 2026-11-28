// server/src/services/mcq/mcqContracts.js
// Canonical data contracts, Zod schemas, rounding utilities, and immutable snapshot adapters for the MCQ Engine (Module 27).
// Reuses Module 26 Question & QuestionVersion contracts directly without creating a duplicate question store.

const { z } = require('zod');
const AppError = require('../../utils/AppError');

const MCQ_QUESTION_TYPES = Object.freeze(['single_choice', 'multiple_choice', 'true_false']);
const MCQ_TYPE_SET = new Set(MCQ_QUESTION_TYPES);

const MCQ_RESPONSE_STATUSES = Object.freeze({
  NOT_VISITED:         'not_visited',
  UNANSWERED:          'unanswered',
  ANSWERED:            'answered',
  MARKED_FOR_REVIEW:   'marked_for_review',
  ANSWERED_AND_MARKED: 'answered_and_marked',
});

const PARTIAL_MARKING_MODES = Object.freeze({
  NONE:         'all_or_nothing',
  PROPORTIONAL: 'partial_proportional',
  NET:          'partial_net',
});

const UNANSWERED_POLICIES = Object.freeze({
  ZERO:            'zero',
  DEDUCT_NEGATIVE: 'deduct_negative',
});

const PARTIAL_WRONG_PENALTY_MODES = Object.freeze({
  NEGATIVE_MARKS: 'negative_marks',
  ZERO:           'zero',
});

const MCQ_POLICY_DEFAULTS = Object.freeze({
  partialMarkingMode:      PARTIAL_MARKING_MODES.NONE,
  unansweredPolicy:        UNANSWERED_POLICIES.ZERO,
  partialWrongPenaltyMode: PARTIAL_WRONG_PENALTY_MODES.NEGATIVE_MARKS,
  roundDecimals:           2,
});

const roundMarks = (value, decimals = 2) => {
  const num = Number(value);
  if (!Number.isFinite(num)) return 0;
  const d = Math.min(4, Math.max(0, Number.isInteger(decimals) ? decimals : 2));
  const factor = 10 ** d;
  const sign = num < 0 ? -1 : 1;
  const scaled = Math.round(Math.abs(num) * factor + 1e-9);
  const res = (sign * scaled) / factor;
  return Object.is(res, -0) ? 0 : res;
};

const mcqOptionContractSchema = z.strictObject({
  optionId: z.string().trim().min(1).max(40),
  text: z.string().trim().min(1).max(2000),
  attachmentFileId: z.any().nullable().optional().default(null),
  order: z.coerce.number().int().min(0).max(100).optional().default(0),
});

const mcqEvaluationPolicySchema = z.strictObject({
  partialMarkingMode: z.enum(Object.values(PARTIAL_MARKING_MODES)).optional().default(MCQ_POLICY_DEFAULTS.partialMarkingMode),
  unansweredPolicy: z.enum(Object.values(UNANSWERED_POLICIES)).optional().default(MCQ_POLICY_DEFAULTS.unansweredPolicy),
  partialWrongPenaltyMode: z
    .enum(Object.values(PARTIAL_WRONG_PENALTY_MODES))
    .optional()
    .default(MCQ_POLICY_DEFAULTS.partialWrongPenaltyMode),
  roundDecimals: z.coerce.number().int().min(0).max(4).optional().default(MCQ_POLICY_DEFAULTS.roundDecimals),
});

const mcqQuestionSnapshotSchema = z
  .object({
    questionId: z.string().trim().min(1),
    version: z.coerce.number().int().min(1).default(1),
    questionType: z.enum(MCQ_QUESTION_TYPES),
    questionText: z.string().trim().min(1).max(10000),
    options: z.array(mcqOptionContractSchema).min(2).max(10),
    marks: z.coerce.number().min(0.25).max(1000),
    negativeMarks: z.coerce.number().min(0).max(1000).default(0),
    partialMarkingAllowed: z.boolean().default(false),
    shuffleOptionsDefault: z.boolean().default(false),
    answerKey: z.object({
      correctOptionIds: z.array(z.string().trim().min(1).max(40)).min(1),
    }),
    explanation: z.string().max(5000).optional().default(''),
    evaluationPolicy: mcqEvaluationPolicySchema.optional(),
  })
  .superRefine((snap, ctx) => {
    if (snap.negativeMarks > snap.marks) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['negativeMarks'],
        message: 'Negative marks cannot exceed marks.',
      });
    }
    const optIds = snap.options.map((o) => o.optionId);
    if (new Set(optIds).size !== optIds.length) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['options'],
        message: 'Option IDs in MCQ snapshot must be unique.',
      });
    }
    if (snap.questionType === 'true_false' && snap.options.length !== 2) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['options'],
        message: 'True/False questions must have exactly 2 options.',
      });
    }
    if ((snap.questionType === 'single_choice' || snap.questionType === 'true_false') && snap.answerKey.correctOptionIds.length !== 1) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['answerKey', 'correctOptionIds'],
        message: `${snap.questionType} requires exactly 1 correctOptionId.`,
      });
    }
    const optSet = new Set(optIds);
    for (const cid of snap.answerKey.correctOptionIds) {
      if (!optSet.has(cid)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['answerKey', 'correctOptionIds'],
          message: `Correct option "${cid}" does not exist in snapshot options.`,
        });
      }
    }
  });

const mcqAnswerSelectionSchema = z.strictObject({
  questionId: z.string().trim().min(1),
  selectedOptionIds: z.array(z.string().trim().min(1).max(40)).max(20).optional().default([]),
  flaggedForReview: z.boolean().optional().default(false),
});

/**
 * Convert a Module 26 Question / QuestionVersion snapshot into an immutable trusted MCQ snapshot.
 */
const createMcqQuestionSnapshot = (questionDoc, { versionRecord = null, policyOverrides = {} } = {}) => {
  if (!questionDoc) {
    throw AppError.badRequest('Question source is required to create an MCQ snapshot.', { code: 'INVALID_MCQ_SNAPSHOT' });
  }
  const source = versionRecord?.snapshot ? versionRecord.snapshot : questionDoc;
  const questionType = source.questionType || questionDoc.questionType;

  if (!MCQ_TYPE_SET.has(questionType)) {
    throw AppError.badRequest(`Question type "${questionType}" is not supported by the MCQ engine.`, {
      code: 'UNSUPPORTED_MCQ_TYPE',
    });
  }

  const effectivePolicy = mcqEvaluationPolicySchema.parse({
    ...(policyOverrides || {}),
    partialMarkingMode:
      source.partialMarkingAllowed === false && policyOverrides?.partialMarkingMode && policyOverrides.partialMarkingMode !== PARTIAL_MARKING_MODES.NONE
        ? PARTIAL_MARKING_MODES.NONE
        : policyOverrides?.partialMarkingMode || (source.partialMarkingAllowed ? PARTIAL_MARKING_MODES.PROPORTIONAL : PARTIAL_MARKING_MODES.NONE),
  });

  const candidate = {
    questionId: String(questionDoc._id || questionDoc.questionId || source._id || ''),
    version: Number(versionRecord?.version || questionDoc.version || 1),
    questionType,
    questionText: String(source.questionText || '').trim(),
    options: (source.options || []).map((o, idx) => ({
      optionId: String(o.optionId || `opt_${idx + 1}`).trim(),
      text: String(o.text || '').trim(),
      attachmentFileId: o.attachmentFileId ? String(o.attachmentFileId) : null,
      order: Number.isInteger(o.order) ? o.order : idx + 1,
    })),
    marks: Number(source.marks ?? 1),
    negativeMarks: Number(source.negativeMarks ?? 0),
    partialMarkingAllowed: Boolean(source.partialMarkingAllowed),
    shuffleOptionsDefault: Boolean(source.typeConfig?.shuffleOptionsDefault),
    answerKey: {
      correctOptionIds: [...new Set((source.answerKey?.correctOptionIds || []).map((id) => String(id).trim()).filter(Boolean))],
    },
    explanation: String(source.explanation || '').trim(),
    evaluationPolicy: effectivePolicy,
  };

  const parsed = mcqQuestionSnapshotSchema.safeParse(candidate);
  if (!parsed.success) {
    throw AppError.badRequest(
      parsed.error.issues.map((i) => `${i.path.join('.') || 'snapshot'}: ${i.message}`).join('; '),
      { code: 'INVALID_MCQ_SNAPSHOT' }
    );
  }

  return Object.freeze({
    ...parsed.data,
    options: Object.freeze(parsed.data.options.map((o) => Object.freeze({ ...o }))),
    answerKey: Object.freeze({
      correctOptionIds: Object.freeze([...parsed.data.answerKey.correctOptionIds]),
    }),
    evaluationPolicy: Object.freeze({ ...parsed.data.evaluationPolicy }),
    attachmentFileIds: (source.attachmentFileIds || questionDoc.attachmentFileIds || []).map(String),
    attachments: Array.isArray(questionDoc.attachments) ? questionDoc.attachments : [],
    difficulty: source.difficulty || questionDoc.difficulty || 'medium',
    subject: questionDoc.subject || null,
    topic: source.topic || questionDoc.topic || '',
  });
};

/**
 * Produce a student-safe delivery DTO omitting answerKey & explanation completely.
 */
const sanitizeMcqDeliveryQuestion = (snapshot) => ({
  questionId: snapshot.questionId,
  version: snapshot.version,
  questionType: snapshot.questionType,
  questionText: snapshot.questionText,
  options: (snapshot.options || []).map((opt, idx) => ({
    optionId: opt.optionId,
    text: opt.text,
    attachmentFileId: opt.attachmentFileId || null,
    displayIndex: idx,
    displayLabel: String.fromCharCode(65 + idx),
  })),
  marks: snapshot.marks,
  negativeMarks: snapshot.negativeMarks,
  partialMarkingAllowed: snapshot.partialMarkingAllowed,
  attachments: snapshot.attachments || [],
  difficulty: snapshot.difficulty || 'medium',
  subject: snapshot.subject || null,
  topic: snapshot.topic || '',
});

module.exports = {
  MCQ_QUESTION_TYPES,
  MCQ_TYPE_SET,
  MCQ_RESPONSE_STATUSES,
  PARTIAL_MARKING_MODES,
  UNANSWERED_POLICIES,
  PARTIAL_WRONG_PENALTY_MODES,
  MCQ_POLICY_DEFAULTS,
  roundMarks,
  mcqOptionContractSchema,
  mcqEvaluationPolicySchema,
  mcqQuestionSnapshotSchema,
  mcqAnswerSelectionSchema,
  createMcqQuestionSnapshot,
  sanitizeMcqDeliveryQuestion,
};
