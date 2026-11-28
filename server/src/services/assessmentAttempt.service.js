// server/src/services/assessmentAttempt.service.js
// Server-authoritative Examination Attempt Runtime: eligibility, atomic start/resume,
// masked delivery, idempotent autosave, timer enforcement, and atomic/auto submission (Module 30).

const crypto = require('crypto');
const Assessment = require('../models/Assessment');
const AssessmentQuestion = require('../models/AssessmentQuestion');
const AssessmentAttempt = require('../models/AssessmentAttempt');
const AssessmentResponse = require('../models/AssessmentResponse');
const { ASSESSMENT_STATUSES, ASSESSMENT_VISIBILITY, SUBMISSION_POLICIES } = Assessment;
const { ATTEMPT_STATUSES } = AssessmentAttempt;
const { PERMISSIONS, roleHasPermission } = require('../authorization/permissions');
const AppError = require('../utils/AppError');
const accessSvc = require('./assessmentAttemptAccess.service');
const { ensureFreshAssessments } = require('../jobs/assessmentScheduler');
const { createSeededRng } = require('./mcq/mcqRandomization.service');
const { sanitizeQuestionForDelivery, TYPE_ADAPTERS } = require('./questions/advancedQuestionContracts');
const { MCQ_RESPONSE_STATUSES } = require('./mcq/mcqContracts');

const SUBMISSION_GRACE_BUFFER_MS = 15000;

const hashOptionMask = (attemptSeed, questionId, optionId) => {
  const shortHash = crypto
    .createHash('sha256')
    .update(`${attemptSeed}:alias:${questionId}:${optionId}`)
    .digest('hex')
    .slice(0, 8);
  return `opt_d_${shortHash}`;
};

const computeServerExpiresAt = ({ startedAt, assessment }) => {
  const durationMs = Number(assessment.durationMinutes || 60) * 60 * 1000;
  const maxByDuration = startedAt.getTime() + durationMs;
  const maxByWindow = assessment.endsAt ? new Date(assessment.endsAt).getTime() : Infinity;
  return new Date(Math.min(maxByDuration, maxByWindow));
};

const reconcileSingleAttemptExpiry = async ({ attempt, now = new Date() }) => {
  if (!attempt || attempt.status !== ATTEMPT_STATUSES.IN_PROGRESS) return attempt;
  if (now <= new Date(attempt.expiresAt)) return attempt;

  const autoSubmitted = await AssessmentAttempt.findOneAndUpdate(
    { _id: attempt._id, status: ATTEMPT_STATUSES.IN_PROGRESS },
    {
      $set: {
        status: ATTEMPT_STATUSES.AUTO_SUBMITTED,
        submittedAt: attempt.expiresAt,
        autoSubmittedAt: now,
        lastActivityAt: now,
      },
    },
    { new: true }
  ).byTenant(attempt.instituteId);

  return autoSubmitted || AssessmentAttempt.findById(attempt._id).byTenant(attempt.instituteId);
};

const formatTimerState = (attempt, now = new Date()) => {
  const expiresMs = new Date(attempt.expiresAt).getTime();
  const nowMs = now.getTime();
  const remainingSeconds =
    attempt.status === ATTEMPT_STATUSES.IN_PROGRESS ? Math.max(0, Math.floor((expiresMs - nowMs) / 1000)) : 0;

  return {
    serverNow: now.toISOString(),
    startedAt: attempt.startedAt,
    expiresAt: attempt.expiresAt,
    submittedAt: attempt.submittedAt,
    status: attempt.status,
    remainingSeconds,
    isExpired: remainingSeconds <= 0 || attempt.status !== ATTEMPT_STATUSES.IN_PROGRESS,
    submissionPolicy: attempt.assessmentSnapshot?.submissionPolicy || SUBMISSION_POLICIES.STRICT_AUTO_SUBMIT,
  };
};

