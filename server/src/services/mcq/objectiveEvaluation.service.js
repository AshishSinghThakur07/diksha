// server/src/services/mcq/objectiveEvaluation.service.js
// Authoritative server-side scoring engine for Single-Choice, Multiple-Choice & True/False MCQs (Module 27).
// Never trusts client-computed scores or option flags; computes purely against immutable MCQ snapshots.

const {
  PARTIAL_MARKING_MODES,
  PARTIAL_WRONG_PENALTY_MODES,
  UNANSWERED_POLICIES,
  mcqEvaluationPolicySchema,
  roundMarks,
} = require('./mcqContracts');
const { validateMcqSelection } = require('./mcqValidation.service');

const resolveEffectivePolicy = (snapshot, policyOverride = null) => {
  const merged = mcqEvaluationPolicySchema.parse({
    ...(snapshot.evaluationPolicy || {}),
    ...(policyOverride || {}),
  });
  if (!snapshot.partialMarkingAllowed) {
    return {
      ...merged,
      partialMarkingMode: PARTIAL_MARKING_MODES.NONE,
    };
  }
  return merged;
};

const evaluateSingleMcqResponse = ({
  snapshot,
  selectedOptionIds = [],
  optionAliasMap = null,
  policyOverride = null,
  includeAnswerKey = false,
}) => {
  const validated = validateMcqSelection({ snapshot, selectedOptionIds, optionAliasMap });
  const chosen = validated.normalizedOptionIds;
  const policy = resolveEffectivePolicy(snapshot, policyOverride);
  const decimals = policy.roundDecimals ?? 2;

  const correctIds = [...new Set((snapshot.answerKey?.correctOptionIds || []).map(String))];
  const correctSet = new Set(correctIds);

  let evaluationStatus = 'incorrect';
  let awardedMarks = 0;

  if (chosen.length === 0) {
    evaluationStatus = 'unanswered';
    awardedMarks =
      policy.unansweredPolicy === UNANSWERED_POLICIES.DEDUCT_NEGATIVE
        ? roundMarks(-Number(snapshot.negativeMarks || 0), decimals)
        : 0;
  } else if (snapshot.questionType === 'single_choice' || snapshot.questionType === 'true_false') {
    const isExact = chosen.length === 1 && correctSet.has(chosen[0]);
    if (isExact) {
      evaluationStatus = 'correct';
      awardedMarks = roundMarks(snapshot.marks, decimals);
    } else {
      evaluationStatus = 'incorrect';
      awardedMarks = roundMarks(-Number(snapshot.negativeMarks || 0), decimals);
    }
  } else {
    // Multiple-Choice set-based evaluation
    let correctPickedCount = 0;
    let wrongPickedCount = 0;
    for (const id of chosen) {
      if (correctSet.has(id)) correctPickedCount += 1;
      else wrongPickedCount += 1;
    }

    const totalCorrectCount = Math.max(1, correctSet.size);
    const isExactSet = wrongPickedCount === 0 && correctPickedCount === totalCorrectCount;

    if (isExactSet) {
      evaluationStatus = 'correct';
      awardedMarks = roundMarks(snapshot.marks, decimals);
    } else if (policy.partialMarkingMode === PARTIAL_MARKING_MODES.PROPORTIONAL) {
      if (wrongPickedCount === 0 && correctPickedCount > 0) {
        evaluationStatus = 'partial';
        awardedMarks = roundMarks((correctPickedCount / totalCorrectCount) * snapshot.marks, decimals);
      } else {
        evaluationStatus = 'incorrect';
        awardedMarks =
          policy.partialWrongPenaltyMode === PARTIAL_WRONG_PENALTY_MODES.ZERO
            ? 0
            : roundMarks(-Number(snapshot.negativeMarks || 0), decimals);
      }
    } else if (policy.partialMarkingMode === PARTIAL_MARKING_MODES.NET) {
      const perCorrect = snapshot.marks / totalCorrectCount;
      const perWrong = Number(snapshot.negativeMarks || 0);
      const rawScore = correctPickedCount * perCorrect - wrongPickedCount * perWrong;
      const floor = -Number(snapshot.negativeMarks || 0);
      const clamped = Math.max(floor, Math.min(snapshot.marks, rawScore));
      awardedMarks = roundMarks(clamped, decimals);
      evaluationStatus = awardedMarks > 0 ? 'partial' : 'incorrect';
    } else {
      evaluationStatus = 'incorrect';
      awardedMarks = roundMarks(-Number(snapshot.negativeMarks || 0), decimals);
    }
  }

  return {
    questionId: snapshot.questionId,
    version: snapshot.version,
    questionType: snapshot.questionType,
    selectedOptionIds: chosen,
    evaluationStatus,
    isCorrect: evaluationStatus === 'correct',
    awardedMarks,
    maxMarks: roundMarks(snapshot.marks, decimals),
    negativeMarks: roundMarks(snapshot.negativeMarks || 0, decimals),
    ...(includeAnswerKey
      ? {
          correctOptionIds: correctIds,
          explanation: snapshot.explanation || '',
        }
      : {}),
  };
};

const evaluateMcqBatch = ({
  snapshots = [],
  responsesByQuestionId = {},
  optionAliasByQuestionId = {},
  policyOverride = null,
  includeAnswerKey = false,
}) => {
  const breakdown = [];
  let totalMarksObtained = 0;
  let totalMaxMarks = 0;
  let correctCount = 0;
  let partialCount = 0;
  let incorrectCount = 0;
  let unansweredCount = 0;

  for (const snap of snapshots) {
    const qId = String(snap.questionId);
    const resp = responsesByQuestionId instanceof Map ? responsesByQuestionId.get(qId) : responsesByQuestionId[qId];
    const selectedOptionIds = Array.isArray(resp) ? resp : resp?.selectedOptionIds || [];
    const aliasMap =
      optionAliasByQuestionId instanceof Map ? optionAliasByQuestionId.get(qId) : optionAliasByQuestionId[qId] || null;

    const itemResult = evaluateSingleMcqResponse({
      snapshot: snap,
      selectedOptionIds,
      optionAliasMap: aliasMap,
      policyOverride,
      includeAnswerKey,
    });

    breakdown.push(itemResult);
    totalMarksObtained += itemResult.awardedMarks;
    totalMaxMarks += itemResult.maxMarks;

    if (itemResult.evaluationStatus === 'correct') correctCount += 1;
    else if (itemResult.evaluationStatus === 'partial') partialCount += 1;
    else if (itemResult.evaluationStatus === 'incorrect') incorrectCount += 1;
    else unansweredCount += 1;
  }

  const decimals = policyOverride?.roundDecimals ?? 2;
  const roundedTotal = roundMarks(totalMarksObtained, decimals);
  const roundedMax = roundMarks(totalMaxMarks, decimals);
  const percentage = roundedMax > 0 ? roundMarks((roundedTotal / roundedMax) * 100, decimals) : 0;

  return {
    summary: {
      totalQuestions: snapshots.length,
      correctCount,
      partialCount,
      incorrectCount,
      unansweredCount,
      totalMarksObtained: roundedTotal,
      totalMaxMarks: roundedMax,
      percentage,
    },
    breakdown,
  };
};

module.exports = {
  resolveEffectivePolicy,
  evaluateSingleMcqResponse,
  evaluateMcqBatch,
};
