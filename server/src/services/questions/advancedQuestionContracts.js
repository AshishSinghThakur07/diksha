// server/src/services/questions/advancedQuestionContracts.js
// Unified response, key-safe delivery & polymorphic adapter registry for Modules 26, 27 & 28.

const AppError = require('../../utils/AppError');
const { QUESTION_TYPES } = require('../../models/Question');
const { createMcqQuestionSnapshot, roundMarks, sanitizeMcqDeliveryQuestion } = require('../mcq/mcqContracts');
const { validateMcqSelection } = require('../mcq/mcqValidation.service');
const { evaluateSingleMcqResponse } = require('../mcq/objectiveEvaluation.service');
const { validateFillBlankResponse, evaluateFillBlankResponse } = require('./fillBlank.engine');
const { validateTextAnswerResponse, evaluateTextAnswerResponse } = require('./textAnswer.engine');
const {
  buildMatchingDeliveryConfig,
  buildOrderingDeliveryConfig,
  validateMatchingResponse,
  evaluateMatchingResponse,
  validateOrderingResponse,
  evaluateOrderingResponse,
} = require('./matchingOrdering.engine');
const {
  validateNumericalResponse,
  evaluateNumericalResponse,
  validateCompositeSubResponses,
  evaluateCompositeQuestionResponse,
} = require('./numericalPassage.engine');
const {
  validateImageBasedResponse,
  evaluateImageBasedResponse,
  validateMultiPartResponse,
  evaluateMultiPartResponse,
} = require('./imageMultiPart.engine');

const RESPONSE_FORMAT_VERSION = 'diksha.response.v2';
const EVALUATION_POLICY_VERSION = 'diksha.eval.v2';

const buildMcqAdapter = () => ({
  deliver: (q) => {
    const snap = createMcqQuestionSnapshot(q);
    return sanitizeMcqDeliveryQuestion(snap);
  },
  validate: (q, response) => {
    const snap = createMcqQuestionSnapshot(q);
    const val = validateMcqSelection({ snapshot: snap, selectedOptionIds: response?.selectedOptionIds || [] });
    return { valid: true, isAnswered: val.isAnswered, normalizedResponse: { selectedOptionIds: val.normalizedOptionIds } };
  },
  evaluate: (q, response, { includeAnswerKey = false } = {}) => {
    const snap = createMcqQuestionSnapshot(q);
    const res = evaluateSingleMcqResponse({
      snapshot: snap,
      selectedOptionIds: response?.selectedOptionIds || [],
      includeAnswerKey,
    });
    return {
      ...res,
      evaluationStatus: res.evaluationStatus === 'unanswered' ? 'unanswered' : res.evaluationStatus,
      requiresManualReview: false,
      rawResponse: { selectedOptionIds: res.selectedOptionIds },
    };
  },
});

