// server/src/services/evaluation/assessmentEvaluation.service.js
// Core Idempotent Attempt Evaluation, Aggregation, Finalization, Re-evaluation & Read APIs (Module 31).

const Assessment = require('../../models/Assessment');
const AssessmentAttempt = require('../../models/AssessmentAttempt');
const AssessmentEvaluation = require('../../models/AssessmentEvaluation');
const AssessmentQuestion = require('../../models/AssessmentQuestion');
const AssessmentResponse = require('../../models/AssessmentResponse');
const QuestionEvaluation = require('../../models/QuestionEvaluation');
const { EVALUATION_STATUSES } = AssessmentEvaluation;
const { QUESTION_EVALUATION_TYPES, QUESTION_EVAL_STATUSES } = QuestionEvaluation;
const { ATTEMPT_STATUSES } = AssessmentAttempt;
const { PERMISSIONS, roleHasPermission } = require('../../authorization/permissions');
const AppError = require('../../utils/AppError');
const evalAccess = require('./evaluationAccess.service');
const {
  roundMarks,
  resolveAssessmentPolicySnapshot,
  clampAwardedMarks,
} = require('./evaluationPolicy.service');
const { evaluateSingleAttemptQuestion } = require('./evaluationGrading.service');

const GRADABLE_ATTEMPT_STATUSES = new Set([ATTEMPT_STATUSES.SUBMITTED, ATTEMPT_STATUSES.AUTO_SUBMITTED]);

const computeAggregateTotalsFromQuestionEvals = ({ qEvals = [], policySnapshot }) => {
  const decimals = policySnapshot?.roundDecimals ?? 2;
  let objectiveMarks = 0;
  let subjectiveMarks = 0;
  let maximumMarks = 0;
  let maxNegSum = 0;
  let negativeMarksDeducted = 0;
  let evaluatedQuestions = 0;
  let pendingManualCount = 0;
  let correctCount = 0;
  let incorrectCount = 0;
  let partialCount = 0;
  let unansweredCount = 0;
  let invalidResponseCount = 0;

  for (const qe of qEvals) {
    maximumMarks += Number(qe.maximumMarks || 0);
    maxNegSum += Number(qe.maxNegativeDeduction || 0);
    negativeMarksDeducted += Number(qe.negativeMarksApplied || 0);

    if (qe.evaluationType === QUESTION_EVALUATION_TYPES.AUTO) {
      objectiveMarks += Number(qe.awardedMarks || 0);
    } else {
      subjectiveMarks += Number(qe.awardedMarks || 0);
    }

    const isPendingManual =
      qe.requiresManualReview &&
      (qe.status === QUESTION_EVAL_STATUSES.PENDING_MANUAL_REVIEW ||
        qe.status === QUESTION_EVAL_STATUSES.MANUAL_DRAFT);

    if (isPendingManual) {
      pendingManualCount += 1;
    } else if (qe.status !== QUESTION_EVAL_STATUSES.ERROR) {
      evaluatedQuestions += 1;
    }

    if (qe.status === QUESTION_EVAL_STATUSES.CORRECT) correctCount += 1;
    else if (qe.status === QUESTION_EVAL_STATUSES.INCORRECT) incorrectCount += 1;
    else if (qe.status === QUESTION_EVAL_STATUSES.PARTIAL) partialCount += 1;
    else if (qe.status === QUESTION_EVAL_STATUSES.UNANSWERED) unansweredCount += 1;
    else if (qe.status === QUESTION_EVAL_STATUSES.INVALID_RESPONSE) invalidResponseCount += 1;
  }

  objectiveMarks = roundMarks(objectiveMarks, decimals);
  subjectiveMarks = roundMarks(Math.max(0, subjectiveMarks), decimals);
  maximumMarks = roundMarks(maximumMarks, decimals);
  negativeMarksDeducted = roundMarks(negativeMarksDeducted, decimals);

  const totalMarks = clampAwardedMarks({
    awardedMarks: objectiveMarks + subjectiveMarks,
    maximumMarks,
    maxNegativeDeduction: maxNegSum,
    roundDecimals: decimals,
  });

  const percentage = maximumMarks > 0 ? roundMarks((totalMarks / maximumMarks) * 100, decimals) : 0;
  const passingMarks = Number(policySnapshot?.passingMarks ?? 0);
  const passed = pendingManualCount === 0 && totalMarks >= passingMarks;

  return {
    objectiveMarks,
    subjectiveMarks,
    totalMarks,
    maximumMarks,
    negativeMarksDeducted,
    percentage,
    passed,
    totalQuestions: qEvals.length,
    evaluatedQuestions,
    pendingManualCount,
    correctCount,
    incorrectCount,
    partialCount,
    unansweredCount,
    invalidResponseCount,
  };
};

