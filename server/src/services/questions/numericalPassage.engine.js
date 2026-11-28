// server/src/services/questions/numericalPassage.engine.js
// Tolerance/range Numerical evaluation and shared Composite Sub-Question engine for Passage & Multi-Part questions (Module 28).

const AppError = require('../../utils/AppError');
const { createMcqQuestionSnapshot, roundMarks } = require('../mcq/mcqContracts');
const { evaluateSingleMcqResponse } = require('../mcq/objectiveEvaluation.service');
const { validateMcqSelection } = require('../mcq/mcqValidation.service');
const { evaluateFillBlankResponse, validateFillBlankResponse } = require('./fillBlank.engine');
const { evaluateTextAnswerResponse, validateTextAnswerResponse } = require('./textAnswer.engine');

const parseFiniteNumber = (raw) => {
  if (raw === null || raw === undefined || raw === '') return null;
  if (typeof raw === 'number') {
    if (!Number.isFinite(raw)) {
      throw AppError.badRequest('Numerical answer must be a finite number.', { code: 'INVALID_NUMERICAL_VALUE' });
    }
    return raw;
  }
  const str = String(raw).trim();
  if (!str) return null;
  if (!/^[+-]?(\d+(\.\d*)?|\.\d+)([eE][+-]?\d+)?$/.test(str)) {
    throw AppError.badRequest(`"${str}" is not a valid numeric value.`, { code: 'INVALID_NUMERICAL_VALUE' });
  }
  const num = Number(str);
  if (!Number.isFinite(num)) {
    throw AppError.badRequest('Numerical answer is out of finite bounds.', { code: 'INVALID_NUMERICAL_VALUE' });
  }
  return num;
};

const validateNumericalResponse = ({ question, response = {} }) => {
  const numCfg = question?.typeConfig?.numerical || question?.numerical || {};
  const val = parseFiniteNumber(response?.numericalValue);

  if (val !== null && numCfg.allowNegative === false && val < 0) {
    throw AppError.badRequest('Negative values are not allowed for this numerical question.', {
      code: 'NEGATIVE_NOT_ALLOWED',
    });
  }

  return {
    valid: true,
    numericalValue: val,
    isAnswered: val !== null,
  };
};

const evaluateNumericalResponse = ({ question, response = {}, includeAnswerKey = false }) => {
  const { numericalValue, isAnswered } = validateNumericalResponse({ question, response });
  const marks = Number(question.marks ?? 1);
  const negativeMarks = Number(question.negativeMarks ?? 0);

  if (!isAnswered) {
    return {
      questionType: 'numerical',
      evaluationStatus: 'unanswered',
      isCorrect: false,
      awardedMarks: 0,
      maxMarks: roundMarks(marks, 2),
      rawResponse: { numericalValue: null },
      ...(includeAnswerKey ? { answerKey: question.answerKey, explanation: question.explanation || '' } : {}),
    };
  }

  const key = question.answerKey?.numericalKey || question.numericalKey || {};
  let matched = false;
  if (key.comparisonMode === 'range') {
    const min = Number(key.minValue);
    const max = Number(key.maxValue);
    matched = Number.isFinite(min) && Number.isFinite(max) && numericalValue >= min - 1e-9 && numericalValue <= max + 1e-9;
  } else {
    const exact = Number(key.exactValue);
    const tol = Math.max(0, Number(key.tolerance ?? 0));
    matched = Number.isFinite(exact) && Math.abs(numericalValue - exact) <= tol + 1e-9;
  }

  return {
    questionType: 'numerical',
    evaluationStatus: matched ? 'correct' : 'incorrect',
    isCorrect: matched,
    awardedMarks: matched ? roundMarks(marks, 2) : roundMarks(-negativeMarks, 2),
    maxMarks: roundMarks(marks, 2),
    rawResponse: { numericalValue },
    ...(includeAnswerKey ? { answerKey: question.answerKey || { numericalKey: key }, explanation: question.explanation || '' } : {}),
  };
};

// ─── SHARED COMPOSITE SUB-QUESTION ENGINE (PASSAGE & MULTI-PART) ──────────────

const buildSubQuestionObject = (sq, subKey = null) => ({
  _id: sq.subId,
  questionId: sq.subId,
  questionType: sq.questionType,
  questionText: sq.questionText,
  options: sq.options || [],
  typeConfig: {
    blanks: sq.blanks || [],
    numerical: sq.numerical || {},
    minWordCount: sq.minWordCount ?? null,
    maxWordCount: sq.maxWordCount ?? null,
  },
  marks: Number(sq.marks ?? 1),
  negativeMarks: Number(sq.negativeMarks ?? 0),
  partialMarkingAllowed: Boolean(sq.partialMarkingAllowed),
  answerKey: subKey || {},
});

