// server/src/services/questions/fillBlank.engine.js
// Single-blank & multi-blank Fill-in-the-Blanks normalization, validation, and deterministic evaluation (Module 28).

const AppError = require('../../utils/AppError');
const { roundMarks } = require('../mcq/mcqContracts');
const { DANGEROUS_HTML_PATTERN, sanitizePlainText } = require('../../validators/questionBank.validator');

const MAX_BLANK_CHARS = 1000;

const normalizeAnswerText = (value, { trimWhitespace = true, caseSensitive = false } = {}) => {
  let str = String(value ?? '');
  if (trimWhitespace) str = str.replace(/\s+/g, ' ').trim();
  return caseSensitive ? str : str.toLowerCase();
};

const assertSafeBlankValue = (val, label = 'Blank response') => {
  const cleaned = sanitizePlainText(val);
  if (cleaned.length > MAX_BLANK_CHARS) {
    throw AppError.badRequest(`${label} cannot exceed ${MAX_BLANK_CHARS} characters.`, {
      code: 'RESPONSE_TOO_LONG',
    });
  }
  if (DANGEROUS_HTML_PATTERN.test(cleaned)) {
    throw AppError.badRequest(`${label} contains unsafe script or event-handler markup.`, {
      code: 'UNSAFE_INPUT',
    });
  }
  return String(val ?? '');
};

const getBlankDefinitions = (questionDoc) => {
  const configured = Array.isArray(questionDoc?.typeConfig?.blanks) ? questionDoc.typeConfig.blanks : [];
  if (configured.length > 0) {
    return configured.map((b, idx) => ({
      blankId: String(b.blankId || `blank_${idx + 1}`),
      label: b.label || `Blank ${idx + 1}`,
      placeholder: b.placeholder || `Answer ${idx + 1}`,
    }));
  }
  const count = Math.max(1, Number(questionDoc?.typeConfig?.blankCount || 1));
  return Array.from({ length: count }, (_, idx) => ({
    blankId: count === 1 ? 'blank_1' : `blank_${idx + 1}`,
    label: count === 1 ? 'Answer' : `Blank ${idx + 1}`,
    placeholder: count === 1 ? 'Type your answer...' : `Blank ${idx + 1}...`,
  }));
};

const validateFillBlankResponse = ({ question, response = {} }) => {
  const blanks = getBlankDefinitions(question);
  const normalizedMap = {};

  if (response && response.blankResponses && typeof response.blankResponses === 'object' && !Array.isArray(response.blankResponses)) {
    const allowedIds = new Set(blanks.map((b) => b.blankId));
    for (const [key, rawVal] of Object.entries(response.blankResponses)) {
      if (!allowedIds.has(String(key))) {
        throw AppError.badRequest(`Unknown blank identifier "${key}".`, { code: 'INVALID_BLANK_ID' });
      }
      assertSafeBlankValue(rawVal, `Blank ${key}`);
      normalizedMap[String(key)] = String(rawVal ?? '');
    }
  } else if (typeof response?.textResponse === 'string') {
    assertSafeBlankValue(response.textResponse, 'Answer');
    normalizedMap[blanks[0].blankId] = response.textResponse;
  }

  for (const b of blanks) {
    if (normalizedMap[b.blankId] === undefined) normalizedMap[b.blankId] = '';
  }

  const isAnswered = Object.values(normalizedMap).some((v) => String(v || '').trim().length > 0);
  return {
    valid: true,
    blankResponses: normalizedMap,
    isAnswered,
  };
};

const evaluateFillBlankResponse = ({ question, response = {}, includeAnswerKey = false }) => {
  const { blankResponses, isAnswered } = validateFillBlankResponse({ question, response });
  const blanks = getBlankDefinitions(question);
  const marks = Number(question.marks ?? 1);
  const negativeMarks = Number(question.negativeMarks ?? 0);

  if (!isAnswered) {
    return {
      questionType: question.questionType,
      evaluationStatus: 'unanswered',
      isCorrect: false,
      awardedMarks: 0,
      maxMarks: roundMarks(marks, 2),
      rawResponse: { blankResponses },
      ...(includeAnswerKey ? { answerKey: question.answerKey, explanation: question.explanation || '' } : {}),
    };
  }

  const perBlankKeys = Array.isArray(question.answerKey?.blankAnswers) ? question.answerKey.blankAnswers : [];
  if (perBlankKeys.length > 0) {
    const keyById = new Map(perBlankKeys.map((k) => [String(k.blankId), k]));
    let matchedCount = 0;

    const blankBreakdown = blanks.map((b) => {
      const k = keyById.get(b.blankId) || { acceptedAnswers: [] };
      const opts = {
        trimWhitespace: k.trimWhitespace !== undefined ? Boolean(k.trimWhitespace) : true,
        caseSensitive: Boolean(k.caseSensitive),
      };
      const userNorm = normalizeAnswerText(blankResponses[b.blankId] || '', opts);
      const acceptedSet = new Set((k.acceptedAnswers || []).map((a) => normalizeAnswerText(a, opts)));
      const matched = userNorm.length > 0 && acceptedSet.has(userNorm);
      if (matched) matchedCount += 1;
      return { blankId: b.blankId, matched };
    });

    const total = Math.max(1, blanks.length);
    const allCorrect = matchedCount === total;
    let evaluationStatus = 'incorrect';
    let awardedMarks = roundMarks(-negativeMarks, 2);

    if (allCorrect) {
      evaluationStatus = 'correct';
      awardedMarks = roundMarks(marks, 2);
    } else if (question.partialMarkingAllowed && matchedCount > 0) {
      evaluationStatus = 'partial';
      awardedMarks = roundMarks((matchedCount / total) * marks, 2);
    }

    return {
      questionType: question.questionType,
      evaluationStatus,
      isCorrect: allCorrect,
      awardedMarks,
      maxMarks: roundMarks(marks, 2),
      blankBreakdown,
      rawResponse: { blankResponses },
      ...(includeAnswerKey ? { answerKey: question.answerKey, explanation: question.explanation || '' } : {}),
    };
  }

  // Classic single-blank fill_blank using answerKey.acceptedAnswers
  const opts = {
    trimWhitespace: question.answerKey?.trimWhitespace !== undefined ? Boolean(question.answerKey.trimWhitespace) : true,
    caseSensitive: Boolean(question.answerKey?.caseSensitive),
  };
  const userNorm = normalizeAnswerText(blankResponses[blanks[0].blankId] || '', opts);
  const acceptedSet = new Set((question.answerKey?.acceptedAnswers || []).map((a) => normalizeAnswerText(a, opts)));
  const isCorrect = userNorm.length > 0 && acceptedSet.has(userNorm);

  return {
    questionType: question.questionType,
    evaluationStatus: isCorrect ? 'correct' : 'incorrect',
    isCorrect,
    awardedMarks: isCorrect ? roundMarks(marks, 2) : roundMarks(-negativeMarks, 2),
    maxMarks: roundMarks(marks, 2),
    rawResponse: { blankResponses },
    ...(includeAnswerKey ? { answerKey: question.answerKey, explanation: question.explanation || '' } : {}),
  };
};

module.exports = {
  MAX_BLANK_CHARS,
  normalizeAnswerText,
  getBlankDefinitions,
  validateFillBlankResponse,
  evaluateFillBlankResponse,
};
