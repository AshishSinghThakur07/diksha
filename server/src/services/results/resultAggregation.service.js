// server/src/services/results/resultAggregation.service.js
// Consolidates Module 31 AssessmentEvaluation & Module 32 QuizAttempt outcomes into draft Results
// without duplicating any evaluation engine (Module 33).

const Assessment = require('../../models/Assessment');
const AssessmentAttempt = require('../../models/AssessmentAttempt');
const AssessmentEvaluation = require('../../models/AssessmentEvaluation');
const Batch = require('../../models/Batch');
const Quiz = require('../../models/Quiz');
const QuizAttempt = require('../../models/QuizAttempt');
const Result = require('../../models/Result');
const ResultAuditHistory = require('../../models/ResultAuditHistory');
const Subject = require('../../models/Subject');
const User = require('../../models/User');
const {
  RESULT_SOURCE_TYPES,
  RESULT_STATUSES,
  RESULT_COMPLETION_STATES,
  DEFAULT_GRADE_SCALE,
} = Result;
const { RESULT_AUDIT_ACTIONS } = ResultAuditHistory;
const { EVALUATION_STATUSES } = AssessmentEvaluation;
const { ATTEMPT_STATUSES } = AssessmentAttempt;
const { QUIZ_ATTEMPT_STATUSES } = QuizAttempt;
const { PERMISSIONS, roleHasPermission } = require('../../authorization/permissions');
const AppError = require('../../utils/AppError');
const { roundMarks } = require('../mcq/mcqContracts');
const resultAccess = require('./resultAccess.service');

const COMPLETED_EVAL_STATUSES = new Set([EVALUATION_STATUSES.EVALUATED, EVALUATION_STATUSES.RE_EVALUATED]);

const resolveActorLabel = async (instituteId, access) => {
  const u = await User.findOne({ _id: access.userId, instituteId }).select('fullName email').lean();
  return u?.fullName || u?.email || String(access.userId);
};

const computeBasicMetrics = ({ obtainedMarks, maximumMarks, passPercentage = 40, passingMarks = null }) => {
  const max = Math.max(0, Number(maximumMarks || 0));
  const rawPct = max > 0 ? roundMarks((Number(obtainedMarks || 0) / max) * 100, 2) : 0;
  const pct = Math.max(-100, Math.min(100, rawPct));
  const passed =
    passingMarks !== null && passingMarks !== undefined && Number(passingMarks) > 0
      ? Number(obtainedMarks || 0) >= Number(passingMarks)
      : pct >= Number(passPercentage ?? 40);
  return { percentage: pct, passed };
};

const buildMetricsSnapshot = (doc) => ({
  obtainedMarks: doc.obtainedMarks ?? 0,
  maximumMarks: doc.maximumMarks ?? 0,
  percentage: doc.percentage ?? 0,
  passed: Boolean(doc.passed),
  grade: doc.grade || '',
  rank: doc.rank ?? null,
  isProvisional: Boolean(doc.isProvisional),
  teacherFeedback: doc.teacherFeedback || '',
});

const upsertDraftResultAndAudit = async ({
  instituteId,
  access,
  actorName,
  sourceKey,
  resultFields,
  reason,
}) => {
  const existing = await Result.findOne({ sourceKey }).byTenant(instituteId);
  if (existing) {
    if (resultAccess.PROTECTED_IMMUTABLE_STATUSES.has(existing.status)) {
      return { action: 'skipped_locked', result: existing };
    }
    const previousMetrics = buildMetricsSnapshot(existing);
    const previousStatus = existing.status;

    Object.assign(existing, {
      ...resultFields,
      currentVersion: (existing.currentVersion || 1) + 1,
      updatedBy: access.userId,
    });
    await existing.save();

    await ResultAuditHistory.create({
      instituteId,
      resultId: existing._id,
      studentId: existing.studentId,
      version: existing.currentVersion,
      action: RESULT_AUDIT_ACTIONS.RECALCULATED,
      previousStatus,
      nextStatus: existing.status,
      previousMetrics,
      nextMetrics: buildMetricsSnapshot(existing),
      reason: reason || 'Recalculated from source evaluation records',
      actorId: access.userId,
      actorRole: access.role,
      actorName,
    });
    return { action: 'updated', result: existing };
  }

  const created = await Result.create({
    instituteId,
    sourceKey,
    status: RESULT_STATUSES.DRAFT,
    currentVersion: 1,
    createdBy: access.userId,
    updatedBy: access.userId,
    ...resultFields,
  });

  await ResultAuditHistory.create({
    instituteId,
    resultId: created._id,
    studentId: created.studentId,
    version: 1,
    action: RESULT_AUDIT_ACTIONS.GENERATED,
    previousStatus: null,
    nextStatus: created.status,
    previousMetrics: null,
    nextMetrics: buildMetricsSnapshot(created),
    reason: reason || 'Initial result consolidation',
    actorId: access.userId,
    actorRole: access.role,
    actorName,
  });

  return { action: 'created', result: created };
};

