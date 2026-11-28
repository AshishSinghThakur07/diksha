// server/src/services/evaluation/evaluationGrading.service.js
// Polymorphic Objective & Hybrid Question Grading Adapter reusing Modules 27 & 28 Engines cleanly (Module 31).

const QuestionEvaluation = require('../../models/QuestionEvaluation');
const { QUESTION_EVALUATION_TYPES, QUESTION_EVAL_STATUSES } = QuestionEvaluation;
const { MCQ_TYPE_SET, UNANSWERED_POLICIES, createMcqQuestionSnapshot } = require('../mcq/mcqContracts');
const { evaluateSingleMcqResponse } = require('../mcq/objectiveEvaluation.service');
const { TYPE_ADAPTERS } = require('../questions/advancedQuestionContracts');
const {
  roundMarks,
  resolveQuestionMarkingRules,
  clampAwardedMarks,
  buildSyntheticQuestionForGrading,
} = require('./evaluationPolicy.service');

const TEXT_MANUAL_TYPES = new Set(['short_answer', 'long_answer', 'subjective', 'descriptive']);

const evaluateSingleAttemptQuestion = ({ aqRow, manifestItem = null, responseDoc = null, policySnapshot, now = new Date() }) => {
  const markingRules = resolveQuestionMarkingRules({ aqRow, manifestItem, policySnapshot });
  const decimals = policySnapshot?.roundDecimals ?? 2;
  const maxMarks = markingRules.maximumMarks;
  const maxNeg = markingRules.effectiveNegativeMarks;

  const rawObj = responseDoc?.responsePayload?.toObject
    ? responseDoc.responsePayload.toObject()
    : responseDoc?.responsePayload || {};
  const hasAttachments = Array.isArray(rawObj.attachmentFileIds) && rawObj.attachmentFileIds.length > 0;
  const isTextManualType = TEXT_MANUAL_TYPES.has(aqRow.questionType);

  // Attachment-backed subjective submissions always queue for faculty evaluation even with brief/empty text
  if (isTextManualType && hasAttachments && aqRow.evaluationMethod !== 'auto') {
    return {
      questionId: aqRow.questionId,
      questionVersion: aqRow.questionVersion,
      responseId: responseDoc?._id || null,
      order: manifestItem?.order || aqRow.order || 1,
      questionType: aqRow.questionType,
      evaluationType: QUESTION_EVALUATION_TYPES.MANUAL,
      status: QUESTION_EVAL_STATUSES.PENDING_MANUAL_REVIEW,
      awardedMarks: 0,
      maximumMarks: maxMarks,
      maxNegativeDeduction: 0,
      negativeMarksApplied: 0,
      requiresManualReview: true,
      isCorrect: false,
      evaluationNote: 'Submission includes file attachment(s) queued for manual review.',
      subBreakdown: [],
      revisionEntry: {
        version: 1,
        action: 'auto_graded',
        awardedMarks: 0,
        previousAwardedMarks: 0,
        status: QUESTION_EVAL_STATUSES.PENDING_MANUAL_REVIEW,
        evaluatedAt: now,
      },
    };
  }

  const syntheticQ = buildSyntheticQuestionForGrading({ aqRow, markingRules });

  let evalRes;
  try {
    if (MCQ_TYPE_SET.has(aqRow.questionType)) {
      const mcqSnap = createMcqQuestionSnapshot(syntheticQ, { policyOverrides: markingRules.evaluationPolicy });
      evalRes = evaluateSingleMcqResponse({
        snapshot: mcqSnap,
        selectedOptionIds: rawObj.selectedOptionIds || [],
        policyOverride: markingRules.evaluationPolicy,
        includeAnswerKey: false,
      });
      evalRes.requiresManualReview = false;
    } else {
      const adapter = TYPE_ADAPTERS[aqRow.questionType];
      if (!adapter) {
        return {
          questionId: aqRow.questionId,
          questionVersion: aqRow.questionVersion,
          responseId: responseDoc?._id || null,
          order: manifestItem?.order || aqRow.order || 1,
          questionType: aqRow.questionType,
          evaluationType: QUESTION_EVALUATION_TYPES.AUTO,
          status: QUESTION_EVAL_STATUSES.ERROR,
          awardedMarks: 0,
          maximumMarks: maxMarks,
          maxNegativeDeduction: maxNeg,
          negativeMarksApplied: 0,
          requiresManualReview: false,
          isCorrect: false,
          evaluationNote: `No evaluation adapter registered for type "${aqRow.questionType}".`,
          subBreakdown: [],
          revisionEntry: {
            version: 1,
            action: 'error',
            awardedMarks: 0,
            previousAwardedMarks: 0,
            status: QUESTION_EVAL_STATUSES.ERROR,
            evaluatedAt: now,
          },
        };
      }
      evalRes = adapter.evaluate(syntheticQ, rawObj, { includeAnswerKey: false });
    }
  } catch (err) {
    return {
      questionId: aqRow.questionId,
      questionVersion: aqRow.questionVersion,
      responseId: responseDoc?._id || null,
      order: manifestItem?.order || aqRow.order || 1,
      questionType: aqRow.questionType,
      evaluationType: QUESTION_EVALUATION_TYPES.AUTO,
      status: QUESTION_EVAL_STATUSES.INVALID_RESPONSE,
      awardedMarks: 0,
      maximumMarks: maxMarks,
      maxNegativeDeduction: maxNeg,
      negativeMarksApplied: 0,
      requiresManualReview: false,
      isCorrect: false,
      evaluationNote: String(err?.message || 'Malformed or invalid stored response payload.').slice(0, 500),
      subBreakdown: [],
      revisionEntry: {
        version: 1,
        action: 'auto_graded',
        awardedMarks: 0,
        previousAwardedMarks: 0,
        status: QUESTION_EVAL_STATUSES.INVALID_RESPONSE,
        reason: String(err?.code || 'INVALID_RESPONSE'),
        evaluatedAt: now,
      },
    };
  }

  // Handle unanswered deduction policy uniformly across objective question types
  if (evalRes.evaluationStatus === 'unanswered') {
    const deductUnanswered =
      policySnapshot?.unansweredPolicy === UNANSWERED_POLICIES.DEDUCT_NEGATIVE &&
      !isTextManualType &&
      aqRow.questionType !== 'passage' &&
      aqRow.questionType !== 'multi_part';

    const awardedMarks = deductUnanswered ? roundMarks(-maxNeg, decimals) : 0;
    const negativeMarksApplied = awardedMarks < 0 ? roundMarks(Math.abs(awardedMarks), decimals) : 0;

    return {
      questionId: aqRow.questionId,
      questionVersion: aqRow.questionVersion,
      responseId: responseDoc?._id || null,
      order: manifestItem?.order || aqRow.order || 1,
      questionType: aqRow.questionType,
      evaluationType: isTextManualType ? QUESTION_EVALUATION_TYPES.MANUAL : QUESTION_EVALUATION_TYPES.AUTO,
      status: QUESTION_EVAL_STATUSES.UNANSWERED,
      awardedMarks,
      maximumMarks: maxMarks,
      maxNegativeDeduction: maxNeg,
      negativeMarksApplied,
      requiresManualReview: false,
      isCorrect: false,
      evaluationNote: deductUnanswered && negativeMarksApplied > 0 ? 'Unanswered penalty applied by policy.' : '',
      subBreakdown: [],
      revisionEntry: {
        version: 1,
        action: 'auto_graded',
        awardedMarks,
        previousAwardedMarks: 0,
        status: QUESTION_EVAL_STATUSES.UNANSWERED,
        evaluatedAt: now,
      },
    };
  }

  // Handle manual or hybrid review items (descriptive / long / subjective / composite with manual sub-questions)
  if (evalRes.requiresManualReview) {
    const hasSubBreakdown = Array.isArray(evalRes.subBreakdown) && evalRes.subBreakdown.length > 0;
    const partialAutoMarks = hasSubBreakdown
      ? clampAwardedMarks({
          awardedMarks: evalRes.awardedMarks || 0,
          maximumMarks: maxMarks,
          maxNegativeDeduction: maxNeg,
          roundDecimals: decimals,
        })
      : 0;

    return {
      questionId: aqRow.questionId,
      questionVersion: aqRow.questionVersion,
      responseId: responseDoc?._id || null,
      order: manifestItem?.order || aqRow.order || 1,
      questionType: aqRow.questionType,
      evaluationType: hasSubBreakdown ? QUESTION_EVALUATION_TYPES.HYBRID : QUESTION_EVALUATION_TYPES.MANUAL,
      status: QUESTION_EVAL_STATUSES.PENDING_MANUAL_REVIEW,
      awardedMarks: partialAutoMarks,
      maximumMarks: maxMarks,
      maxNegativeDeduction: hasSubBreakdown ? maxNeg : 0,
      negativeMarksApplied: 0,
      requiresManualReview: true,
      isCorrect: false,
      evaluationNote: hasSubBreakdown ? 'Composite question contains objective & manual sub-questions.' : 'Queued for faculty grading.',
      subBreakdown: evalRes.subBreakdown || [],
      revisionEntry: {
        version: 1,
        action: 'auto_graded',
        awardedMarks: partialAutoMarks,
        previousAwardedMarks: 0,
        status: QUESTION_EVAL_STATUSES.PENDING_MANUAL_REVIEW,
        evaluatedAt: now,
      },
    };
  }

  // Objective deterministic result
  const awardedMarks = clampAwardedMarks({
    awardedMarks: evalRes.awardedMarks,
    maximumMarks: maxMarks,
    maxNegativeDeduction: maxNeg,
    roundDecimals: decimals,
  });
  const negativeMarksApplied = awardedMarks < 0 ? roundMarks(Math.abs(awardedMarks), decimals) : 0;

  let status = QUESTION_EVAL_STATUSES.INCORRECT;
  if (evalRes.evaluationStatus === 'correct' || evalRes.isCorrect) status = QUESTION_EVAL_STATUSES.CORRECT;
  else if (evalRes.evaluationStatus === 'partial' || (awardedMarks > 0 && awardedMarks < maxMarks)) status = QUESTION_EVAL_STATUSES.PARTIAL;

  return {
    questionId: aqRow.questionId,
    questionVersion: aqRow.questionVersion,
    responseId: responseDoc?._id || null,
    order: manifestItem?.order || aqRow.order || 1,
    questionType: aqRow.questionType,
    evaluationType: QUESTION_EVALUATION_TYPES.AUTO,
    status,
    awardedMarks,
    maximumMarks: maxMarks,
    maxNegativeDeduction: maxNeg,
    negativeMarksApplied,
    requiresManualReview: false,
    isCorrect: status === QUESTION_EVAL_STATUSES.CORRECT,
    evaluationNote: '',
    subBreakdown: evalRes.subBreakdown || [],
    revisionEntry: {
      version: 1,
      action: 'auto_graded',
      awardedMarks,
      previousAwardedMarks: 0,
      status,
      evaluatedAt: now,
    },
  };
};

module.exports = {
  TEXT_MANUAL_TYPES,
  evaluateSingleAttemptQuestion,
};