const buildAttemptOrderedItems = ({ assessment, questionRows, attemptSeed }) => {
  let ordered = questionRows.map((row) => ({
    assessmentQuestionId: row._id,
    questionId: row.questionId,
    questionVersion: row.questionVersion,
    order: row.order,
    sectionTitle: row.sectionTitle || 'General',
    questionType: row.questionType,
    marks: row.marks,
    negativeMarks: row.negativeMarks || 0,
  }));

  if (assessment.shuffleQuestions && ordered.length > 1) {
    const rng = createSeededRng(`${attemptSeed}:questions`);
    const copy = [...ordered];
    for (let i = copy.length - 1; i > 0; i -= 1) {
      const j = Math.floor(rng() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    ordered = copy.map((item, idx) => ({ ...item, order: idx + 1 }));
  }

  return ordered;
};

const buildOptionMaskMaps = ({ attemptSeed, questionRow }) => {
  const snap = questionRow.questionSnapshot || {};
  const forwardMap = new Map(); // canonical -> masked
  const reverseMap = new Map(); // masked -> canonical

  const opts = Array.isArray(snap.options) ? snap.options : [];
  for (const o of opts) {
    const canonical = String(o.optionId);
    const masked = hashOptionMask(attemptSeed, questionRow.questionId, canonical);
    forwardMap.set(canonical, masked);
    reverseMap.set(masked, canonical);
  }
  return { forwardMap, reverseMap };
};

const toDeliveredQuestion = ({ attempt, manifestItem, aqRow, savedResp }) => {
  const snap = aqRow.questionSnapshot || {};
  const cleanOptions = (snap.options || []).map((o, idx) => ({
    optionId: o.optionId,
    text: o.text,
    attachmentFileId: o.attachmentFileId || null,
    order: o.order ?? idx + 1,
  }));

  const syntheticQ = {
    _id: aqRow.questionId,
    version: aqRow.questionVersion,
    questionType: aqRow.questionType,
    evaluationMethod: aqRow.evaluationMethod,
    questionText: snap.questionText,
    options: cleanOptions,
    typeConfig: snap.typeConfig || {},
    answerKey: aqRow.snapshotAnswerKey || {},
    explanation: '',
    marks: aqRow.marks,
    negativeMarks: aqRow.negativeMarks,
    partialMarkingAllowed: aqRow.partialMarkingAllowed,
    attachmentFileIds: snap.attachmentFileIds || [],
    attachments: snap.attachments || [],
    difficulty: snap.difficulty || 'medium',
    topic: snap.topic || '',
  };

  const optSeed = attempt.assessmentSnapshot?.shuffleOptions
    ? `${attempt.attemptSeed}:opt`
    : `${attempt.attemptSeed}:canonical`;

  const delivered = sanitizeQuestionForDelivery({ question: syntheticQ, seed: optSeed });

  // Mask exposed optionIds deterministically so client never inspects canonical optionIds
  const { forwardMap } = buildOptionMaskMaps({ attemptSeed: attempt.attemptSeed, questionRow: aqRow });
  let maskedOptions = delivered.options || [];
  if (maskedOptions.length > 0 && forwardMap.size > 0) {
    if (attempt.assessmentSnapshot?.shuffleOptions && aqRow.questionType !== 'true_false') {
      const rng = createSeededRng(`${attempt.attemptSeed}:qopt:${aqRow.questionId}`);
      const copy = [...maskedOptions];
      for (let i = copy.length - 1; i > 0; i -= 1) {
        const j = Math.floor(rng() * (i + 1));
        [copy[i], copy[j]] = [copy[j], copy[i]];
      }
      maskedOptions = copy;
    }
    maskedOptions = maskedOptions.map((o, idx) => ({
      ...o,
      optionId: forwardMap.get(String(o.optionId)) || o.optionId,
      displayIndex: idx,
      displayLabel: String.fromCharCode(65 + idx),
    }));
  }

  // Convert saved canonical selectedOptionIds back to masked IDs for UI restoration
  const rawPayload = savedResp?.responsePayload ? { ...savedResp.responsePayload } : {};
  if (Array.isArray(rawPayload.selectedOptionIds) && forwardMap.size > 0) {
    rawPayload.selectedOptionIds = rawPayload.selectedOptionIds.map((cid) => forwardMap.get(String(cid)) || cid);
  }

  return {
    ...delivered,
    questionId: String(aqRow.questionId),
    assessmentQuestionId: String(aqRow._id),
    displayOrder: manifestItem.order,
    sectionTitle: manifestItem.sectionTitle,
    marks: manifestItem.marks,
    negativeMarks: manifestItem.negativeMarks,
    options: maskedOptions,
    savedState: savedResp
      ? {
          responsePayload: rawPayload,
          responseStatus: savedResp.responseStatus,
          isAnswered: Boolean(savedResp.isAnswered),
          markedForReview: Boolean(savedResp.markedForReview),
          lockedByReview: Boolean(savedResp.lockedByReview),
          revision: savedResp.revision || 1,
          savedAt: savedResp.savedAt,
        }
      : {
          responsePayload: {},
          responseStatus: MCQ_RESPONSE_STATUSES.NOT_VISITED,
          isAnswered: false,
          markedForReview: false,
          lockedByReview: false,
          revision: 0,
          savedAt: null,
        },
  };
};

const loadAttemptBundle = async ({ access, ctx, attempt }) => {
  const now = new Date();
  const currentAttempt = await reconcileSingleAttemptExpiry({ attempt, now });

  const aqRows = await AssessmentQuestion.find({
    assessmentId: currentAttempt.assessmentId,
    assessmentVersion: currentAttempt.assessmentVersion,
  })
    .byTenant(currentAttempt.instituteId)
    .select('+snapshotAnswerKey');

  const aqMap = new Map(aqRows.map((r) => [String(r.questionId), r]));
  const respRows = await AssessmentResponse.find({ attemptId: currentAttempt._id })
    .byTenant(currentAttempt.instituteId)
    .lean();
  const respMap = new Map(respRows.map((r) => [String(r.questionId), r]));

  const orderedItems = currentAttempt.assessmentSnapshot?.orderedItems || [];
  const questions = orderedItems
    .map((m) => {
      const aq = aqMap.get(String(m.questionId));
      if (!aq) return null;
      return toDeliveredQuestion({
        attempt: currentAttempt,
        manifestItem: m,
        aqRow: aq,
        savedResp: respMap.get(String(m.questionId)) || null,
      });
    })
    .filter(Boolean);

  return {
    attempt: {
      _id: currentAttempt._id,
      assessmentId: currentAttempt.assessmentId,
      assessmentVersion: currentAttempt.assessmentVersion,
      attemptNumber: currentAttempt.attemptNumber,
      status: currentAttempt.status,
      startedAt: currentAttempt.startedAt,
      expiresAt: currentAttempt.expiresAt,
      submittedAt: currentAttempt.submittedAt,
      autoSubmittedAt: currentAttempt.autoSubmittedAt,
      totalQuestions: currentAttempt.totalQuestions,
      answeredCount: currentAttempt.answeredCount,
      markedForReviewCount: currentAttempt.markedForReviewCount,
      visitedCount: currentAttempt.visitedCount,
      currentQuestionIndex: currentAttempt.currentQuestionIndex,
      assessmentSnapshot: {
        title: currentAttempt.assessmentSnapshot?.title,
        assessmentType: currentAttempt.assessmentSnapshot?.assessmentType,
        durationMinutes: currentAttempt.assessmentSnapshot?.durationMinutes,
        totalMarks: currentAttempt.assessmentSnapshot?.totalMarks,
        passingMarks: currentAttempt.assessmentSnapshot?.passingMarks,
        navigationPolicy: currentAttempt.assessmentSnapshot?.navigationPolicy,
        reviewPolicy: currentAttempt.assessmentSnapshot?.reviewPolicy,
        resultReleasePolicy: currentAttempt.assessmentSnapshot?.resultReleasePolicy,
        submissionPolicy: currentAttempt.assessmentSnapshot?.submissionPolicy,
      },
      viewerRole: ctx?.role || access?.role,
    },
    timer: formatTimerState(currentAttempt, now),
    questions,
  };
};

const listAvailableAssessments = async ({ access, query = {} }) => {
  const studentCtx = await accessSvc.resolveStudentContext(access, { requireStudentRole: true });
  const { instituteId } = studentCtx;
  if (!roleHasPermission(access.role, PERMISSIONS.ASSESSMENT_ATTEMPT_READ_OWN)) {
    throw AppError.forbidden('You do not have permission to view assigned assessments.');
  }

  await ensureFreshAssessments(instituteId);
  const now = new Date();

  const branchOr = [{ visibility: ASSESSMENT_VISIBILITY.INSTITUTE_WIDE }];
  if (studentCtx.enrolledBatchIds.size > 0) branchOr.push({ batchIds: { $in: [...studentCtx.enrolledBatchIds] } });
  if (studentCtx.student.branchId) {
    branchOr.push({ visibility: ASSESSMENT_VISIBILITY.BRANCH_WIDE, branchId: studentCtx.student.branchId });
  }

  const filter = {
    status: { $in: [ASSESSMENT_STATUSES.PUBLISHED, ASSESSMENT_STATUSES.ACTIVE, ASSESSMENT_STATUSES.CLOSED] },
    $or: branchOr,
  };
  if (query.assessmentType) filter.assessmentType = query.assessmentType;
  if (query.subjectId) filter.subjectId = query.subjectId;
  if (query.courseId) filter.courseId = query.courseId;

  const page = Math.max(1, Number(query.page) || 1);
  const limit = Math.min(50, Math.max(1, Number(query.limit) || 20));
  const skip = (page - 1) * limit;

  const [total, assessments] = await Promise.all([
    Assessment.countDocuments(filter).byTenant(instituteId),
    Assessment.find(filter).byTenant(instituteId).sort({ startsAt: 1, createdAt: -1 }).skip(skip).limit(limit).lean(),
  ]);

  const asmIds = assessments.map((a) => a._id);
  const attempts = asmIds.length
    ? await AssessmentAttempt.find({ assessmentId: { $in: asmIds }, studentId: studentCtx.student._id })
        .byTenant(instituteId)
        .sort({ attemptNumber: -1 })
    : [];

  // Lazy expire any elapsed active attempts belonging to this student
  const reconciled = await Promise.all(attempts.map((att) => reconcileSingleAttemptExpiry({ attempt: att, now })));
  const attemptsByAsm = new Map();
  for (const att of reconciled) {
    const k = String(att.assessmentId);
    if (!attemptsByAsm.has(k)) attemptsByAsm.set(k, []);
    attemptsByAsm.get(k).push(att);
  }

  const items = assessments.map((asm) => {
    const myAttempts = attemptsByAsm.get(String(asm._id)) || [];
    const active = myAttempts.find((a) => a.status === ATTEMPT_STATUSES.IN_PROGRESS) || null;
    const elig = accessSvc.evaluateStudentEligibility({
      studentCtx,
      assessment: asm,
      usedAttemptsCount: myAttempts.length,
      hasActiveAttempt: Boolean(active),
      now,
    });
    return {
      _id: asm._id,
      title: asm.title,
      description: asm.description,
      assessmentType: asm.assessmentType,
      durationMinutes: asm.durationMinutes,
      questionCount: asm.questionCount,
      totalMarks: asm.totalMarks,
      passingMarks: asm.passingMarks,
      maxAttempts: asm.maxAttempts,
      startsAt: asm.startsAt,
      endsAt: asm.endsAt,
      status: asm.status,
      attemptsUsed: myAttempts.length,
      activeAttemptId: active ? String(active._id) : null,
      latestAttempt: myAttempts[0]
        ? {
            _id: myAttempts[0]._id,
            attemptNumber: myAttempts[0].attemptNumber,
            status: myAttempts[0].status,
            submittedAt: myAttempts[0].submittedAt,
          }
        : null,
      eligibility: elig,
    };
  });

  return {
    items,
    pagination: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
  };
};

const getAssessmentInstructions = async ({ access, assessmentId }) => {
  const studentCtx = await accessSvc.resolveStudentContext(access, { requireStudentRole: true });
  const { instituteId } = studentCtx;
  await ensureFreshAssessments(instituteId);

  const assessment = await Assessment.findOne({ _id: assessmentId }).byTenant(instituteId).lean();
  if (!assessment || !accessSvc.isStudentScopedToAssessment({ studentCtx, assessment })) {
    throw AppError.notFound('Assessment not found.');
  }
  if (![ASSESSMENT_STATUSES.PUBLISHED, ASSESSMENT_STATUSES.ACTIVE, ASSESSMENT_STATUSES.CLOSED].includes(assessment.status)) {
    throw AppError.notFound('Assessment not found.');
  }

  const now = new Date();
  const attempts = await AssessmentAttempt.find({
    assessmentId: assessment._id,
    studentId: studentCtx.student._id,
  })
    .byTenant(instituteId)
    .sort({ attemptNumber: -1 });
  const reconciled = await Promise.all(attempts.map((a) => reconcileSingleAttemptExpiry({ attempt: a, now })));
  const active = reconciled.find((a) => a.status === ATTEMPT_STATUSES.IN_PROGRESS) || null;

  const eligibility = accessSvc.evaluateStudentEligibility({
    studentCtx,
    assessment,
    usedAttemptsCount: reconciled.length,
    hasActiveAttempt: Boolean(active),
    now,
  });

  return {
    assessment: {
      _id: assessment._id,
      title: assessment.title,
      description: assessment.description,
      instructions: assessment.instructions,
      assessmentType: assessment.assessmentType,
      durationMinutes: assessment.durationMinutes,
      questionCount: assessment.questionCount,
      totalMarks: assessment.totalMarks,
      passingMarks: assessment.passingMarks,
      negativeMarkingPolicy: assessment.negativeMarkingPolicy,
      customNegativeRatio: assessment.customNegativeRatio,
      navigationPolicy: assessment.navigationPolicy,
      reviewPolicy: assessment.reviewPolicy,
      resultReleasePolicy: assessment.resultReleasePolicy,
      submissionPolicy: assessment.submissionPolicy,
      maxAttempts: assessment.maxAttempts,
      lateStartGraceMinutes: assessment.lateStartGraceMinutes,
      startsAt: assessment.startsAt,
      endsAt: assessment.endsAt,
      status: assessment.status,
    },
    attemptsUsed: reconciled.length,
    activeAttemptId: active ? String(active._id) : null,
    attemptHistory: reconciled.map((a) => ({
      _id: a._id,
      attemptNumber: a.attemptNumber,
      status: a.status,
      startedAt: a.startedAt,
      expiresAt: a.expiresAt,
      submittedAt: a.submittedAt,
      answeredCount: a.answeredCount,
    })),
    eligibility,
  };
};

const startOrResumeAttempt = async ({ access, assessmentId, payload = {} }) => {
  if (!roleHasPermission(access.role, PERMISSIONS.ASSESSMENT_ATTEMPT_START)) {
    throw AppError.forbidden('You do not have permission to start assessment attempts.');
  }
  const studentCtx = await accessSvc.resolveStudentContext(access, { requireStudentRole: true });
  const { instituteId } = studentCtx;
  await ensureFreshAssessments(instituteId);

  const assessment = await Assessment.findOne({ _id: assessmentId }).byTenant(instituteId);
  if (!assessment || !accessSvc.isStudentScopedToAssessment({ studentCtx, assessment })) {
    throw AppError.notFound('Assessment not found.');
  }

  const now = new Date();
  if (payload.clientStartRequestId) {
    const idempotent = await AssessmentAttempt.findOne({
      startedByUserId: access.userId,
      clientStartRequestId: payload.clientStartRequestId,
    }).byTenant(instituteId);
    if (idempotent) {
      const bundle = await loadAttemptBundle({ access, ctx: { role: access.role, student: studentCtx.student }, attempt: idempotent });
      return { ...bundle, resumed: true, deduplicated: true };
    }
  }

  const existingAttempts = await AssessmentAttempt.find({
    assessmentId: assessment._id,
    studentId: studentCtx.student._id,
  })
    .byTenant(instituteId)
    .sort({ attemptNumber: -1 });

  const reconciled = await Promise.all(existingAttempts.map((a) => reconcileSingleAttemptExpiry({ attempt: a, now })));
  const active = reconciled.find((a) => a.status === ATTEMPT_STATUSES.IN_PROGRESS);
  if (active) {
    const bundle = await loadAttemptBundle({ access, ctx: { role: access.role, student: studentCtx.student }, attempt: active });
    return { ...bundle, resumed: true, deduplicated: false };
  }

  const elig = accessSvc.evaluateStudentEligibility({
    studentCtx,
    assessment,
    usedAttemptsCount: reconciled.length,
    hasActiveAttempt: false,
    now,
  });
  if (!elig.eligible) {
    throw AppError.forbidden(elig.reason, { code: elig.code });
  }

  const qRows = await AssessmentQuestion.find({
    assessmentId: assessment._id,
    assessmentVersion: assessment.assessmentVersion,
  })
    .byTenant(instituteId)
    .sort({ order: 1, _id: 1 })
    .lean();

  if (qRows.length === 0) {
    throw AppError.badRequest('Assessment has no configured questions.', { code: 'EMPTY_ASSESSMENT' });
  }

  const nextAttemptNumber = (reconciled[0]?.attemptNumber || 0) + 1;
  const attemptSeed = crypto
    .createHash('sha256')
    .update(`${assessment._id}:${studentCtx.studentIdStr}:v${assessment.assessmentVersion}:n${nextAttemptNumber}`)
    .digest('hex')
    .slice(0, 24);

  const orderedItems = buildAttemptOrderedItems({ assessment, questionRows: qRows, attemptSeed });
  const startedAt = now;
  const expiresAt = computeServerExpiresAt({ startedAt, assessment });

  let createdAttempt;
  try {
    createdAttempt = await AssessmentAttempt.create({
      instituteId,
      branchId: assessment.branchId || studentCtx.student.branchId || null,
      assessmentId: assessment._id,
      assessmentVersion: assessment.assessmentVersion,
      studentId: studentCtx.student._id,
      startedByUserId: access.userId,
      attemptNumber: nextAttemptNumber,
      attemptSeed,
      assessmentSnapshot: {
        title: assessment.title,
        assessmentType: assessment.assessmentType,
        durationMinutes: assessment.durationMinutes,
        totalMarks: assessment.totalMarks,
        passingMarks: assessment.passingMarks,
        negativeMarkingPolicy: assessment.negativeMarkingPolicy,
        customNegativeRatio: assessment.customNegativeRatio,
        navigationPolicy: assessment.navigationPolicy,
        reviewPolicy: assessment.reviewPolicy,
        resultReleasePolicy: assessment.resultReleasePolicy,
        submissionPolicy: assessment.submissionPolicy,
        shuffleQuestions: assessment.shuffleQuestions,
        shuffleOptions: assessment.shuffleOptions,
        questionCount: orderedItems.length,
        orderedItems,
      },
      startedAt,
      expiresAt,
      lastActivityAt: startedAt,
      status: ATTEMPT_STATUSES.IN_PROGRESS,
      totalQuestions: orderedItems.length,
      answeredCount: 0,
      markedForReviewCount: 0,
      visitedCount: 0,
      currentQuestionIndex: 0,
      ...(payload.clientStartRequestId ? { clientStartRequestId: payload.clientStartRequestId } : {}),
      createdBy: access.userId,
      updatedBy: access.userId,
    });
  } catch (err) {
    // Handle concurrent duplicate-start race condition gracefully by resuming winning in_progress row
    if (err && err.code === 11000) {
      const winner = await AssessmentAttempt.findOne({
        assessmentId: assessment._id,
        studentId: studentCtx.student._id,
        status: ATTEMPT_STATUSES.IN_PROGRESS,
      }).byTenant(instituteId);
      if (winner) {
        const bundle = await loadAttemptBundle({ access, ctx: { role: access.role, student: studentCtx.student }, attempt: winner });
        return { ...bundle, resumed: true, deduplicated: true };
      }
      throw AppError.conflict('Attempt creation conflicted with a concurrent start request.', { code: 'CONCURRENT_ATTEMPT_START' });
    }
    throw err;
  }

  await Assessment.updateOne(
    { _id: assessment._id },
    { $inc: { attemptCount: 1 }, $set: { snapshotLocked: true } }
  ).byTenant(instituteId);

  const bundle = await loadAttemptBundle({ access, ctx: { role: access.role, student: studentCtx.student }, attempt: createdAttempt });
  return { ...bundle, resumed: false, deduplicated: false };
};

const getAttemptById = async ({ access, attemptId }) => {
  const instituteId = accessSvc.requireInstituteScope(access);
  const ctx = await accessSvc.resolveAttemptViewerContext(access);
  const attempt = await AssessmentAttempt.findOne({ _id: attemptId }).byTenant(instituteId);
  if (!attempt) throw AppError.notFound('Assessment attempt not found.');

  const assessment = await Assessment.findOne({ _id: attempt.assessmentId }).byTenant(instituteId).select('createdBy batchIds branchId').lean();
  accessSvc.assertActorCanReadAttempt({ access, ctx, attempt, assessment });

  return loadAttemptBundle({ access, ctx, attempt });
};

const resumeEligibleAttempt = async ({ access, attemptId }) => {
  if (!roleHasPermission(access.role, PERMISSIONS.ASSESSMENT_ATTEMPT_SAVE)) {
    throw AppError.forbidden('Only students may resume active examination attempts.');
  }
  const studentCtx = await accessSvc.resolveStudentContext(access, { requireStudentRole: true });
  const attempt = await AssessmentAttempt.findOne({ _id: attemptId }).byTenant(studentCtx.instituteId);
  accessSvc.assertStudentOwnsActiveAttempt({ access, studentCtx, attempt });

  const current = await reconcileSingleAttemptExpiry({ attempt, now: new Date() });
  if (current.status !== ATTEMPT_STATUSES.IN_PROGRESS) {
    return {
      resumable: false,
      status: current.status,
      reason: 'ATTEMPT_NO_LONGER_ACTIVE',
      attempt: {
        _id: current._id,
        attemptNumber: current.attemptNumber,
        status: current.status,
        submittedAt: current.submittedAt,
        autoSubmittedAt: current.autoSubmittedAt,
      },
      timer: formatTimerState(current, new Date()),
    };
  }

  const bundle = await loadAttemptBundle({
    access,
    ctx: { role: access.role, student: studentCtx.student },
    attempt: current,
  });
  return { resumable: true, ...bundle };
};

const getResponseState = async ({ access, attemptId }) => {
  const instituteId = accessSvc.requireInstituteScope(access);
  const ctx = await accessSvc.resolveAttemptViewerContext(access);
  const attempt = await AssessmentAttempt.findOne({ _id: attemptId }).byTenant(instituteId);
  if (!attempt) throw AppError.notFound('Assessment attempt not found.');

  const assessment = await Assessment.findOne({ _id: attempt.assessmentId }).byTenant(instituteId).select('createdBy batchIds').lean();
  accessSvc.assertActorCanReadAttempt({ access, ctx, attempt, assessment });

  const now = new Date();
  const current = await reconcileSingleAttemptExpiry({ attempt, now });
  const aqRows = await AssessmentQuestion.find({
    assessmentId: current.assessmentId,
    assessmentVersion: current.assessmentVersion,
  })
    .byTenant(instituteId)
    .select('questionId questionSnapshot.options')
    .lean();
  const aqMap = new Map(aqRows.map((r) => [String(r.questionId), r]));

  const respRows = await AssessmentResponse.find({ attemptId: current._id })
    .byTenant(instituteId)
    .sort({ order: 1 })
    .lean();

  const responses = respRows.map((r) => {
    const aq = aqMap.get(String(r.questionId));
    const payloadCopy = r.responsePayload ? { ...r.responsePayload } : {};
    if (aq && Array.isArray(payloadCopy.selectedOptionIds) && payloadCopy.selectedOptionIds.length > 0) {
      const { forwardMap } = buildOptionMaskMaps({ attemptSeed: current.attemptSeed, questionRow: aq });
      payloadCopy.selectedOptionIds = payloadCopy.selectedOptionIds.map((cid) => forwardMap.get(String(cid)) || cid);
    }
    return {
      questionId: String(r.questionId),
      order: r.order,
      responseStatus: r.responseStatus,
      isAnswered: Boolean(r.isAnswered),
      markedForReview: Boolean(r.markedForReview),
      lockedByReview: Boolean(r.lockedByReview),
      revision: r.revision,
      savedAt: r.savedAt,
      responsePayload: payloadCopy,
    };
  });

  return {
    attemptId: String(current._id),
    status: current.status,
    timer: formatTimerState(current, now),
    summary: {
      totalQuestions: current.totalQuestions,
      answeredCount: current.answeredCount,
      markedForReviewCount: current.markedForReviewCount,
      visitedCount: current.visitedCount,
    },
    responses,
  };
};

const getAttemptStatus = async ({ access, attemptId }) => {
  const instituteId = accessSvc.requireInstituteScope(access);
  const ctx = await accessSvc.resolveAttemptViewerContext(access);
  const attempt = await AssessmentAttempt.findOne({ _id: attemptId }).byTenant(instituteId);
  if (!attempt) throw AppError.notFound('Assessment attempt not found.');

  const assessment = await Assessment.findOne({ _id: attempt.assessmentId }).byTenant(instituteId).select('createdBy batchIds').lean();
  accessSvc.assertActorCanReadAttempt({ access, ctx, attempt, assessment });

  const now = new Date();
  const current = await reconcileSingleAttemptExpiry({ attempt, now });

  return {
    attemptId: String(current._id),
    assessmentId: String(current.assessmentId),
    attemptNumber: current.attemptNumber,
    status: current.status,
    startedAt: current.startedAt,
    expiresAt: current.expiresAt,
    submittedAt: current.submittedAt,
    autoSubmittedAt: current.autoSubmittedAt,
    invalidatedAt: current.invalidatedAt,
    totalQuestions: current.totalQuestions,
    answeredCount: current.answeredCount,
    markedForReviewCount: current.markedForReviewCount,
    visitedCount: current.visitedCount,
    unansweredCount: Math.max(0, Number(current.totalQuestions || 0) - Number(current.answeredCount || 0)),
    timer: formatTimerState(current, now),
  };
};

const listAssessmentAttemptsForStaff = async ({ access, assessmentId, query = {} }) => {
  if (!roleHasPermission(access.role, PERMISSIONS.ASSESSMENT_ATTEMPT_READ) || !accessSvc.STAFF_ROLES.has(access.role)) {
    throw AppError.forbidden('Only authorized faculty and administrators may view all assessment attempts.');
  }
  const instituteId = accessSvc.requireInstituteScope(access);
  const ctx = await accessSvc.resolveAttemptViewerContext(access);
  const assessment = await Assessment.findOne({ _id: assessmentId }).byTenant(instituteId).lean();
  if (!assessment) throw AppError.notFound('Assessment not found.');

  if (access.role === 'BRANCH_ADMIN' && assessment.branchId && !ctx.branchGrants.has(String(assessment.branchId))) {
    throw AppError.notFound('Assessment not found.');
  }
  if (
    access.role === 'TUTOR' &&
    String(assessment.createdBy) !== ctx.userIdStr &&
    !(assessment.batchIds || []).some((b) => ctx.assignedBatchIds.has(String(b)))
  ) {
    throw AppError.notFound('Assessment not found.');
  }

  const filter = { assessmentId: assessment._id };
  if (query.status) filter.status = query.status;

  const page = Math.max(1, Number(query.page) || 1);
  const limit = Math.min(50, Math.max(1, Number(query.limit) || 20));
  const skip = (page - 1) * limit;

  const [total, rows] = await Promise.all([
    AssessmentAttempt.countDocuments(filter).byTenant(instituteId),
    AssessmentAttempt.find(filter)
      .byTenant(instituteId)
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
  ]);

  return {
    items: rows.map((r) => ({
      _id: r._id,
      assessmentId: r.assessmentId,
      studentId: r.studentId,
      attemptNumber: r.attemptNumber,
      status: r.status,
      startedAt: r.startedAt,
      expiresAt: r.expiresAt,
      submittedAt: r.submittedAt,
      answeredCount: r.answeredCount,
      totalQuestions: r.totalQuestions,
    })),
    pagination: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
  };
};

const invalidateAttempt = async ({ access, attemptId, reason }) => {
  if (!roleHasPermission(access.role, PERMISSIONS.ASSESSMENT_ATTEMPT_MANAGE) || !accessSvc.STAFF_ROLES.has(access.role)) {
    throw AppError.forbidden('You do not have permission to invalidate attempts.');
  }
  const instituteId = accessSvc.requireInstituteScope(access);
  const ctx = await accessSvc.resolveAttemptViewerContext(access);
  const attempt = await AssessmentAttempt.findOne({ _id: attemptId }).byTenant(instituteId);
  if (!attempt) throw AppError.notFound('Assessment attempt not found.');

  const assessment = await Assessment.findOne({ _id: attempt.assessmentId }).byTenant(instituteId).select('createdBy batchIds branchId').lean();
  accessSvc.assertActorCanReadAttempt({ access, ctx, attempt, assessment });

  attempt.status = ATTEMPT_STATUSES.INVALIDATED;
  attempt.invalidatedAt = new Date();
  attempt.invalidatedBy = access.userId;
  attempt.invalidationReason = reason;
  attempt.updatedBy = access.userId;
  await attempt.save();

  return attempt;
};

module.exports = {
  SUBMISSION_GRACE_BUFFER_MS,
  TYPE_ADAPTERS,
  hashOptionMask,
  computeServerExpiresAt,
  reconcileSingleAttemptExpiry,
  formatTimerState,
  buildOptionMaskMaps,
  loadAttemptBundle,
  listAvailableAssessments,
  getAssessmentInstructions,
  startOrResumeAttempt,
  getAttemptById,
  resumeEligibleAttempt,
  getResponseState,
  getAttemptStatus,
  listAssessmentAttemptsForStaff,
  invalidateAttempt,
};