const pickLatestBestAttemptEvaluation = (evals) => {
  // Latest highest attemptNumber per student
  const byStudent = new Map();
  for (const ev of evals) {
    const k = String(ev.studentId);
    const prev = byStudent.get(k);
    if (!prev || (ev.attemptNumber || 1) > (prev.attemptNumber || 1)) {
      byStudent.set(k, ev);
    }
  }
  return byStudent;
};

const consolidateAssessmentResults = async ({ access, assessmentId, options = {} }) => {
  if (!roleHasPermission(access.role, PERMISSIONS.RESULT_CREATE)) {
    throw AppError.forbidden('You do not have permission to consolidate results.');
  }
  const instituteId = resultAccess.requireInstituteScope(access);
  const ctx = await resultAccess.resolveAttemptViewerContext(access);

  const assessment = await Assessment.findOne({ _id: assessmentId }).byTenant(instituteId).lean();
  if (!assessment) throw AppError.notFound('Assessment not found.');
  resultAccess.assertStaffCanAccessSource({ access, ctx, sourceDoc: assessment });

  const allowProvisional = Boolean(options.allowProvisional);
  const passPercentage = options.passPercentage !== undefined ? Number(options.passPercentage) : 40;
  const passingMarks =
    options.passingMarks !== undefined ? Number(options.passingMarks) : assessment.passingMarks || null;

  const subjectDoc = assessment.subjectId
    ? await Subject.findOne({ _id: assessment.subjectId }).byTenant(instituteId).select('_id name subjectCode').lean()
    : null;

  const [evals, submittedAttempts] = await Promise.all([
    AssessmentEvaluation.find({ assessmentId: assessment._id }).byTenant(instituteId).lean(),
    AssessmentAttempt.find({
      assessmentId: assessment._id,
      status: { $in: [ATTEMPT_STATUSES.SUBMITTED, ATTEMPT_STATUSES.AUTO_SUBMITTED] },
    })
      .byTenant(instituteId)
      .select('_id studentId attemptNumber status')
      .lean(),
  ]);

  const evalByStudent = pickLatestBestAttemptEvaluation(evals);
  const evalByAttemptId = new Map(evals.map((e) => [String(e.attemptId), e]));
  const missingEvaluationStudents = [];
  for (const att of submittedAttempts) {
    if (!evalByAttemptId.has(String(att._id))) {
      missingEvaluationStudents.push(String(att.studentId));
    }
  }

  const allStudentIds = [...new Set([...evalByStudent.keys(), ...missingEvaluationStudents])];
  const stuBatchMap = await resultAccess.resolveStudentBatchMap({
    instituteId,
    studentIds: allStudentIds,
    preferredBatchIds: assessment.batchIds || [],
  });
  const actorName = await resolveActorLabel(instituteId, access);

  const createdIds = [];
  const updatedIds = [];
  const skippedLockedIds = [];
  const blockedIncomplete = [];

  for (const stuId of evalByStudent.keys()) {
    const ev = evalByStudent.get(stuId);
    const hasPendingManual = !COMPLETED_EVAL_STATUSES.has(ev.evaluationStatus) || (ev.pendingManualCount || 0) > 0;

    if (hasPendingManual && !allowProvisional) {
      blockedIncomplete.push({
        studentId: stuId,
        evaluationId: String(ev._id),
        evaluationStatus: ev.evaluationStatus,
        pendingManualCount: ev.pendingManualCount || 0,
      });
      continue;
    }

    const scope = stuBatchMap.get(stuId) || {};
    const obtainedMarks = Number(ev.totalMarks || 0);
    const maximumMarks = Number(ev.maximumMarks || assessment.totalMarks || 0);
    const { percentage, passed } = computeBasicMetrics({ obtainedMarks, maximumMarks, passPercentage, passingMarks });

    const subjectBreakdowns = [
      {
        subjectId: subjectDoc?._id || assessment.subjectId || null,
        subjectName: subjectDoc?.name || assessment.title,
        subjectCode: subjectDoc?.subjectCode || '',
        sourceType: RESULT_SOURCE_TYPES.ASSESSMENT,
        sourceId: assessment._id,
        sourceTitle: assessment.title,
        evaluationId: ev._id,
        attemptId: ev.attemptId,
        obtainedMarks,
        maximumMarks,
        negativeMarksDeducted: Number(ev.negativeMarksDeducted || 0),
        percentage,
        passed,
        isPendingEvaluation: hasPendingManual,
        evaluationStatus: ev.evaluationStatus,
        feedback: ev.overallFeedback || '',
      },
    ];

    const outcome = await upsertDraftResultAndAudit({
      instituteId,
      access,
      actorName,
      sourceKey: `assessment:${assessment._id}:${stuId}`,
      reason: `Consolidated from AssessmentEvaluation ${ev._id}`,
      resultFields: {
        branchId: assessment.branchId || scope.branchId || null,
        academicSessionId: assessment.academicSessionId || scope.academicSessionId || null,
        courseId: assessment.courseId || scope.courseId || null,
        batchId: scope.batchId || (assessment.batchIds?.[0] || null),
        subjectId: assessment.subjectId || null,
        studentId: ev.studentId,
        sourceType: RESULT_SOURCE_TYPES.ASSESSMENT,
        title: assessment.title,
        assessmentId: assessment._id,
        evaluationId: ev._id,
        attemptId: ev.attemptId,
        subjectBreakdowns,
        obtainedMarks,
        maximumMarks,
        negativeMarksDeducted: Number(ev.negativeMarksDeducted || 0),
        percentage,
        passed,
        isProvisional: hasPendingManual,
        completionState: hasPendingManual
          ? RESULT_COMPLETION_STATES.PENDING_EVALUATION
          : RESULT_COMPLETION_STATES.COMPLETE,
        missingEvaluationCount: ev.pendingManualCount || 0,
        teacherFeedback: ev.overallFeedback || '',
        policySnapshot: {
          gradeScaleName: options.gradeScaleName || 'Standard Scale',
          gradeScale: Array.isArray(options.gradeScale) && options.gradeScale.length > 0
            ? options.gradeScale
            : DEFAULT_GRADE_SCALE.map((g) => ({ ...g })),
          passPercentage,
          passingMarks,
          roundingMode: options.roundingMode || 'half_up',
          roundDecimals: options.roundDecimals ?? 2,
          rankEnabled: Boolean(options.rankEnabled),
          allowProvisional,
        },
      },
    });

    if (outcome.action === 'created') createdIds.push(String(outcome.result._id));
    else if (outcome.action === 'updated') updatedIds.push(String(outcome.result._id));
    else skippedLockedIds.push(String(outcome.result._id));
  }

  return {
    sourceType: RESULT_SOURCE_TYPES.ASSESSMENT,
    assessmentId: String(assessment._id),
    createdCount: createdIds.length,
    updatedCount: updatedIds.length,
    skippedLockedCount: skippedLockedIds.length,
    blockedIncompleteCount: blockedIncomplete.length,
    missingEvaluationCount: missingEvaluationStudents.length,
    resultIds: [...createdIds, ...updatedIds],
    blockedIncomplete,
    missingEvaluationStudents,
  };
};