const TYPE_ADAPTERS = Object.freeze({
  single_choice: buildMcqAdapter(),
  multiple_choice: buildMcqAdapter(),
  true_false: buildMcqAdapter(),
  fill_blank: {
    validate: (q, response) => {
      const val = validateFillBlankResponse({ question: q, response });
      return { valid: true, isAnswered: val.isAnswered, normalizedResponse: { blankResponses: val.blankResponses } };
    },
    evaluate: (q, response, opts) => ({
      ...evaluateFillBlankResponse({ question: q, response, ...opts }),
      requiresManualReview: false,
    }),
  },
  short_answer: {
    validate: (q, response) => {
      const val = validateTextAnswerResponse({ question: q, response });
      return { valid: true, isAnswered: val.isAnswered, normalizedResponse: { textResponse: val.textResponse, wordCount: val.wordCount } };
    },
    evaluate: (q, response, opts) => evaluateTextAnswerResponse({ question: q, response, ...opts }),
  },
  long_answer: {
    validate: (q, response) => {
      const val = validateTextAnswerResponse({ question: q, response });
      return { valid: true, isAnswered: val.isAnswered, normalizedResponse: { textResponse: val.textResponse, wordCount: val.wordCount } };
    },
    evaluate: (q, response, opts) => evaluateTextAnswerResponse({ question: q, response, ...opts }),
  },
  subjective: {
    validate: (q, response) => {
      const val = validateTextAnswerResponse({ question: q, response });
      return { valid: true, isAnswered: val.isAnswered, normalizedResponse: { textResponse: val.textResponse, wordCount: val.wordCount } };
    },
    evaluate: (q, response, opts) => evaluateTextAnswerResponse({ question: q, response, ...opts }),
  },
  descriptive: {
    validate: (q, response) => {
      const val = validateTextAnswerResponse({ question: q, response });
      return { valid: true, isAnswered: val.isAnswered, normalizedResponse: { textResponse: val.textResponse, wordCount: val.wordCount } };
    },
    evaluate: (q, response, opts) => evaluateTextAnswerResponse({ question: q, response, ...opts }),
  },
  matching: {
    deliverExtra: (q, seed) => ({ matching: buildMatchingDeliveryConfig({ question: q, seed }) }),
    validate: (q, response) => {
      const val = validateMatchingResponse({ question: q, response });
      return { valid: true, isAnswered: val.isAnswered, normalizedResponse: { matchingPairs: val.matchingPairs } };
    },
    evaluate: (q, response, opts) => ({
      ...evaluateMatchingResponse({ question: q, response, ...opts }),
      requiresManualReview: false,
    }),
  },
  ordering: {
    deliverExtra: (q, seed) => ({ ordering: buildOrderingDeliveryConfig({ question: q, seed }) }),
    validate: (q, response) => {
      const val = validateOrderingResponse({ question: q, response });
      return { valid: true, isAnswered: val.isAnswered, normalizedResponse: { orderedIds: val.orderedIds } };
    },
    evaluate: (q, response, opts) => ({
      ...evaluateOrderingResponse({ question: q, response, ...opts }),
      requiresManualReview: false,
    }),
  },
  numerical: {
    validate: (q, response) => {
      const val = validateNumericalResponse({ question: q, response });
      return { valid: true, isAnswered: val.isAnswered, normalizedResponse: { numericalValue: val.numericalValue } };
    },
    evaluate: (q, response, opts) => ({
      ...evaluateNumericalResponse({ question: q, response, ...opts }),
      requiresManualReview: false,
    }),
  },
  passage: {
    validate: (q, response) => {
      const val = validateCompositeSubResponses({ question: q, response });
      return { valid: true, isAnswered: val.isAnswered, normalizedResponse: { subResponses: val.subResponses } };
    },
    evaluate: (q, response, opts) => evaluateCompositeQuestionResponse({ question: q, response, ...opts }),
  },
  image_based: {
    validate: (q, response) => {
      const val = validateImageBasedResponse({ question: q, response });
      return { valid: true, isAnswered: val.isAnswered, normalizedResponse: val.response };
    },
    evaluate: (q, response, opts) => {
      const res = evaluateImageBasedResponse({ question: q, response, ...opts });
      return { requiresManualReview: false, ...res };
    },
  },
  multi_part: {
    validate: (q, response) => {
      const val = validateMultiPartResponse({ question: q, response });
      return { valid: true, isAnswered: val.isAnswered, normalizedResponse: { subResponses: val.subResponses } };
    },
    evaluate: (q, response, opts) => evaluateMultiPartResponse({ question: q, response, ...opts }),
  },
});

const sanitizeQuestionForDelivery = ({ question, seed = 'diksha-delivery' }) => {
  const qType = question?.questionType;
  const adapter = TYPE_ADAPTERS[qType];
  if (!adapter) {
    throw AppError.badRequest(`Unsupported question type "${qType}".`, { code: 'UNSUPPORTED_QUESTION_TYPE' });
  }

  if (adapter.deliver) {
    return adapter.deliver(question, seed);
  }

  const baseTypeConfig = question.typeConfig ? { ...(question.typeConfig.toObject?.() || question.typeConfig) } : {};
  if (adapter.deliverExtra) {
    Object.assign(baseTypeConfig, adapter.deliverExtra(question, seed));
  }

  return {
    questionId: String(question._id || question.questionId || ''),
    version: Number(question.version || 1),
    questionType: qType,
    evaluationMethod: question.evaluationMethod || 'auto',
    questionText: question.questionText,
    options: (question.options || []).map((o, idx) => ({
      optionId: o.optionId,
      text: o.text,
      attachmentFileId: o.attachmentFileId || null,
      displayLabel: String.fromCharCode(65 + idx),
    })),
    typeConfig: baseTypeConfig,
    marks: Number(question.marks ?? 1),
    negativeMarks: Number(question.negativeMarks ?? 0),
    partialMarkingAllowed: Boolean(question.partialMarkingAllowed),
    attachmentFileIds: (question.attachmentFileIds || []).map(String),
    attachments: question.attachments || [],
    difficulty: question.difficulty || 'medium',
    subject: question.subject || null,
    topic: question.topic || '',
  };
};

const getAdapterForType = (questionType) => {
  const adapter = TYPE_ADAPTERS[questionType];
  if (!adapter) {
    throw AppError.badRequest(`Unsupported question type "${questionType}".`, { code: 'UNSUPPORTED_QUESTION_TYPE' });
  }
  return adapter;
};

module.exports = {
  ALL_QUESTION_TYPES: QUESTION_TYPES,
  RESPONSE_FORMAT_VERSION,
  EVALUATION_POLICY_VERSION,
  roundMarks,
  TYPE_ADAPTERS,
  getAdapterForType,
  sanitizeQuestionForDelivery,
};
