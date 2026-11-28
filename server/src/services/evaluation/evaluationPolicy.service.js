// server/src/services/evaluation/evaluationPolicy.service.js
// Deterministic snapshot marking-policy resolution, bounds validation, and rounding for Evaluation Engine (Module 31).

const Assessment = require('../../models/Assessment');
const AppError = require('../../utils/AppError');
const {
  MCQ_POLICY_DEFAULTS,
  PARTIAL_MARKING_MODES,
  PARTIAL_WRONG_PENALTY_MODES,
  UNANSWERED_POLICIES,
  roundMarks,
} = require('../mcq/mcqContracts');
const { EVALUATION_POLICY_VERSION } = require('../questions/advancedQuestionContracts');

const { NEGATIVE_MARKING_POLICIES, RESULT_RELEASE_POLICIES } = Assessment;

const resolveAssessmentPolicySnapshot = ({ attempt, assessment = null, overrides = {} }) => {
  const frozen = attempt?.assessmentSnapshot || assessment || {};
  const roundDecimals = Math.min(
    4,
    Math.max(0, Number.isInteger(overrides.roundDecimals) ? overrides.roundDecimals : MCQ_POLICY_DEFAULTS.roundDecimals)
  );

  const negativeMarkingPolicy = Object.values(NEGATIVE_MARKING_POLICIES).includes(frozen.negativeMarkingPolicy)
    ? frozen.negativeMarkingPolicy
    : NEGATIVE_MARKING_POLICIES.USE_QUESTION_DEFAULT;

  const customNegativeRatio = Math.min(1, Math.max(0, Number(frozen.customNegativeRatio ?? 0.25)));

  const partialMarkingMode = Object.values(PARTIAL_MARKING_MODES).includes(overrides.partialMarkingMode)
    ? overrides.partialMarkingMode
    : PARTIAL_MARKING_MODES.PROPORTIONAL;

  const partialWrongPenaltyMode = Object.values(PARTIAL_WRONG_PENALTY_MODES).includes(overrides.partialWrongPenaltyMode)
    ? overrides.partialWrongPenaltyMode
    : PARTIAL_WRONG_PENALTY_MODES.NEGATIVE_MARKS;

  const unansweredPolicy = Object.values(UNANSWERED_POLICIES).includes(overrides.unansweredPolicy)
    ? overrides.unansweredPolicy
    : UNANSWERED_POLICIES.ZERO;

  const resultReleasePolicy = Object.values(RESULT_RELEASE_POLICIES).includes(frozen.resultReleasePolicy)
    ? frozen.resultReleasePolicy
    : RESULT_RELEASE_POLICIES.IMMEDIATE;

  return Object.freeze({
    negativeMarkingPolicy,
    customNegativeRatio,
    partialMarkingMode,
    partialWrongPenaltyMode,
    unansweredPolicy,
    roundDecimals,
    passingMarks: Math.max(0, Number(frozen.passingMarks ?? assessment?.passingMarks ?? 0)),
    resultReleasePolicy,
    policyVersion: EVALUATION_POLICY_VERSION,
  });
};