const consolidateQuizResults = async ({ access, quizId, options = {} }) => {
  if (!roleHasPermission(access.role, PERMISSIONS.RESULT_CREATE)) {
    throw AppError.forbidden('You do not have permission to consolidate results.');
  }
  const instituteId = resultAccess.requireInstituteScope(access);
  const ctx = await resultAccess.resolveAttemptViewerContext(access);

  const quiz = await Quiz.findOne({ _id: quizId }).byTenant(instituteId).lean();
  if (!quiz || quiz.isSelfPractice) {
    throw AppError.notFound('Official quiz not found.');
  }
  resultAccess.assertStaffCanAccessSource({ access, ctx, sourceDoc: quiz });

  const passPercentage = options.passPercentage !== undefined ? Number(options.passPercentage) : 40;
  const passingMarks = options.passingMarks !== undefined ? Number(options.passingMarks) : quiz.passingMarks || null;

  const subjectDoc = quiz.subjectId
    ? await Subject.findOne({ _id: quiz.subjectId }).byTenant(instituteId).select('_id name subjectCode').lean()
    : null;

  const attempts = await QuizAttempt.find({
    quizId: quiz._id,
    status: { $in: [QUIZ_ATTEMPT_STATUSES.SUBMITTED, QUIZ_ATTEMPT_STATUSES.AUTO_SUBMITTED] },
  })
    .byTenant(instituteId)
    .lean();

  // Best or latest submitted attempt per student (default: latest completed attempt)
  const byStudent = new Map();
  for (const att of attempts) {
    const k = String(att.studentId);
    const prev = byStudent.get(k);
    if (!prev || (att.attemptNumber || 1) > (prev.attemptNumber || 1)) {
      byStudent.set(k, att);
    }
  }

  const stuBatchMap = await resultAccess.resolveStudentBatchMap({
    instituteId,
    studentIds: [...byStudent.keys()],
    preferredBatchIds: quiz.batchIds || [],
  });
  const actorName = await resolveActorLabel(instituteId, access);

  const createdIds = [];
  const updatedIds = [];
  const skippedLockedIds = [];

  for (const [stuId, att] of byStudent.entries()) {
    const scope = stuBatchMap.get(stuId) || {};
    const obtainedMarks = Number(att.scoreSummary?.awardedMarks || 0);
    const maximumMarks = Number(att.scoreSummary?.maximumMarks || quiz.totalMarks || 0);
    const { percentage, passed } = computeBasicMetrics({ obtainedMarks, maximumMarks, passPercentage, passingMarks });

    const subjectBreakdowns = [
      {
        subjectId: subjectDoc?._id || quiz.subjectId || null,
        subjectName: subjectDoc?.name || quiz.title,
        subjectCode: subjectDoc?.subjectCode || '',
        sourceType: RESULT_SOURCE_TYPES.QUIZ,
        sourceId: quiz._id,
        sourceTitle: quiz.title,
        attemptId: att._id,
        obtainedMarks,
        maximumMarks,
        negativeMarksDeducted: Number(att.scoreSummary?.negativeMarksDeducted || 0),
        percentage,
        passed,
        isPendingEvaluation: false,
        evaluationStatus: 'evaluated',
        feedback: '',
      },
    ];

    const outcome = await upsertDraftResultAndAudit({
      instituteId,
      access,
      actorName,
      sourceKey: `quiz:${quiz._id}:${stuId}`,
      reason: `Consolidated from QuizAttempt ${att._id}`,
      resultFields: {
        branchId: quiz.branchId || scope.branchId || null,
        academicSessionId: quiz.academicSessionId || scope.academicSessionId || null,
        courseId: quiz.courseId || scope.courseId || null,
        batchId: scope.batchId || (quiz.batchIds?.[0] || null),
        subjectId: quiz.subjectId || null,
        studentId: att.studentId,
        sourceType: RESULT_SOURCE_TYPES.QUIZ,
        title: quiz.title,
        quizId: quiz._id,
        attemptId: att._id,
        subjectBreakdowns,
        obtainedMarks,
        maximumMarks,
        negativeMarksDeducted: Number(att.scoreSummary?.negativeMarksDeducted || 0),
        percentage,
        passed,
        isProvisional: false,
        completionState: RESULT_COMPLETION_STATES.COMPLETE,
        missingEvaluationCount: 0,
        policySnapshot: {
          gradeScaleName: options.gradeScaleName || 'Standard Scale',
          gradeScale: Array.isArray(options.gradeScale) && options.gradeScale.length > 0
            ? options.gradeScale
            : DEFAULT_GRADE_SCALE.map((g) => ({ ...g })),
          passPercentage,
          passingMarks,
          roundingMode: options.roundingMode || 'half_up',
          roundDecimals: options.roundDecimals ?? 2,
          rankEnabled: Boolean(options.rankEnabled),
          allowProvisional: false,
        },
      },
    });

    if (outcome.action === 'created') createdIds.push(String(outcome.result._id));
    else if (outcome.action === 'updated') updatedIds.push(String(outcome.result._id));
    else skippedLockedIds.push(String(outcome.result._id));
  }

  return {
    sourceType: RESULT_SOURCE_TYPES.QUIZ,
    quizId: String(quiz._id),
    createdCount: createdIds.length,
    updatedCount: updatedIds.length,
    skippedLockedCount: skippedLockedIds.length,
    resultIds: [...createdIds, ...updatedIds],
  };
};

