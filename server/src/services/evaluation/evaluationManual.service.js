// server/src/services/evaluation/evaluationManual.service.js
// Pending Manual Evaluation Queue, Draft Marks Saving, Feedback & Immutable Audit History (Module 31).

const Assessment = require('../../models/Assessment');
const AssessmentAttempt = require('../../models/AssessmentAttempt');
const AssessmentEvaluation = require('../../models/AssessmentEvaluation');
const AssessmentQuestion = require('../../models/AssessmentQuestion');
const AssessmentResponse = require('../../models/AssessmentResponse');
const QuestionEvaluation = require('../../models/QuestionEvaluation');
const Student = require('../../models/Student');
const { EVALUATION_STATUSES } = AssessmentEvaluation;
const { QUESTION_EVAL_STATUSES } = QuestionEvaluation;
const { PERMISSIONS, roleHasPermission } = require('../../authorization/permissions');
const AppError = require('../../utils/AppError');
const evalAccess = require('./evaluationAccess.service');
const { validateManualMarksBounds } = require('./evaluationPolicy.service');
const {
  computeAggregateTotalsFromQuestionEvals,
  evaluateSubmittedAttempt,
} = require('./assessmentEvaluation.service');

const DEFAULT_PENDING_STATUSES = [
  QUESTION_EVAL_STATUSES.PENDING_MANUAL_REVIEW,
  QUESTION_EVAL_STATUSES.MANUAL_DRAFT,
];

const listManualReviewQueue = async ({ access, query = {} }) => {
  if (
    (!roleHasPermission(access.role, PERMISSIONS.EVALUATION_READ) &&
      !roleHasPermission(access.role, PERMISSIONS.EVALUATION_GRADE)) ||
    !evalAccess.STAFF_ROLES.has(access.role)
  ) {
    throw AppError.forbidden('Only authorized faculty and administrators may access manual evaluation queues.');
  }

  const instituteId = evalAccess.requireInstituteScope(access);
  const ctx = await evalAccess.resolveAttemptViewerContext(access);

  const asmFilter = {};
  if (query.assessmentId) asmFilter._id = query.assessmentId;

  const candidateAssessments = await Assessment.find(asmFilter)
    .byTenant(instituteId)
    .select('_id title branchId createdBy batchIds')
    .lean();

  const allowedAsmIds = evalAccess.filterAuthorizedAssessmentIdsForStaff({
    access,
    ctx,
    assessments: candidateAssessments,
  });

  if (allowedAsmIds.length === 0) {
    return { items: [], pagination: { page: 1, limit: 20, total: 0, totalPages: 1 } };
  }

  const statusList = query.status ? [query.status] : DEFAULT_PENDING_STATUSES;
  const qFilter = {
    assessmentId: { $in: allowedAsmIds },
    requiresManualReview: true,
    status: { $in: statusList },
  };
  if (query.questionType) qFilter.questionType = query.questionType;

  const page = Math.max(1, Number(query.page) || 1);
  const limit = Math.min(50, Math.max(1, Number(query.limit) || 20));
  const skip = (page - 1) * limit;

  const [total, queueRows] = await Promise.all([
    QuestionEvaluation.countDocuments(qFilter).byTenant(instituteId),
    QuestionEvaluation.find(qFilter)
      .byTenant(instituteId)
      .sort({ createdAt: 1, order: 1 })
      .skip(skip)
      .limit(limit)
      .lean(),
  ]);

  if (queueRows.length === 0) {
    return { items: [], pagination: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) } };
  }

  const attemptIds = [...new Set(queueRows.map((r) => String(r.attemptId)))];
  const studentIds = [...new Set(queueRows.map((r) => String(r.studentId)))];
  const questionIds = [...new Set(queueRows.map((r) => String(r.questionId)))];

  const [attempts, students, responses, aqRows] = await Promise.all([
    AssessmentAttempt.find({ _id: { $in: attemptIds } })
      .byTenant(instituteId)
      .select('_id assessmentId assessmentVersion attemptNumber submittedAt')
      .lean(),
    Student.find({ _id: { $in: studentIds } })
      .byTenant(instituteId)
      .select('_id firstName lastName admissionNumber')
      .lean(),
    AssessmentResponse.find({ attemptId: { $in: attemptIds }, questionId: { $in: questionIds } })
      .byTenant(instituteId)
      .select('attemptId questionId responsePayload savedAt')
      .lean(),
    AssessmentQuestion.find({ assessmentId: { $in: allowedAsmIds }, questionId: { $in: questionIds } })
      .byTenant(instituteId)
      .select('+snapshotAnswerKey assessmentId assessmentVersion questionId questionSnapshot')
      .lean(),
  ]);

  const asmMap = new Map(candidateAssessments.map((a) => [String(a._id), a]));
  const attemptMap = new Map(attempts.map((a) => [String(a._id), a]));
  const studentMap = new Map(students.map((s) => [String(s._id), s]));
  const respMap = new Map(responses.map((r) => [`${r.attemptId}:${r.questionId}`, r]));
  const aqMap = new Map(aqRows.map((q) => [`${q.assessmentId}:v${q.assessmentVersion}:${q.questionId}`, q]));

  const items = queueRows.map((row) => {
    const att = attemptMap.get(String(row.attemptId));
    const stu = studentMap.get(String(row.studentId));
    const asm = asmMap.get(String(row.assessmentId));
    const resp = respMap.get(`${row.attemptId}:${row.questionId}`);
    const aq = att ? aqMap.get(`${row.assessmentId}:v${att.assessmentVersion}:${row.questionId}`) : null;

    return {
      questionEvaluationId: String(row._id),
      evaluationId: String(row.evaluationId),
      attemptId: String(row.attemptId),
      assessmentId: String(row.assessmentId),
      assessmentTitle: asm?.title || '',
      attemptNumber: att?.attemptNumber || 1,
      submittedAt: att?.submittedAt || null,
      student: stu
        ? { _id: stu._id, name: `${stu.firstName} ${stu.lastName}`.trim(), admissionNumber: stu.admissionNumber }
        : { _id: row.studentId, name: 'Student', admissionNumber: '' },
      questionId: String(row.questionId),
      order: row.order,
      questionType: row.questionType,
      questionText: aq?.questionSnapshot?.questionText || '',
      rubricAnswerKey: aq?.snapshotAnswerKey || {},
      studentResponse: resp?.responsePayload || {},
      status: row.status,
      awardedMarks: row.awardedMarks,
      maximumMarks: row.maximumMarks,
      feedback: row.feedback || '',
      subBreakdown: row.subBreakdown || [],
      revisionCount: Array.isArray(row.revisionHistory) ? row.revisionHistory.length : 0,
    };
  });

  return {
    items,
    pagination: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
  };
};