const resolveQuestionMarkingRules = ({ aqRow, manifestItem = null, policySnapshot }) => {
  const decimals = policySnapshot?.roundDecimals ?? 2;
  const maximumMarks = roundMarks(Math.max(0.25, Number(manifestItem?.marks ?? aqRow?.marks ?? 1)), decimals);

  let effectiveNegativeMarks = 0;
  if (policySnapshot?.negativeMarkingPolicy === NEGATIVE_MARKING_POLICIES.DISABLED) {
    effectiveNegativeMarks = 0;
  } else if (policySnapshot?.negativeMarkingPolicy === NEGATIVE_MARKING_POLICIES.CUSTOM_RATIO) {
    effectiveNegativeMarks = roundMarks(maximumMarks * Number(policySnapshot.customNegativeRatio ?? 0.25), decimals);
  } else {
    const rawNeg = Number(manifestItem?.negativeMarks ?? aqRow?.negativeMarks ?? 0);
    effectiveNegativeMarks = roundMarks(Math.max(0, Number.isFinite(rawNeg) ? rawNeg : 0), decimals);
  }
  effectiveNegativeMarks = Math.min(maximumMarks, effectiveNegativeMarks);

  const partialMarkingAllowed = Boolean(aqRow?.partialMarkingAllowed);
  const partialMarkingMode = partialMarkingAllowed
    ? policySnapshot?.partialMarkingMode || PARTIAL_MARKING_MODES.PROPORTIONAL
    : PARTIAL_MARKING_MODES.NONE;

  return {
    maximumMarks,
    effectiveNegativeMarks,
    partialMarkingAllowed,
    evaluationPolicy: {
      partialMarkingMode,
      partialWrongPenaltyMode: policySnapshot?.partialWrongPenaltyMode || PARTIAL_WRONG_PENALTY_MODES.NEGATIVE_MARKS,
      unansweredPolicy: policySnapshot?.unansweredPolicy || UNANSWERED_POLICIES.ZERO,
      roundDecimals: decimals,
    },
  };
};

const clampAwardedMarks = ({ awardedMarks, maximumMarks, maxNegativeDeduction = 0, roundDecimals = 2 }) => {
  const num = Number(awardedMarks);
  if (!Number.isFinite(num)) return 0;
  const minAllowed = -Math.max(0, Number(maxNegativeDeduction || 0));
  const clamped = Math.max(minAllowed, Math.min(Number(maximumMarks), num));
  return roundMarks(clamped, roundDecimals);
};

const validateManualMarksBounds = ({ awardedMarks, maximumMarks, roundDecimals = 2 }) => {
  const num = Number(awardedMarks);
  if (!Number.isFinite(num)) {
    throw AppError.badRequest('Awarded marks must be a valid finite number.', { code: 'INVALID_MARKS_VALUE' });
  }
  const rounded = roundMarks(num, roundDecimals);
  if (rounded < 0) {
    throw AppError.badRequest('Manual awarded marks cannot be negative.', { code: 'INVALID_MARKS_RANGE' });
  }
  if (rounded > Number(maximumMarks) + 1e-6) {
    throw AppError.badRequest(`Awarded marks (${rounded}) cannot exceed question maximum (${maximumMarks}).`, {
      code: 'MARKS_EXCEED_MAXIMUM',
    });
  }
  return rounded;
};

const buildSyntheticQuestionForGrading = ({ aqRow, markingRules }) => {
  const snap = aqRow?.questionSnapshot || {};
  const cleanOptions = (snap.options || []).map((o, idx) => ({
    optionId: o.optionId,
    text: o.text,
    attachmentFileId: o.attachmentFileId || null,
    order: o.order ?? idx + 1,
  }));

  return {
    _id: aqRow.questionId,
    version: aqRow.questionVersion,
    questionType: aqRow.questionType,
    evaluationMethod: aqRow.evaluationMethod || 'auto',
    questionText: snap.questionText || '',
    options: cleanOptions,
    typeConfig: snap.typeConfig || {},
    answerKey: aqRow.snapshotAnswerKey || {},
    explanation: aqRow.snapshotExplanation || '',
    marks: markingRules.maximumMarks,
    negativeMarks: markingRules.effectiveNegativeMarks,
    partialMarkingAllowed: markingRules.partialMarkingAllowed,
    evaluationPolicy: markingRules.evaluationPolicy,
    attachmentFileIds: snap.attachmentFileIds || [],
    attachments: snap.attachments || [],
    difficulty: snap.difficulty || 'medium',
    topic: snap.topic || '',
  };
};

module.exports = {
  roundMarks,
  resolveAssessmentPolicySnapshot,
  resolveQuestionMarkingRules,
  clampAwardedMarks,
  validateManualMarksBounds,
  buildSyntheticQuestionForGrading,
};