const consolidateTermResults = async ({ access, payload }) => {
  if (!roleHasPermission(access.role, PERMISSIONS.RESULT_CREATE)) {
    throw AppError.forbidden('You do not have permission to consolidate term results.');
  }
  const instituteId = resultAccess.requireInstituteScope(access);
  const ctx = await resultAccess.resolveAttemptViewerContext(access);

  const batch = await Batch.findOne({ _id: payload.batchId, archivedAt: null }).byTenant(instituteId).lean();
  if (!batch) throw AppError.notFound('Batch not found.');
  resultAccess.assertStaffCanManageResult({ access, ctx, result: null, targetBranchId: batch.branchId, targetBatchId: batch._id });

  const assessmentIds = [...new Set((payload.assessmentIds || []).map(String))];
  const quizIds = [...new Set((payload.quizIds || []).map(String))];
  if (assessmentIds.length + quizIds.length === 0) {
    throw AppError.badRequest('At least one assessment or quiz must be selected for consolidation.');
  }

  const [assessments, quizzes] = await Promise.all([
    assessmentIds.length > 0
      ? Assessment.find({ _id: { $in: assessmentIds } }).byTenant(instituteId).lean()
      : [],
    quizIds.length > 0
      ? Quiz.find({ _id: { $in: quizIds }, isSelfPractice: false }).byTenant(instituteId).lean()
      : [],
  ]);

  if (assessments.length !== assessmentIds.length || quizzes.length !== quizIds.length) {
    throw AppError.badRequest('One or more selected assessments or quizzes were not found in your institute.');
  }

  const subjectIds = [
    ...new Set([
      ...assessments.map((a) => a.subjectId).filter(Boolean).map(String),
      ...quizzes.map((q) => q.subjectId).filter(Boolean).map(String),
    ]),
  ];
  const subjects = subjectIds.length > 0
    ? await Subject.find({ _id: { $in: subjectIds } }).byTenant(instituteId).select('_id name subjectCode').lean()
    : [];
  const subjMap = new Map(subjects.map((s) => [String(s._id), s]));

  const studentIds = (batch.students || []).map((s) => String(s.studentId)).filter(Boolean);
  if (studentIds.length === 0) {
    return { sourceType: RESULT_SOURCE_TYPES.CONSOLIDATED_TERM, createdCount: 0, updatedCount: 0, skippedLockedCount: 0, resultIds: [] };
  }

  const [evalRows, quizAttRows] = await Promise.all([
    assessmentIds.length > 0
      ? AssessmentEvaluation.find({ assessmentId: { $in: assessmentIds }, studentId: { $in: studentIds } }).byTenant(instituteId).lean()
      : [],
    quizIds.length > 0
      ? QuizAttempt.find({
          quizId: { $in: quizIds },
          studentId: { $in: studentIds },
          status: { $in: [QUIZ_ATTEMPT_STATUSES.SUBMITTED, QUIZ_ATTEMPT_STATUSES.AUTO_SUBMITTED] },
        }).byTenant(instituteId).lean()
      : [],
  ]);

  const evalByKey = new Map();
  for (const ev of evalRows) {
    const key = `${ev.assessmentId}:${ev.studentId}`;
    const prev = evalByKey.get(key);
    if (!prev || (ev.attemptNumber || 1) > (prev.attemptNumber || 1)) evalByKey.set(key, ev);
  }
  const quizByKey = new Map();
  for (const qa of quizAttRows) {
    const key = `${qa.quizId}:${qa.studentId}`;
    const prev = quizByKey.get(key);
    if (!prev || (qa.attemptNumber || 1) > (prev.attemptNumber || 1)) quizByKey.set(key, qa);
  }

  const allowProvisional = Boolean(payload.allowProvisional);
  const passPercentage = payload.passPercentage !== undefined ? Number(payload.passPercentage) : 40;
  const actorName = await resolveActorLabel(instituteId, access);
  const termCode = payload.termCode || `TERM_${batch.batchCode || String(batch._id).slice(-6)}`;

  const createdIds = [];
  const updatedIds = [];
  const skippedLockedIds = [];
  const blockedIncomplete = [];

  for (const stuId of studentIds) {
    const breakdowns = [];
    let obtainedTotal = 0;
    let maxTotal = 0;
    let negTotal = 0;
    let missingCount = 0;
    let hasPending = false;

    for (const a of assessments) {
      const ev = evalByKey.get(`${a._id}:${stuId}`);
      const subj = a.subjectId ? subjMap.get(String(a.subjectId)) : null;
      if (!ev) {
        missingCount += 1;
        maxTotal += Number(a.totalMarks || 0);
        breakdowns.push({
          subjectId: subj?._id || a.subjectId || null,
          subjectName: subj?.name || a.title,
          subjectCode: subj?.subjectCode || '',
          sourceType: RESULT_SOURCE_TYPES.ASSESSMENT,
          sourceId: a._id,
          sourceTitle: a.title,
          obtainedMarks: 0,
          maximumMarks: Number(a.totalMarks || 0),
          negativeMarksDeducted: 0,
          percentage: 0,
          passed: false,
          isPendingEvaluation: true,
          evaluationStatus: 'missing',
        });
      } else {
        const pendingItem = !COMPLETED_EVAL_STATUSES.has(ev.evaluationStatus) || (ev.pendingManualCount || 0) > 0;
        if (pendingItem) hasPending = true;
        const ob = Number(ev.totalMarks || 0);
        const mx = Number(ev.maximumMarks || a.totalMarks || 0);
        obtainedTotal += ob;
        maxTotal += mx;
        negTotal += Number(ev.negativeMarksDeducted || 0);
        const comp = computeBasicMetrics({ obtainedMarks: ob, maximumMarks: mx, passPercentage });
        breakdowns.push({
          subjectId: subj?._id || a.subjectId || null,
          subjectName: subj?.name || a.title,
          subjectCode: subj?.subjectCode || '',
          sourceType: RESULT_SOURCE_TYPES.ASSESSMENT,
          sourceId: a._id,
          sourceTitle: a.title,
          evaluationId: ev._id,
          attemptId: ev.attemptId,
          obtainedMarks: ob,
          maximumMarks: mx,
          negativeMarksDeducted: Number(ev.negativeMarksDeducted || 0),
          percentage: comp.percentage,
          passed: comp.passed,
          isPendingEvaluation: pendingItem,
          evaluationStatus: ev.evaluationStatus,
          feedback: ev.overallFeedback || '',
        });
      }
    }

    for (const q of quizzes) {
      const qa = quizByKey.get(`${q._id}:${stuId}`);
      const subj = q.subjectId ? subjMap.get(String(q.subjectId)) : null;
      if (!qa) {
        missingCount += 1;
        maxTotal += Number(q.totalMarks || 0);
        breakdowns.push({
          subjectId: subj?._id || q.subjectId || null,
          subjectName: subj?.name || q.title,
          subjectCode: subj?.subjectCode || '',
          sourceType: RESULT_SOURCE_TYPES.QUIZ,
          sourceId: q._id,
          sourceTitle: q.title,
          obtainedMarks: 0,
          maximumMarks: Number(q.totalMarks || 0),
          percentage: 0,
          passed: false,
          isPendingEvaluation: true,
          evaluationStatus: 'missing',
        });
      } else {
        const ob = Number(qa.scoreSummary?.awardedMarks || 0);
        const mx = Number(qa.scoreSummary?.maximumMarks || q.totalMarks || 0);
        obtainedTotal += ob;
        maxTotal += mx;
        negTotal += Number(qa.scoreSummary?.negativeMarksDeducted || 0);
        const comp = computeBasicMetrics({ obtainedMarks: ob, maximumMarks: mx, passPercentage });
        breakdowns.push({
          subjectId: subj?._id || q.subjectId || null,
          subjectName: subj?.name || q.title,
          subjectCode: subj?.subjectCode || '',
          sourceType: RESULT_SOURCE_TYPES.QUIZ,
          sourceId: q._id,
          sourceTitle: q.title,
          attemptId: qa._id,
          obtainedMarks: ob,
          maximumMarks: mx,
          negativeMarksDeducted: Number(qa.scoreSummary?.negativeMarksDeducted || 0),
          percentage: comp.percentage,
          passed: comp.passed,
          isPendingEvaluation: false,
          evaluationStatus: 'evaluated',
        });
      }
    }

    const incomplete = hasPending || missingCount > 0;
    if (incomplete && !allowProvisional) {
      blockedIncomplete.push({ studentId: stuId, hasPendingEvaluation: hasPending, missingEvaluationCount: missingCount });
      continue;
    }

    const overall = computeBasicMetrics({ obtainedMarks: obtainedTotal, maximumMarks: maxTotal, passPercentage });
    const completionState = hasPending
      ? RESULT_COMPLETION_STATES.PENDING_EVALUATION
      : missingCount > 0
        ? RESULT_COMPLETION_STATES.INCOMPLETE_MISSING
        : RESULT_COMPLETION_STATES.COMPLETE;

    const outcome = await upsertDraftResultAndAudit({
      instituteId,
      access,
      actorName,
      sourceKey: `term:${batch._id}:${termCode}:${stuId}`,
      reason: `Consolidated term ${termCode}`,
      resultFields: {
        branchId: batch.branchId || null,
        academicSessionId: payload.academicSessionId || batch.academicSessionId || null,
        courseId: batch.courseId || null,
        batchId: batch._id,
        studentId: stuId,
        sourceType: RESULT_SOURCE_TYPES.CONSOLIDATED_TERM,
        title: payload.title || `${batch.name} — ${termCode}`,
        termCode,
        subjectBreakdowns: breakdowns,
        obtainedMarks: roundMarks(obtainedTotal, 2),
        maximumMarks: roundMarks(maxTotal, 2),
        negativeMarksDeducted: roundMarks(negTotal, 2),
        percentage: overall.percentage,
        passed: overall.passed,
        isProvisional: incomplete,
        completionState,
        missingEvaluationCount: missingCount,
        policySnapshot: {
          gradeScaleName: payload.gradeScaleName || 'Standard Scale',
          gradeScale: Array.isArray(payload.gradeScale) && payload.gradeScale.length > 0
            ? payload.gradeScale
            : DEFAULT_GRADE_SCALE.map((g) => ({ ...g })),
          passPercentage,
          passingMarks: null,
          roundingMode: payload.roundingMode || 'half_up',
          roundDecimals: payload.roundDecimals ?? 2,
          rankEnabled: Boolean(payload.rankEnabled),
          allowProvisional,
        },
      },
    });

    if (outcome.action === 'created') createdIds.push(String(outcome.result._id));
    else if (outcome.action === 'updated') updatedIds.push(String(outcome.result._id));
    else skippedLockedIds.push(String(outcome.result._id));
  }

  return {
    sourceType: RESULT_SOURCE_TYPES.CONSOLIDATED_TERM,
    batchId: String(batch._id),
    termCode,
    createdCount: createdIds.length,
    updatedCount: updatedIds.length,
    skippedLockedCount: skippedLockedIds.length,
    blockedIncompleteCount: blockedIncomplete.length,
    resultIds: [...createdIds, ...updatedIds],
    blockedIncomplete,
  };
};

module.exports = {
  consolidateAssessmentResults,
  consolidateQuizResults,
  consolidateTermResults,
  upsertDraftResultAndAudit,
  buildMetricsSnapshot,
  resolveActorLabel,
};