const gradeManualQuestion = async ({ access, attemptId, questionId, payload = {} }) => {
  if (!roleHasPermission(access.role, PERMISSIONS.EVALUATION_GRADE)) {
    throw AppError.forbidden('You do not have permission to evaluate responses.');
  }

  const instituteId = evalAccess.requireInstituteScope(access);
  const ctx = await evalAccess.resolveAttemptViewerContext(access);
  const attempt = await AssessmentAttempt.findOne({ _id: attemptId }).byTenant(instituteId);
  if (!attempt) throw AppError.notFound('Assessment attempt not found.');

  const assessment = await Assessment.findOne({ _id: attempt.assessmentId })
    .byTenant(instituteId)
    .select('createdBy batchIds branchId resultReleasePolicy status endsAt passingMarks')
    .lean();
  evalAccess.assertStaffCanEvaluateAssessment({ access, ctx, assessment, attempt });

  // Ensure baseline automated evaluation exists before manual grading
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

  const isAlreadyFinalized =
    evalDoc.evaluationStatus === EVALUATION_STATUSES.EVALUATED ||
    evalDoc.evaluationStatus === EVALUATION_STATUSES.RE_EVALUATED;

  if (isAlreadyFinalized) {
    if (!roleHasPermission(access.role, PERMISSIONS.EVALUATION_RE_EVALUATE)) {
      throw AppError.forbidden('Only authorized re-evaluators can modify marks on a finalized evaluation.');
    }
    if (!payload.reason || String(payload.reason).trim().length < 3) {
      throw AppError.badRequest('A reason of at least 3 characters is required when adjusting finalized marks.', {
        code: 'REASON_REQUIRED',
      });
    }
  }

  const qEval = await QuestionEvaluation.findOne({ attemptId: attempt._id, questionId }).byTenant(instituteId);
  if (!qEval) {
    throw AppError.notFound('Question evaluation entry not found for this attempt.');
  }

  const isDraft = Boolean(payload.isDraft) && !isAlreadyFinalized;
  if (!qEval.requiresManualReview && !isAlreadyFinalized) {
    throw AppError.badRequest('Objective auto-graded questions require re-evaluation rather than manual pending grading.', {
      code: 'MANUAL_GRADING_NOT_APPLICABLE',
    });
  }

  const decimals = evalDoc.policySnapshot?.roundDecimals ?? 2;
  const validatedMarks = validateManualMarksBounds({
    awardedMarks: payload.awardedMarks,
    maximumMarks: qEval.maximumMarks,
    roundDecimals: decimals,
  });

  const previousMarks = Number(qEval.awardedMarks || 0);
  const now = new Date();
  const nextStatus = isDraft
    ? QUESTION_EVAL_STATUSES.MANUAL_DRAFT
    : isAlreadyFinalized
    ? QUESTION_EVAL_STATUSES.RE_EVALUATED
    : QUESTION_EVAL_STATUSES.EVALUATED;

  const historyAction = isDraft ? 'manual_draft' : isAlreadyFinalized ? 're_evaluated' : 'manual_final';
  const cleanFeedback = typeof payload.feedback === 'string' ? payload.feedback.trim().slice(0, 2000) : qEval.feedback;

  qEval.awardedMarks = validatedMarks;
  qEval.status = nextStatus;
  qEval.feedback = cleanFeedback;
  qEval.isCorrect = !isDraft && validatedMarks >= qEval.maximumMarks;
  qEval.evaluatorId = access.userId;
  qEval.evaluatedAt = now;
  qEval.updatedBy = access.userId;
  qEval.revisionHistory.push({
    version: qEval.revisionHistory.length + 1,
    action: historyAction,
    awardedMarks: validatedMarks,
    previousAwardedMarks: previousMarks,
    status: nextStatus,
    feedback: cleanFeedback,
    reason: typeof payload.reason === 'string' ? payload.reason.trim().slice(0, 500) : '',
    evaluatorId: access.userId,
    evaluatedAt: now,
  });
  await qEval.save();

  const allQEvals = await QuestionEvaluation.find({ evaluationId: evalDoc._id }).byTenant(instituteId).sort({ order: 1 }).lean();
  const totals = computeAggregateTotalsFromQuestionEvals({
    qEvals: allQEvals,
    policySnapshot: evalDoc.policySnapshot,
  });

  const prevEvalStatus = evalDoc.evaluationStatus;
  const nextEvalStatus = isAlreadyFinalized ? EVALUATION_STATUSES.RE_EVALUATED : prevEvalStatus;

  Object.assign(evalDoc, totals, {
    evaluationStatus: nextEvalStatus,
    evaluatedBy: access.userId,
    evaluatedByLabel: access.role,
    evaluatedAt: now,
    updatedBy: access.userId,
    ...(isAlreadyFinalized ? { reEvaluationCount: (evalDoc.reEvaluationCount || 0) + 1 } : {}),
  });
  evalDoc.evaluationHistory.push({
    version: evalDoc.evaluationHistory.length + 1,
    action: isAlreadyFinalized ? 're_evaluated' : 'manual_draft_saved',
    previousStatus: prevEvalStatus,
    nextStatus: nextEvalStatus,
    objectiveMarks: totals.objectiveMarks,
    subjectiveMarks: totals.subjectiveMarks,
    totalMarks: totals.totalMarks,
    maximumMarks: totals.maximumMarks,
    reason: typeof payload.reason === 'string' ? payload.reason.trim().slice(0, 500) : '',
    actorId: access.userId,
    actorLabel: access.role,
    occurredAt: now,
  });
  await evalDoc.save();

  return {
    questionEvaluation: qEval,
    evaluation: evalDoc,
  };
};

const getQuestionEvaluationHistory = async ({ access, attemptId, questionId }) => {
  if (!roleHasPermission(access.role, PERMISSIONS.EVALUATION_READ) || !evalAccess.STAFF_ROLES.has(access.role)) {
    throw AppError.forbidden('Only authorized faculty and administrators may inspect question evaluation history.');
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

  const qEval = await QuestionEvaluation.findOne({ attemptId: attempt._id, questionId }).byTenant(instituteId).lean();
  if (!qEval) throw AppError.notFound('Question evaluation not found.');

  return {
    questionId: String(qEval.questionId),
    status: qEval.status,
    awardedMarks: qEval.awardedMarks,
    maximumMarks: qEval.maximumMarks,
    feedback: qEval.feedback,
    revisionHistory: qEval.revisionHistory || [],
  };
};

module.exports = {
  listManualReviewQueue,
  gradeManualQuestion,
  getQuestionEvaluationHistory,
};
