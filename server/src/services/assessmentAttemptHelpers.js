// server/src/services/assessmentAttemptHelpers.js
// Shared delivery-masking, timer reconciliation, validation-row builders, and mutable-attempt guards for Module 30.

const crypto = require('crypto');
const Assessment = require('../models/Assessment');
const AssessmentQuestion = require('../models/AssessmentQuestion');
const AssessmentAttempt = require('../models/AssessmentAttempt');
const { SUBMISSION_POLICIES } = Assessment;
const { ATTEMPT_STATUSES } = AssessmentAttempt;
const { PERMISSIONS, roleHasPermission } = require('../authorization/permissions');
const AppError = require('../utils/AppError');
const accessSvc = require('./assessmentAttemptAccess.service');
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

const reconcileSingleAttemptExpiry = async ({ attempt, now = new Date(), allowGraceBuffer = true }) => {
  if (!attempt || attempt.status !== ATTEMPT_STATUSES.IN_PROGRESS) return attempt;
  const policy = attempt.assessmentSnapshot?.submissionPolicy || SUBMISSION_POLICIES.STRICT_AUTO_SUBMIT;
  const expiresMs = new Date(attempt.expiresAt).getTime();
  const cutoffMs =
    policy === SUBMISSION_POLICIES.GRACE_BUFFER && allowGraceBuffer ? expiresMs + SUBMISSION_GRACE_BUFFER_MS : expiresMs;
  if (now.getTime() <= cutoffMs) return attempt;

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

const buildOptionMaskMaps = ({ attemptSeed, questionRow }) => {
  const snap = questionRow?.questionSnapshot || {};
  const forwardMap = new Map();
  const reverseMap = new Map();

  const opts = Array.isArray(snap.options) ? snap.options : [];
  for (const o of opts) {
    const canonical = String(o.optionId);
    const masked = hashOptionMask(attemptSeed, questionRow.questionId, canonical);
    forwardMap.set(canonical, masked);
    reverseMap.set(masked, canonical);
  }
  return { forwardMap, reverseMap };
};

const buildSyntheticQuestionRow = (aqRow) => {
  const snap = aqRow.questionSnapshot || {};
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
};

const deriveGeneralResponseStatus = ({ isAnswered = false, markedForReview = false, visited = true }) => {
  if (isAnswered && markedForReview) return MCQ_RESPONSE_STATUSES.ANSWERED_AND_MARKED;
  if (isAnswered) return MCQ_RESPONSE_STATUSES.ANSWERED;
  if (markedForReview) return MCQ_RESPONSE_STATUSES.MARKED_FOR_REVIEW;
  if (visited) return MCQ_RESPONSE_STATUSES.UNANSWERED;
  return MCQ_RESPONSE_STATUSES.NOT_VISITED;
};

const formatSavedResponseDto = ({ attemptSeed, aqRow, responseDoc }) => {
  const rawObj = responseDoc?.responsePayload?.toObject ? responseDoc.responsePayload.toObject() : responseDoc?.responsePayload;
  const payloadCopy = rawObj ? { ...rawObj } : {};

  if (aqRow && Array.isArray(payloadCopy.selectedOptionIds) && payloadCopy.selectedOptionIds.length > 0) {
    const { forwardMap } = buildOptionMaskMaps({ attemptSeed, questionRow: aqRow });
    payloadCopy.selectedOptionIds = payloadCopy.selectedOptionIds.map((cid) => forwardMap.get(String(cid)) || cid);
  }

  return {
    questionId: String(responseDoc.questionId),
    order: responseDoc.order,
    responseStatus: responseDoc.responseStatus,
    isAnswered: Boolean(responseDoc.isAnswered),
    markedForReview: Boolean(responseDoc.markedForReview),
    lockedByReview: Boolean(responseDoc.lockedByReview),
    revision: responseDoc.revision || 1,
    clientSaveId: responseDoc.clientSaveId || '',
    savedAt: responseDoc.savedAt,
    timeSpentSeconds: responseDoc.timeSpentSeconds || 0,
    responsePayload: payloadCopy,
  };
};

const loadMutableStudentAttempt = async ({ access, attemptId, requireQuestionId = null }) => {
  if (!roleHasPermission(access.role, PERMISSIONS.ASSESSMENT_ATTEMPT_SAVE)) {
    throw AppError.forbidden('You do not have permission to save assessment responses.');
  }

  const studentCtx = await accessSvc.resolveStudentContext(access, { requireStudentRole: true });
  const { instituteId } = studentCtx;
  const attempt = await AssessmentAttempt.findOne({ _id: attemptId }).byTenant(instituteId);
  accessSvc.assertStudentOwnsActiveAttempt({ access, studentCtx, attempt });

  if (attempt.status !== ATTEMPT_STATUSES.IN_PROGRESS) {
    throw AppError.conflict('This attempt has already been finalized and cannot be modified.', {
      code: 'ATTEMPT_NOT_EDITABLE',
    });
  }

  const now = new Date();
  const submissionPolicy = attempt.assessmentSnapshot?.submissionPolicy || SUBMISSION_POLICIES.STRICT_AUTO_SUBMIT;
  if (now > new Date(attempt.expiresAt)) {
    const graceCutoffMs = new Date(attempt.expiresAt).getTime() + SUBMISSION_GRACE_BUFFER_MS;
    if (submissionPolicy === SUBMISSION_POLICIES.STRICT_AUTO_SUBMIT || now.getTime() > graceCutoffMs) {
      await reconcileSingleAttemptExpiry({ attempt, now });
    }
    throw AppError.conflict('Attempt timer has expired.', { code: 'ATTEMPT_EXPIRED' });
  }

  const orderedItems = attempt.assessmentSnapshot?.orderedItems || [];
  const manifestMap = new Map(orderedItems.map((m) => [String(m.questionId), m]));
  if (requireQuestionId && !manifestMap.has(String(requireQuestionId))) {
    throw AppError.notFound('Question is not part of this attempt.', { code: 'QUESTION_NOT_IN_ATTEMPT' });
  }

  const aqRows = await AssessmentQuestion.find({
    assessmentId: attempt.assessmentId,
    assessmentVersion: attempt.assessmentVersion,
  })
    .byTenant(instituteId)
    .select('+snapshotAnswerKey');
  const aqMap = new Map(aqRows.map((r) => [String(r.questionId), r]));

  if (requireQuestionId && !aqMap.has(String(requireQuestionId))) {
    throw AppError.notFound('Question snapshot not found for this attempt.', { code: 'QUESTION_NOT_IN_ATTEMPT' });
  }

  return { instituteId, studentCtx, attempt, aqMap, manifestMap, now };
};

module.exports = {
  SUBMISSION_GRACE_BUFFER_MS,
  hashOptionMask,
  computeServerExpiresAt,
  reconcileSingleAttemptExpiry,
  formatTimerState,
  buildOptionMaskMaps,
  buildSyntheticQuestionRow,
  deriveGeneralResponseStatus,
  formatSavedResponseDto,
  loadMutableStudentAttempt,
};