const validateCompositeSubResponses = ({ question, response = {} }) => {
  const subs = Array.isArray(question?.typeConfig?.subQuestions) ? question.typeConfig.subQuestions : [];
  const rawSubs = response?.subResponses && typeof response.subResponses === 'object' && !Array.isArray(response.subResponses)
    ? response.subResponses
    : {};

  const allowedSubIds = new Set(subs.map((s) => String(s.subId)));
  for (const k of Object.keys(rawSubs)) {
    if (!allowedSubIds.has(String(k))) {
      throw AppError.badRequest(`Unknown sub-question ID "${k}".`, { code: 'INVALID_SUBQUESTION_ID' });
    }
  }

  const normalizedSubs = {};
  let answeredCount = 0;

  for (const sq of subs) {
    const sid = String(sq.subId);
    const subResp = rawSubs[sid] || {};
    const subDoc = buildSubQuestionObject(sq, { correctOptionIds: sq.options?.map((o) => o.optionId) || [] });

    if (['single_choice', 'multiple_choice', 'true_false'].includes(sq.questionType)) {
      const dummySnap = createMcqQuestionSnapshot({
        ...subDoc,
        answerKey: { correctOptionIds: [sq.options?.[0]?.optionId || 'opt_1'] },
      });
      const val = validateMcqSelection({ snapshot: dummySnap, selectedOptionIds: subResp.selectedOptionIds || [] });
      normalizedSubs[sid] = { selectedOptionIds: val.normalizedOptionIds };
      if (val.isAnswered) answeredCount += 1;
    } else if (sq.questionType === 'fill_blank') {
      const val = validateFillBlankResponse({ question: subDoc, response: subResp });
      normalizedSubs[sid] = { blankResponses: val.blankResponses };
      if (val.isAnswered) answeredCount += 1;
    } else if (sq.questionType === 'numerical') {
      const val = validateNumericalResponse({ question: subDoc, response: subResp });
      normalizedSubs[sid] = { numericalValue: val.numericalValue };
      if (val.isAnswered) answeredCount += 1;
    } else {
      const val = validateTextAnswerResponse({ question: subDoc, response: subResp });
      normalizedSubs[sid] = { textResponse: val.textResponse, wordCount: val.wordCount };
      if (val.isAnswered) answeredCount += 1;
    }
  }

  return {
    valid: true,
    subResponses: normalizedSubs,
    isAnswered: answeredCount > 0,
  };
};

const evaluateCompositeQuestionResponse = ({ question, response = {}, includeAnswerKey = false }) => {
  const { subResponses, isAnswered } = validateCompositeSubResponses({ question, response });
  const subs = Array.isArray(question?.typeConfig?.subQuestions) ? question.typeConfig.subQuestions : [];
  const subKeyMap = new Map((question.answerKey?.subQuestionKeys || []).map((k) => [String(k.subId), k]));
  const totalDeclaredMarks = Number(question.marks ?? 1);

  if (!isAnswered) {
    return {
      questionType: question.questionType,
      evaluationStatus: 'unanswered',
      requiresManualReview: false,
      isCorrect: false,
      awardedMarks: 0,
      maxMarks: roundMarks(totalDeclaredMarks, 2),
      subBreakdown: [],
      rawResponse: { subResponses },
      ...(includeAnswerKey ? { answerKey: question.answerKey, explanation: question.explanation || '' } : {}),
    };
  }

  let autoAwardedSum = 0;
  let subMaxSum = 0;
  let manualCount = 0;
  const subBreakdown = [];

  for (const sq of subs) {
    const sid = String(sq.subId);
    const subKey = subKeyMap.get(sid) || {};
    const subDoc = buildSubQuestionObject(sq, subKey);
    const subResp = subResponses[sid] || {};
    let subEval;

    if (['single_choice', 'multiple_choice', 'true_false'].includes(sq.questionType)) {
      const snap = createMcqQuestionSnapshot(subDoc);
      subEval = evaluateSingleMcqResponse({
        snapshot: snap,
        selectedOptionIds: subResp.selectedOptionIds || [],
        includeAnswerKey,
      });
    } else if (sq.questionType === 'fill_blank') {
      subEval = evaluateFillBlankResponse({ question: subDoc, response: subResp, includeAnswerKey });
    } else if (sq.questionType === 'numerical') {
      subEval = evaluateNumericalResponse({
        question: { ...subDoc, answerKey: { numericalKey: subKey.numericalKey } },
        response: subResp,
        includeAnswerKey,
      });
    } else {
      subEval = evaluateTextAnswerResponse({ question: subDoc, response: subResp, includeAnswerKey });
    }

    subMaxSum += Number(sq.marks ?? 1);
    autoAwardedSum += Number(subEval.awardedMarks || 0);
    if (subEval.requiresManualReview) manualCount += 1;

    subBreakdown.push({
      subId: sid,
      questionType: sq.questionType,
      ...subEval,
    });
  }

  const scaleFactor = subMaxSum > 0 ? totalDeclaredMarks / subMaxSum : 1;
  const scaledAwarded = roundMarks(autoAwardedSum * scaleFactor, 2);

  let evaluationStatus = 'auto_graded';
  if (manualCount > 0) {
    evaluationStatus = manualCount === subs.length ? 'pending_manual_review' : 'partially_evaluated';
  } else if (scaledAwarded >= totalDeclaredMarks && totalDeclaredMarks > 0) {
    evaluationStatus = 'correct';
  } else if (scaledAwarded > 0) {
    evaluationStatus = 'partial';
  } else {
    evaluationStatus = 'incorrect';
  }

  return {
    questionType: question.questionType,
    evaluationStatus,
    requiresManualReview: manualCount > 0,
    pendingManualSubCount: manualCount,
    isCorrect: manualCount === 0 && scaledAwarded >= totalDeclaredMarks,
    awardedMarks: scaledAwarded,
    maxMarks: roundMarks(totalDeclaredMarks, 2),
    subBreakdown,
    rawResponse: { subResponses },
    ...(includeAnswerKey ? { answerKey: question.answerKey, explanation: question.explanation || '' } : {}),
  };
};

module.exports = {
  parseFiniteNumber,
  validateNumericalResponse,
  evaluateNumericalResponse,
  validateCompositeSubResponses,
  evaluateCompositeQuestionResponse,
};
