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
  validateManualMarksBounds,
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

const finalizeAttemptEvaluation = async ({ access, attemptId, reason = '' }) => {
  if (!roleHasPermission(access.role, PERMISSIONS.EVALUATION_FINALIZE)) {
    throw AppError.forbidden('You do not have permission to finalize evaluations.');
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

  let evalDoc = await AssessmentEvaluation.findOne({ attemptId: attempt._id }).byTenant(instituteId);
  if (!evalDoc || evalDoc.evaluationStatus === EVALUATION_STATUSES.PENDING || evalDoc.evaluationStatus === EVALUATION_STATUSES.FAILED) {
    const initialized = await evaluateSubmittedAttempt({
      instituteId,
      attemptId: attempt._id,
      actorUserId: access.userId,
      actorLabel: access.role,
    });
    evalDoc = initialized.evaluation;
  }

  const allQEvals = await QuestionEvaluation.find({ evaluationId: evalDoc._id }).byTenant(instituteId).sort({ order: 1 }).lean();
  const totals = computeAggregateTotalsFromQuestionEvals({
    qEvals: allQEvals,
    policySnapshot: evalDoc.policySnapshot,
  });

  if (totals.pendingManualCount > 0) {
    throw AppError.conflict(
      `Cannot finalize evaluation while ${totals.pendingManualCount} manual question(s) remain ungraded or in draft.`,
      {
        code: 'PENDING_MANUAL_QUESTIONS',
        details: { pendingManualCount: totals.pendingManualCount },
      }
    );
  }

  const alreadyDone =
    (evalDoc.evaluationStatus === EVALUATION_STATUSES.EVALUATED ||
      evalDoc.evaluationStatus === EVALUATION_STATUSES.RE_EVALUATED) &&
    evalDoc.totalMarks === totals.totalMarks &&
    evalDoc.pendingManualCount === 0;

  if (alreadyDone) {
    return { evaluation: evalDoc, questionEvaluations: allQEvals, deduplicated: true };
  }

  const now = new Date();
  const prevStatus = evalDoc.evaluationStatus;
  const nextStatus =
    prevStatus === EVALUATION_STATUSES.RE_EVALUATED ? EVALUATION_STATUSES.RE_EVALUATED : EVALUATION_STATUSES.EVALUATED;

  Object.assign(evalDoc, totals, {
    evaluationStatus: nextStatus,
    finalizedBy: access.userId,
    finalizedAt: now,
    evaluatedBy: evalDoc.evaluatedBy || access.userId,
    evaluatedAt: evalDoc.evaluatedAt || now,
    updatedBy: access.userId,
  });
  evalDoc.evaluationHistory.push({
    version: evalDoc.evaluationHistory.length + 1,
    action: 'manual_finalized',
    previousStatus: prevStatus,
    nextStatus,
    objectiveMarks: totals.objectiveMarks,
    subjectiveMarks: totals.subjectiveMarks,
    totalMarks: totals.totalMarks,
    maximumMarks: totals.maximumMarks,
    reason: typeof reason === 'string' ? reason.trim().slice(0, 500) : '',
    actorId: access.userId,
    actorLabel: access.role,
    occurredAt: now,
  });
  await evalDoc.save();

  return { evaluation: evalDoc, questionEvaluations: allQEvals, deduplicated: false };
};

const reEvaluateAttempt = async ({ access, attemptId, payload = {} }) => {
  if (!roleHasPermission(access.role, PERMISSIONS.EVALUATION_RE_EVALUATE)) {
    throw AppError.forbidden('You do not have permission to re-evaluate assessments.');
  }
  const cleanReason = typeof payload.reason === 'string' ? payload.reason.trim() : '';
  if (cleanReason.length < 3) {
    throw AppError.badRequest('Re-evaluation requires a clear reason of at least 3 characters.', {
      code: 'REASON_REQUIRED',
    });
  }

  const instituteId = evalAccess.requireInstituteScope(access);
  const ctx = await evalAccess.resolveAttemptViewerContext(access);
  const attempt = await AssessmentAttempt.findOne({ _id: attemptId }).byTenant(instituteId);
  if (!attempt) throw AppError.notFound('Assessment attempt not found.');
  if (!GRADABLE_ATTEMPT_STATUSES.has(attempt.status)) {
    throw AppError.conflict('Only submitted attempts may be re-evaluated.', { code: 'ATTEMPT_NOT_SUBMITTED' });
  }

  const assessment = await Assessment.findOne({ _id: attempt.assessmentId })
    .byTenant(instituteId)
    .select('createdBy batchIds branchId')
    .lean();
  evalAccess.assertStaffCanEvaluateAssessment({ access, ctx, assessment, attempt });

  let evalDoc = await AssessmentEvaluation.findOne({ attemptId: attempt._id }).byTenant(instituteId);
  if (!evalDoc) {
    const initialized = await evaluateSubmittedAttempt({
      instituteId,
      attemptId: attempt._id,
      actorUserId: access.userId,
      actorLabel: access.role,
    });
    evalDoc = initialized.evaluation;
  }

  // Always preserve frozen evaluation policySnapshot anchored on original evaluation/attempt!
  const policySnapshot = evalDoc.policySnapshot || resolveAssessmentPolicySnapshot({ attempt, assessment });
  const decimals = policySnapshot?.roundDecimals ?? 2;
  const qEvalDocs = await QuestionEvaluation.find({ evaluationId: evalDoc._id }).byTenant(instituteId).sort({ order: 1 });
  const qEvalMap = new Map(qEvalDocs.map((q) => [String(q.questionId), q]));

  const explicitUpdates = Array.isArray(payload.questionUpdates) ? payload.questionUpdates : [];
  const validatedUpdates = [];
  for (const upd of explicitUpdates) {
    const qDoc = qEvalMap.get(String(upd.questionId));
    if (!qDoc) {
      throw AppError.notFound(`Question ${upd.questionId} was not found in this attempt evaluation.`);
    }
    const cleanMarks = validateManualMarksBounds({
      awardedMarks: upd.awardedMarks,
      maximumMarks: qDoc.maximumMarks,
      roundDecimals: decimals,
    });
    validatedUpdates.push({ qDoc, cleanMarks, feedback: upd.feedback });
  }

  const now = new Date();
  if (validatedUpdates.length > 0) {
    for (const item of validatedUpdates) {
      const prevMarks = Number(item.qDoc.awardedMarks || 0);
      item.qDoc.awardedMarks = item.cleanMarks;
      item.qDoc.status = QUESTION_EVAL_STATUSES.RE_EVALUATED;
      item.qDoc.negativeMarksApplied = item.cleanMarks < 0 ? roundMarks(Math.abs(item.cleanMarks), decimals) : 0;
      item.qDoc.isCorrect = item.cleanMarks >= item.qDoc.maximumMarks;
      if (typeof item.feedback === 'string') {
        item.qDoc.feedback = item.feedback.trim().slice(0, 2000);
      }
      item.qDoc.evaluatorId = access.userId;
      item.qDoc.evaluatedAt = now;
      item.qDoc.updatedBy = access.userId;
      item.qDoc.revisionHistory.push({
        version: item.qDoc.revisionHistory.length + 1,
        action: 're_evaluated',
        awardedMarks: item.cleanMarks,
        previousAwardedMarks: prevMarks,
        status: QUESTION_EVAL_STATUSES.RE_EVALUATED,
        feedback: item.qDoc.feedback || '',
        reason: cleanReason.slice(0, 500),
        evaluatorId: access.userId,
        evaluatedAt: now,
      });
      await item.qDoc.save();
    }
  } else {
    // Re-score objective AUTO items deterministically against frozen snapshots & policySnapshot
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
    const manifestMap = new Map((attempt.assessmentSnapshot?.orderedItems || []).map((m) => [String(m.questionId), m]));

    for (const qDoc of qEvalDocs) {
      if (qDoc.evaluationType !== QUESTION_EVALUATION_TYPES.AUTO) continue;
      const aqRow = aqMap.get(String(qDoc.questionId));
      if (!aqRow) continue;
      const rescored = evaluateSingleAttemptQuestion({
        aqRow,
        manifestItem: manifestMap.get(String(qDoc.questionId)) || null,
        responseDoc: respMap.get(String(qDoc.questionId)) || null,
        policySnapshot,
        now,
      });
      const prevMarks = Number(qDoc.awardedMarks || 0);
      qDoc.awardedMarks = rescored.awardedMarks;
      qDoc.status = rescored.status;
      qDoc.negativeMarksApplied = rescored.negativeMarksApplied;
      qDoc.isCorrect = rescored.isCorrect;
      qDoc.evaluatorId = access.userId;
      qDoc.evaluatedAt = now;
      qDoc.updatedBy = access.userId;
      qDoc.revisionHistory.push({
        version: qDoc.revisionHistory.length + 1,
        action: 're_evaluated',
        awardedMarks: rescored.awardedMarks,
        previousAwardedMarks: prevMarks,
        status: rescored.status,
        reason: cleanReason.slice(0, 500),
        evaluatorId: access.userId,
        evaluatedAt: now,
      });
      await qDoc.save();
    }
  }

  const freshQEvals = await QuestionEvaluation.find({ evaluationId: evalDoc._id }).byTenant(instituteId).sort({ order: 1 }).lean();
  const totals = computeAggregateTotalsFromQuestionEvals({ qEvals: freshQEvals, policySnapshot });
  const prevStatus = evalDoc.evaluationStatus;
  const nextStatus =
    totals.pendingManualCount > 0 ? EVALUATION_STATUSES.PENDING_MANUAL_REVIEW : EVALUATION_STATUSES.RE_EVALUATED;

  Object.assign(evalDoc, totals, {
    evaluationStatus: nextStatus,
    reEvaluationCount: (evalDoc.reEvaluationCount || 0) + 1,
    evaluatedBy: access.userId,
    evaluatedByLabel: access.role,
    evaluatedAt: now,
    ...(totals.pendingManualCount === 0 ? { finalizedBy: access.userId, finalizedAt: now } : {}),
    updatedBy: access.userId,
  });
  evalDoc.evaluationHistory.push({
    version: evalDoc.evaluationHistory.length + 1,
    action: 're_evaluated',
    previousStatus: prevStatus,
    nextStatus,
    objectiveMarks: totals.objectiveMarks,
    subjectiveMarks: totals.subjectiveMarks,
    totalMarks: totals.totalMarks,
    maximumMarks: totals.maximumMarks,
    reason: cleanReason.slice(0, 500),
    actorId: access.userId,
    actorLabel: access.role,
    occurredAt: now,
  });
  await evalDoc.save();

  return { evaluation: evalDoc, questionEvaluations: freshQEvals };
};

const formatQuestionEvaluationDto = ({ qEval, aqRow = null, allowAnswerKey = false }) => ({
  questionId: String(qEval.questionId),
  order: qEval.order,
  questionType: qEval.questionType,
  questionText: aqRow?.questionSnapshot?.questionText || '',
  evaluationType: qEval.evaluationType,
  status: qEval.status,
  awardedMarks: qEval.awardedMarks,
  maximumMarks: qEval.maximumMarks,
  negativeMarksApplied: qEval.negativeMarksApplied || 0,
  requiresManualReview: Boolean(qEval.requiresManualReview),
  isCorrect: Boolean(qEval.isCorrect),
  feedback: qEval.feedback || '',
  evaluatedAt: qEval.evaluatedAt,
  subBreakdown: qEval.subBreakdown || [],
  ...(allowAnswerKey && aqRow
    ? {
        answerKey: aqRow.snapshotAnswerKey || {},
        explanation: aqRow.snapshotExplanation || '',
      }
    : {}),
});

const loadAuthorizedEvaluationContext = async ({ access, attemptId, includeAnswerKey = false }) => {
  const isStaff = evalAccess.STAFF_ROLES.has(access.role);
  if (isStaff && !roleHasPermission(access.role, PERMISSIONS.EVALUATION_READ)) {
    throw AppError.forbidden('You do not have permission to view evaluations.');
  }
  if (!isStaff && !roleHasPermission(access.role, PERMISSIONS.EVALUATION_READ_OWN)) {
    throw AppError.forbidden('You do not have permission to view evaluations.');
  }

  const instituteId = evalAccess.requireInstituteScope(access);
  const ctx = await evalAccess.resolveAttemptViewerContext(access);
  const attempt = await AssessmentAttempt.findOne({ _id: attemptId }).byTenant(instituteId).lean();
  if (!attempt) throw AppError.notFound('Assessment attempt not found.');

  const assessment = await Assessment.findOne({ _id: attempt.assessmentId })
    .byTenant(instituteId)
    .select('createdBy batchIds branchId resultReleasePolicy status endsAt passingMarks')
    .lean();

  const evalDoc = await AssessmentEvaluation.findOne({ attemptId: attempt._id }).byTenant(instituteId).lean();
  evalAccess.assertStudentOrParentCanViewEvaluation({
    access,
    ctx,
    attempt,
    assessment,
    evaluation: evalDoc,
  });

  if (!evalDoc) {
    return { instituteId, attempt, assessment, evaluation: null, isStaff, allowAnswerKey: false };
  }

  const allowAnswerKey = Boolean(isStaff && includeAnswerKey);
  return { instituteId, attempt, assessment, evaluation: evalDoc, isStaff, allowAnswerKey };
};

const getEvaluationForAttempt = async ({ access, attemptId, includeQuestions = true, includeAnswerKey = false }) => {
  const { instituteId, attempt, evaluation, allowAnswerKey } = await loadAuthorizedEvaluationContext({
    access,
    attemptId,
    includeAnswerKey,
  });

  if (!evaluation) {
    return { evaluation: null, questions: [] };
  }

  let questions = [];
  if (includeQuestions) {
    const [qEvals, aqRows] = await Promise.all([
      QuestionEvaluation.find({ evaluationId: evaluation._id }).byTenant(instituteId).sort({ order: 1 }).lean(),
      AssessmentQuestion.find({
        assessmentId: attempt.assessmentId,
        assessmentVersion: attempt.assessmentVersion,
      })
        .byTenant(instituteId)
        .select(allowAnswerKey ? '+snapshotAnswerKey +snapshotExplanation' : 'questionId questionSnapshot.questionText')
        .lean(),
    ]);
    const aqMap = new Map(aqRows.map((a) => [String(a.questionId), a]));
    questions = qEvals.map((qe) =>
      formatQuestionEvaluationDto({
        qEval: qe,
        aqRow: aqMap.get(String(qe.questionId)) || null,
        allowAnswerKey,
      })
    );
  }

  return { evaluation, questions };
};

const getQuestionEvaluationsForAttempt = async ({ access, attemptId, includeAnswerKey = false }) => {
  const data = await getEvaluationForAttempt({ access, attemptId, includeQuestions: true, includeAnswerKey });
  return {
    evaluationId: data.evaluation ? String(data.evaluation._id) : null,
    evaluationStatus: data.evaluation?.evaluationStatus || null,
    questions: data.questions,
  };
};

const listAssessmentEvaluationsForStaff = async ({ access, assessmentId, query = {} }) => {
  if (!roleHasPermission(access.role, PERMISSIONS.EVALUATION_READ) || !evalAccess.STAFF_ROLES.has(access.role)) {
    throw AppError.forbidden('Only authorized faculty and administrators may view assessment evaluations.');
  }

  const instituteId = evalAccess.requireInstituteScope(access);
  const ctx = await evalAccess.resolveAttemptViewerContext(access);
  const assessment = await Assessment.findOne({ _id: assessmentId }).byTenant(instituteId).lean();
  if (!assessment) throw AppError.notFound('Assessment not found.');

  const allowed = evalAccess.filterAuthorizedAssessmentIdsForStaff({
    access,
    ctx,
    assessments: [assessment],
  });
  if (allowed.length === 0) throw AppError.notFound('Assessment not found.');

  const filter = { assessmentId: assessment._id };
  if (query.evaluationStatus) filter.evaluationStatus = query.evaluationStatus;

  const page = Math.max(1, Number(query.page) || 1);
  const limit = Math.min(50, Math.max(1, Number(query.limit) || 20));
  const skip = (page - 1) * limit;

  const [total, items] = await Promise.all([
    AssessmentEvaluation.countDocuments(filter).byTenant(instituteId),
    AssessmentEvaluation.find(filter)
      .byTenant(instituteId)
      .sort({ evaluatedAt: -1, createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
  ]);

  return {
    items,
    pagination: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
  };
};

module.exports = {
  GRADABLE_ATTEMPT_STATUSES,
  computeAggregateTotalsFromQuestionEvals,
  evaluateSubmittedAttempt,
  triggerAttemptEvaluationForStaff,
  finalizeAttemptEvaluation,
  reEvaluateAttempt,
  getEvaluationForAttempt,
  getQuestionEvaluationsForAttempt,
  listAssessmentEvaluationsForStaff,
};