const evaluateSubmittedAttempt = async ({
  instituteId,
  attemptId,
  actorUserId = null,
  actorLabel = 'system',
  policyOverrides = {},
}) => {
  const attempt = await AssessmentAttempt.findOne({ _id: attemptId }).byTenant(instituteId);
  if (!attempt) {
    throw AppError.notFound('Assessment attempt not found.');
  }
  if (!GRADABLE_ATTEMPT_STATUSES.has(attempt.status)) {
    throw AppError.conflict('Only submitted or auto-submitted attempts may be evaluated.', {
      code: 'ATTEMPT_NOT_SUBMITTED',
    });
  }

  const existingEval = await AssessmentEvaluation.findOne({ attemptId: attempt._id }).byTenant(instituteId);
  if (
    existingEval &&
    existingEval.evaluationStatus !== EVALUATION_STATUSES.PENDING &&
    existingEval.evaluationStatus !== EVALUATION_STATUSES.FAILED
  ) {
    const qEvals = await QuestionEvaluation.find({ evaluationId: existingEval._id })
      .byTenant(instituteId)
      .sort({ order: 1 })
      .lean();
    return { evaluation: existingEval, questionEvaluations: qEvals, deduplicated: true };
  }

  const assessment = await Assessment.findOne({ _id: attempt.assessmentId })
    .byTenant(instituteId)
    .select('passingMarks resultReleasePolicy status endsAt branchId createdBy batchIds')
    .lean();

  const policySnapshot = resolveAssessmentPolicySnapshot({ attempt, assessment, overrides: policyOverrides });
  const now = new Date();
  const initialMaxMarks = Math.max(0, Number(attempt.assessmentSnapshot?.totalMarks || 0));

  let evalDoc = existingEval;
  if (!evalDoc) {
    try {
      evalDoc = await AssessmentEvaluation.create({
        instituteId,
        branchId: attempt.branchId || assessment?.branchId || null,
        assessmentId: attempt.assessmentId,
        assessmentVersion: attempt.assessmentVersion,
        attemptId: attempt._id,
        studentId: attempt.studentId,
        attemptNumber: attempt.attemptNumber,
        maximumMarks: initialMaxMarks,
        totalQuestions: attempt.totalQuestions || 1,
        evaluationStatus: EVALUATION_STATUSES.IN_PROGRESS,
        policyVersion: policySnapshot.policyVersion,
        policySnapshot,
        evaluatedBy: actorUserId,
        evaluatedByLabel: actorLabel,
        evaluationHistory: [
          {
            version: 1,
            action: 'created',
            previousStatus: null,
            nextStatus: EVALUATION_STATUSES.IN_PROGRESS,
            maximumMarks: initialMaxMarks,
            actorId: actorUserId,
            actorLabel,
            occurredAt: now,
          },
        ],
        createdBy: actorUserId,
        updatedBy: actorUserId,
      });
    } catch (err) {
      if (err && err.code === 11000) {
        const winner = await AssessmentEvaluation.findOne({ attemptId: attempt._id }).byTenant(instituteId);
        if (winner) {
          const qEvals = await QuestionEvaluation.find({ evaluationId: winner._id })
            .byTenant(instituteId)
            .sort({ order: 1 })
            .lean();
          return { evaluation: winner, questionEvaluations: qEvals, deduplicated: true };
        }
      }
      throw err;
    }
  } else {
    evalDoc.evaluationStatus = EVALUATION_STATUSES.IN_PROGRESS;
    evalDoc.lastError = '';
    await evalDoc.save();
  }

  try {
    const [aqRows, respRows] = await Promise.all([
      AssessmentQuestion.find({
        assessmentId: attempt.assessmentId,
        assessmentVersion: attempt.assessmentVersion,
      })
        .byTenant(instituteId)
        .select('+snapshotAnswerKey +snapshotExplanation')
        .lean(),
      AssessmentResponse.find({ attemptId: attempt._id }).byTenant(instituteId).lean(),
    ]);

    const aqMap = new Map(aqRows.map((r) => [String(r.questionId), r]));
    const respMap = new Map(respRows.map((r) => [String(r.questionId), r]));
    const orderedItems = attempt.assessmentSnapshot?.orderedItems || [];

    const qEvalDocs = [];
    for (const item of orderedItems) {
      const qKey = String(item.questionId);
      const aqRow = aqMap.get(qKey);
      if (!aqRow) {
        throw AppError.conflict(`Frozen question snapshot missing for question ${qKey}.`, {
          code: 'MISSING_QUESTION_SNAPSHOT',
        });
      }
      const graded = evaluateSingleAttemptQuestion({
        aqRow,
        manifestItem: item,
        responseDoc: respMap.get(qKey) || null,
        policySnapshot,
        now,
      });

      const doc = await QuestionEvaluation.findOneAndUpdate(
        { attemptId: attempt._id, questionId: item.questionId },
        {
          $setOnInsert: {
            instituteId,
            evaluationId: evalDoc._id,
            attemptId: attempt._id,
            assessmentId: attempt.assessmentId,
            studentId: attempt.studentId,
            questionId: item.questionId,
            createdBy: actorUserId,
          },
          $set: {
            questionVersion: graded.questionVersion,
            responseId: graded.responseId,
            order: graded.order,
            questionType: graded.questionType,
            evaluationType: graded.evaluationType,
            status: graded.status,
            awardedMarks: graded.awardedMarks,
            maximumMarks: graded.maximumMarks,
            maxNegativeDeduction: graded.maxNegativeDeduction,
            negativeMarksApplied: graded.negativeMarksApplied,
            requiresManualReview: graded.requiresManualReview,
            isCorrect: graded.isCorrect,
            evaluationNote: graded.evaluationNote,
            evaluatorId: actorUserId,
            evaluatedAt: now,
            subBreakdown: graded.subBreakdown,
            revisionHistory: [graded.revisionEntry],
            updatedBy: actorUserId,
          },
        },
        { upsert: true, new: true, runValidators: true }
      ).byTenant(instituteId);

      qEvalDocs.push(doc);
    }

    const totals = computeAggregateTotalsFromQuestionEvals({ qEvals: qEvalDocs, policySnapshot });
    const nextStatus =
      totals.pendingManualCount > 0 ? EVALUATION_STATUSES.PENDING_MANUAL_REVIEW : EVALUATION_STATUSES.EVALUATED;

    Object.assign(evalDoc, totals, {
      evaluationStatus: nextStatus,
      evaluatedAt: now,
      evaluatedBy: actorUserId,
      evaluatedByLabel: actorLabel,
      finalizedAt: totals.pendingManualCount === 0 ? now : null,
      finalizedBy: totals.pendingManualCount === 0 ? actorUserId : null,
      updatedBy: actorUserId,
    });
    evalDoc.evaluationHistory.push({
      version: evalDoc.evaluationHistory.length + 1,
      action: 'auto_graded',
      previousStatus: EVALUATION_STATUSES.IN_PROGRESS,
      nextStatus,
      objectiveMarks: totals.objectiveMarks,
      subjectiveMarks: totals.subjectiveMarks,
      totalMarks: totals.totalMarks,
      maximumMarks: totals.maximumMarks,
      actorId: actorUserId,
      actorLabel,
      occurredAt: now,
    });
    await evalDoc.save();

    return { evaluation: evalDoc, questionEvaluations: qEvalDocs, deduplicated: false };
  } catch (err) {
    evalDoc.evaluationStatus = EVALUATION_STATUSES.FAILED;
    evalDoc.lastError = String(err?.message || 'Evaluation processing failure').slice(0, 500);
    evalDoc.evaluationHistory.push({
      version: evalDoc.evaluationHistory.length + 1,
      action: 'failed',
      previousStatus: EVALUATION_STATUSES.IN_PROGRESS,
      nextStatus: EVALUATION_STATUSES.FAILED,
      reason: evalDoc.lastError,
      actorId: actorUserId,
      actorLabel,
      occurredAt: new Date(),
    });
    await evalDoc.save().catch(() => {});
    throw err;
  }
};

const triggerAttemptEvaluationForStaff = async ({ access, attemptId, policyOverrides = {} }) => {
  if (!roleHasPermission(access.role, PERMISSIONS.EVALUATION_GRADE)) {
    throw AppError.forbidden('You do not have permission to evaluate assessments.');
  }
  const instituteId = evalAccess.requireInstituteScope(access);
  const ctx = await evalAccess.resolveAttemptViewerContext(access);
  const attempt = await AssessmentAttempt.findOne({ _id: attemptId }).byTenant(instituteId);
  if (!attempt) throw AppError.notFound('Assessment attempt not found.');

  const assessment = await Assessment.findOne({ _id: attempt.assessmentId })
    .byTenant(instituteId)
    .select('createdBy batchIds branchId')
    .lean();
  evalAccess.assertStaffCanEvaluateAssessment({ access, ctx, assessment, attempt });

  return evaluateSubmittedAttempt({
    instituteId,
    attemptId,
    actorUserId: access.userId,
    actorLabel: access.role,
    policyOverrides,
  });
};

module.exports = {
  GRADABLE_ATTEMPT_STATUSES,
  computeAggregateTotalsFromQuestionEvals,
  evaluateSubmittedAttempt,
  triggerAttemptEvaluationForStaff,
};
