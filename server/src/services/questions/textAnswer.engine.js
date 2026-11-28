// server/src/services/questions/textAnswer.engine.js
// Validation, word counting, hybrid/manual evaluation & manual grading history preservation for
// short_answer, long_answer, subjective, and descriptive questions (Module 28).

const AppError = require('../../utils/AppError');
const { roundMarks } = require('../mcq/mcqContracts');
const { DANGEROUS_HTML_PATTERN, sanitizePlainText } = require('../../validators/questionBank.validator');
const { normalizeAnswerText } = require('./fillBlank.engine');

const MAX_SHORT_ANSWER_CHARS = 2000;
const MAX_LONG_ANSWER_CHARS = 20000;

const countWords = (text = '') => {
  const cleaned = String(text || '').trim();
  if (!cleaned) return 0;
  return cleaned.split(/\s+/).filter(Boolean).length;
};

const validateTextAnswerResponse = ({ question, response = {} }) => {
  const rawText = typeof response?.textResponse === 'string' ? response.textResponse : '';
  const sanitized = sanitizePlainText(rawText);
  const maxChars = question.questionType === 'short_answer' ? MAX_SHORT_ANSWER_CHARS : MAX_LONG_ANSWER_CHARS;

  if (sanitized.length > maxChars) {
    throw AppError.badRequest(`Response exceeds maximum length of ${maxChars} characters.`, {
      code: 'RESPONSE_TOO_LONG',
    });
  }
  if (DANGEROUS_HTML_PATTERN.test(sanitized)) {
    throw AppError.badRequest('Response contains unsafe script or event-handler markup.', {
      code: 'UNSAFE_INPUT',
    });
  }

  const wordCount = countWords(sanitized);
  const minWords = question?.typeConfig?.minWordCount ?? null;
  const maxWords = question?.typeConfig?.maxWordCount ?? null;
  const wordLimitWarnings = [];

  if (wordCount > 0 && minWords !== null && wordCount < Number(minWords)) {
    wordLimitWarnings.push(`Minimum recommended word count is ${minWords} (submitted ${wordCount}).`);
  }
  if (maxWords !== null && wordCount > Number(maxWords)) {
    throw AppError.badRequest(`Response exceeds maximum allowed word count of ${maxWords} words (submitted ${wordCount}).`, {
      code: 'WORD_COUNT_EXCEEDED',
    });
  }

  return {
    valid: true,
    textResponse: sanitized,
    wordCount,
    isAnswered: sanitized.length > 0,
    wordLimitWarnings,
  };
};

const evaluateTextAnswerResponse = ({ question, response = {}, includeAnswerKey = false }) => {
  const { textResponse, wordCount, isAnswered, wordLimitWarnings } = validateTextAnswerResponse({ question, response });
  const marks = Number(question.marks ?? 1);

  if (!isAnswered) {
    return {
      questionType: question.questionType,
      evaluationStatus: 'unanswered',
      requiresManualReview: false,
      isCorrect: false,
      awardedMarks: 0,
      maxMarks: roundMarks(marks, 2),
      wordCount,
      wordLimitWarnings,
      rawResponse: { textResponse: '', wordCount: 0 },
      ...(includeAnswerKey ? { answerKey: question.answerKey, explanation: question.explanation || '' } : {}),
    };
  }

  // Deterministic exact normalized match ONLY when short_answer has explicit acceptedAnswers
  const accepted = Array.isArray(question.answerKey?.acceptedAnswers)
    ? question.answerKey.acceptedAnswers.filter(Boolean)
    : [];

  if (question.questionType === 'short_answer' && accepted.length > 0) {
    const opts = {
      trimWhitespace: question.answerKey?.trimWhitespace !== undefined ? Boolean(question.answerKey.trimWhitespace) : true,
      caseSensitive: Boolean(question.answerKey?.caseSensitive),
    };
    const userNorm = normalizeAnswerText(textResponse, opts);
    const acceptedSet = new Set(accepted.map((a) => normalizeAnswerText(a, opts)));
    if (acceptedSet.has(userNorm)) {
      return {
        questionType: question.questionType,
        evaluationStatus: 'auto_graded',
        requiresManualReview: false,
        isCorrect: true,
        awardedMarks: roundMarks(marks, 2),
        maxMarks: roundMarks(marks, 2),
        wordCount,
        wordLimitWarnings,
        rawResponse: { textResponse, wordCount },
        ...(includeAnswerKey ? { answerKey: question.answerKey, explanation: question.explanation || '' } : {}),
      };
    }
  }

  // Hybrid unmatched short_answer or manual long/subjective/descriptive always queues for human review cleanly
  return {
    questionType: question.questionType,
    evaluationStatus: 'pending_manual_review',
    requiresManualReview: true,
    isCorrect: null,
    awardedMarks: 0,
    maxMarks: roundMarks(marks, 2),
    wordCount,
    wordLimitWarnings,
    rawResponse: { textResponse, wordCount },
    ...(includeAnswerKey ? { answerKey: question.answerKey, explanation: question.explanation || '' } : {}),
  };
};

/**
 * Record an instructor manual evaluation while preserving original student rawResponse & prior audit entries.
 */
const applyManualGradeRecord = ({
  existingEvaluation = {},
  awardedMarks,
  feedback = '',
  criterionScores = [],
  reviewerId,
}) => {
  const maxMarks = Number(existingEvaluation.maxMarks ?? 0);
  const numericScore = Number(awardedMarks);
  if (!Number.isFinite(numericScore) || numericScore < 0 || numericScore > maxMarks) {
    throw AppError.badRequest(`Manual marks must be between 0 and ${maxMarks}.`, {
      code: 'INVALID_MANUAL_SCORE',
    });
  }
  const cleanFeedback = sanitizePlainText(feedback);
  if (DANGEROUS_HTML_PATTERN.test(cleanFeedback)) {
    throw AppError.badRequest('Feedback contains unsafe script or event-handler markup.', { code: 'UNSAFE_INPUT' });
  }

  const prevHistory = Array.isArray(existingEvaluation.manualReviewHistory)
    ? [...existingEvaluation.manualReviewHistory]
    : [];

  const nextScore = roundMarks(numericScore, 2);
  const reviewEntry = {
    evaluatedBy: String(reviewerId || ''),
    evaluatedAt: new Date().toISOString(),
    previousMarks: existingEvaluation.awardedMarks ?? null,
    awardedMarks: nextScore,
    feedback: cleanFeedback,
    criterionScores: Array.isArray(criterionScores) ? criterionScores : [],
  };

  return {
    ...existingEvaluation,
    rawResponse: existingEvaluation.rawResponse ? { ...existingEvaluation.rawResponse } : {},
    evaluationStatus: 'manually_evaluated',
    requiresManualReview: false,
    awardedMarks: nextScore,
    isCorrect: nextScore >= maxMarks && maxMarks > 0,
    feedback: cleanFeedback,
    manualReviewHistory: [...prevHistory, reviewEntry],
  };
};

module.exports = {
  MAX_SHORT_ANSWER_CHARS,
  MAX_LONG_ANSWER_CHARS,
  countWords,
  validateTextAnswerResponse,
  evaluateTextAnswerResponse,
  applyManualGradeRecord,
};
