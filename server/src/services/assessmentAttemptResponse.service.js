// server/src/services/assessmentAttemptResponse.service.js
// Idempotent single & batch autosave, revision concurrency, option unmasking, sequential & review-lock enforcement (Module 30).

const Assessment = require('../models/Assessment');
const AssessmentAttempt = require('../models/AssessmentAttempt');
const AssessmentResponse = require('../models/AssessmentResponse');
const File = require('../models/File');
const AppError = require('../utils/AppError');
const { MCQ_RESPONSE_STATUSES } = require('./mcq/mcqContracts');
const { TYPE_ADAPTERS } = require('./questions/advancedQuestionContracts');
const {
  buildOptionMaskMaps,
  buildSyntheticQuestionRow,
  deriveGeneralResponseStatus,
  formatSavedResponseDto,
  formatTimerState,
  loadMutableStudentAttempt,
} = require('./assessmentAttemptHelpers');

const { NAVIGATION_POLICIES, REVIEW_POLICIES } = Assessment;
const { ATTEMPT_STATUSES } = AssessmentAttempt;
const ATTACHMENT_SUPPORT_TYPES = new Set(['short_answer', 'long_answer', 'subjective', 'descriptive']);

const unmaskAndValidateQuestionResponse = async ({ attemptSeed, aqRow, instituteId, rawResponse = {} }) => {
  const candidate = rawResponse && typeof rawResponse === 'object' ? { ...rawResponse } : {};
  const qType = aqRow.questionType;

  if (Array.isArray(candidate.selectedOptionIds)) {
    const { forwardMap, reverseMap } = buildOptionMaskMaps({ attemptSeed, questionRow: aqRow });
    if (forwardMap.size > 0) {
      candidate.selectedOptionIds = candidate.selectedOptionIds.map((rawId) => {
        const mapped = reverseMap.get(String(rawId));
        if (!mapped) {
          throw AppError.badRequest('Selected option does not match delivered attempt options.', {
            code: 'INVALID_OPTION_ID',
          });
        }
        return mapped;
      });
    }
  }

  let safeAttachmentIds = [];
  if (Array.isArray(candidate.attachmentFileIds) && candidate.attachmentFileIds.length > 0) {
    if (!ATTACHMENT_SUPPORT_TYPES.has(qType)) {
      throw AppError.badRequest('File attachments are only supported on subjective/written questions.', {
        code: 'ATTACHMENT_UNSUPPORTED_FOR_TYPE',
      });
    }
    const uniqueIds = [...new Set(candidate.attachmentFileIds.map(String))];
    const ownedCount = await File.countDocuments({
      _id: { $in: uniqueIds },
      status: 'active',
      deletedAt: null,
    }).byTenant(instituteId);
    if (ownedCount !== uniqueIds.length) {
      throw AppError.badRequest('One or more attached files could not be verified in your institute.', {
        code: 'INVALID_ATTACHMENT',
      });
    }
    safeAttachmentIds = uniqueIds;
  }

  const adapter = TYPE_ADAPTERS[qType];
  if (!adapter) {
    throw AppError.badRequest(`Unsupported question type "${qType}".`, { code: 'UNSUPPORTED_QUESTION_TYPE' });
  }

  const syntheticQ = buildSyntheticQuestionRow(aqRow);
  const validated = adapter.validate(syntheticQ, candidate);
  const normalizedPayload = {
    ...(validated.normalizedResponse || {}),
    ...(safeAttachmentIds.length > 0 ? { attachmentFileIds: safeAttachmentIds } : {}),
  };
  delete normalizedPayload.wordCount;

  return {
    normalizedPayload,
    isAnswered: Boolean(validated.isAnswered || safeAttachmentIds.length > 0),
  };
};

const syncAttemptProgressCounters = async ({ instituteId, attempt, currentQuestionIndex, now = new Date() }) => {
  const rows = await AssessmentResponse.find({ attemptId: attempt._id })
    .byTenant(instituteId)
    .select('isAnswered markedForReview responseStatus')
    .lean();

  let answeredCount = 0;
  let markedForReviewCount = 0;
  let visitedCount = 0;
  for (const r of rows) {
    if (r.isAnswered) answeredCount += 1;
    if (r.markedForReview) markedForReviewCount += 1;
    if (r.responseStatus && r.responseStatus !== MCQ_RESPONSE_STATUSES.NOT_VISITED) visitedCount += 1;
  }

  const totalQuestions = Math.max(1, Number(attempt.totalQuestions || 1));
  const setFields = {
    answeredCount,
    markedForReviewCount,
    visitedCount,
    lastActivityAt: now,
  };
  if (currentQuestionIndex !== undefined) {
    setFields.currentQuestionIndex = Math.min(Math.max(0, Number(currentQuestionIndex) || 0), totalQuestions - 1);
  }

  await AssessmentAttempt.updateOne(
    { _id: attempt._id, status: ATTEMPT_STATUSES.IN_PROGRESS },
    { $set: setFields }
  ).byTenant(instituteId);

  return {
    totalQuestions: attempt.totalQuestions,
    answeredCount,
    markedForReviewCount,
    visitedCount,
  };
};

const assertSequentialAccess = ({ attempt, manifestOrder, maxOrderReached }) => {
  if (attempt.assessmentSnapshot?.navigationPolicy !== NAVIGATION_POLICIES.SEQUENTIAL) return;
  const maxAllowed = Math.max(1, maxOrderReached + 1);
  if (manifestOrder > maxAllowed) {
    throw AppError.forbidden('Sequential navigation prohibits skipping ahead past unvisited questions.', {
      code: 'SEQUENTIAL_NAVIGATION_LOCKED',
    });
  }
  if (maxOrderReached >= 1 && manifestOrder < maxOrderReached) {
    throw AppError.forbidden('Sequential navigation prohibits returning to earlier questions.', {
      code: 'SEQUENTIAL_NAVIGATION_LOCKED',
    });
  }
};

const applySingleQuestionUpsert = async ({
  instituteId,
  attempt,
  manifestItem,
  aqRow,
  existingResp,
  input,
  maxOrderReached,
  now = new Date(),
}) => {
  if (attempt.assessmentSnapshot?.reviewPolicy === REVIEW_POLICIES.LOCK_REVIEWED && existingResp?.lockedByReview) {
    throw AppError.forbidden('Reviewed questions are locked by assessment policy and cannot be modified.', {
      code: 'REVIEW_LOCKED',
    });
  }

  assertSequentialAccess({ attempt, manifestOrder: manifestItem.order, maxOrderReached });

  if (input.clientSaveId && existingResp && existingResp.clientSaveId === input.clientSaveId) {
    return {
      status: 'deduplicated',
      doc: existingResp,
      maxOrderReached: Math.max(maxOrderReached, manifestItem.order),
    };
  }

  if (input.expectedRevision !== undefined && existingResp && Number(input.expectedRevision) < Number(existingResp.revision || 1)) {
    return {
      status: 'stale_ignored',
      doc: existingResp,
      maxOrderReached: Math.max(maxOrderReached, manifestItem.order),
    };
  }

  let nextPayload;
  let nextIsAnswered;
  if (input.markVisitedOnly) {
    const prevRaw = existingResp?.responsePayload?.toObject ? existingResp.responsePayload.toObject() : existingResp?.responsePayload;
    nextPayload = prevRaw || {};
    nextIsAnswered = Boolean(existingResp?.isAnswered);
  } else {
    const validated = await unmaskAndValidateQuestionResponse({
      attemptSeed: attempt.attemptSeed,
      aqRow,
      instituteId,
      rawResponse: input.response || {},
    });
    nextPayload = validated.normalizedPayload;
    nextIsAnswered = validated.isAnswered;
  }

  const nextMarked = input.markedForReview !== undefined ? Boolean(input.markedForReview) : Boolean(existingResp?.markedForReview);
  const nextStatus = deriveGeneralResponseStatus({
    isAnswered: nextIsAnswered,
    markedForReview: nextMarked,
    visited: true,
  });
  const nextLocked = Boolean(
    existingResp?.lockedByReview ||
      (nextMarked && attempt.assessmentSnapshot?.reviewPolicy === REVIEW_POLICIES.LOCK_REVIEWED)
  );
  const nextRevision = (existingResp?.revision || 0) + 1;
  const nextTimeSpent = Math.max(existingResp?.timeSpentSeconds || 0, Number(input.timeSpentSeconds || 0));

  const setUpdate = {
    questionVersion: manifestItem.questionVersion,
    questionType: manifestItem.questionType,
    order: manifestItem.order,
    responsePayload: nextPayload,
    responseStatus: nextStatus,
    isAnswered: nextIsAnswered,
    markedForReview: nextMarked,
    lockedByReview: nextLocked,
    revision: nextRevision,
    clientSaveId: input.clientSaveId || existingResp?.clientSaveId || '',
    savedAt: now,
    timeSpentSeconds: nextTimeSpent,
  };

  let savedDoc;
  try {
    savedDoc = await AssessmentResponse.findOneAndUpdate(
      { attemptId: attempt._id, questionId: manifestItem.questionId },
      {
        $set: setUpdate,
        $setOnInsert: {
          instituteId,
          attemptId: attempt._id,
          assessmentId: attempt.assessmentId,
          studentId: attempt.studentId,
          questionId: manifestItem.questionId,
        },
      },
      { upsert: true, new: true, runValidators: true }
    ).byTenant(instituteId);
  } catch (err) {
    if (err && err.code === 11000) {
      savedDoc = await AssessmentResponse.findOneAndUpdate(
        { attemptId: attempt._id, questionId: manifestItem.questionId },
        { $set: setUpdate },
        { new: true, runValidators: true }
      ).byTenant(instituteId);
    } else {
      throw err;
    }
  }

  return {
    status: 'saved',
    doc: savedDoc,
    maxOrderReached: Math.max(maxOrderReached, manifestItem.order),
  };
};

const computeMaxOrderReached = async ({ instituteId, attemptId }) => {
  const visitedRows = await AssessmentResponse.find({
    attemptId,
    responseStatus: { $ne: MCQ_RESPONSE_STATUSES.NOT_VISITED },
  })
    .byTenant(instituteId)
    .select('order')
    .lean();

  return visitedRows.reduce((mx, r) => (r.order > mx ? r.order : mx), 0);
};

const saveQuestionResponse = async ({ access, attemptId, questionId, payload }) => {
  const { instituteId, attempt, aqMap, manifestMap, now } = await loadMutableStudentAttempt({
    access,
    attemptId,
    requireQuestionId: questionId,
  });

  const manifestItem = manifestMap.get(String(questionId));
  const aqRow = aqMap.get(String(questionId));
  const existingResp = await AssessmentResponse.findOne({ attemptId: attempt._id, questionId: manifestItem.questionId })
    .byTenant(instituteId)
    .lean();

  const maxOrderReached =
    attempt.assessmentSnapshot?.navigationPolicy === NAVIGATION_POLICIES.SEQUENTIAL
      ? await computeMaxOrderReached({ instituteId, attemptId: attempt._id })
      : 0;

  const result = await applySingleQuestionUpsert({
    instituteId,
    attempt,
    manifestItem,
    aqRow,
    existingResp,
    input: payload,
    maxOrderReached,
    now,
  });

  const summary = await syncAttemptProgressCounters({
    instituteId,
    attempt,
    currentQuestionIndex: payload.currentQuestionIndex,
    now,
  });

  return {
    saved: result.status !== 'stale_ignored',
    deduplicated: result.status === 'deduplicated',
    staleIgnored: result.status === 'stale_ignored',
    response: formatSavedResponseDto({ attemptSeed: attempt.attemptSeed, aqRow, responseDoc: result.doc }),
    summary,
    timer: formatTimerState(attempt, now),
  };
};

const batchSaveResponses = async ({ access, attemptId, payload }) => {
  const { instituteId, attempt, aqMap, manifestMap, now } = await loadMutableStudentAttempt({
    access,
    attemptId,
  });

  const resolvedItems = payload.items.map((item) => {
    const manifestItem = manifestMap.get(String(item.questionId));
    const aqRow = aqMap.get(String(item.questionId));
    if (!manifestItem || !aqRow) {
      throw AppError.notFound(`Question ${item.questionId} is not part of this attempt.`, {
        code: 'QUESTION_NOT_IN_ATTEMPT',
      });
    }
    return { item, manifestItem, aqRow };
  });

  resolvedItems.sort((a, b) => a.manifestItem.order - b.manifestItem.order);

  const existingRows = await AssessmentResponse.find({
    attemptId: attempt._id,
    questionId: { $in: resolvedItems.map((r) => r.manifestItem.questionId) },
  })
    .byTenant(instituteId)
    .lean();
  const existingMap = new Map(existingRows.map((r) => [String(r.questionId), r]));

  let maxOrderReached =
    attempt.assessmentSnapshot?.navigationPolicy === NAVIGATION_POLICIES.SEQUENTIAL
      ? await computeMaxOrderReached({ instituteId, attemptId: attempt._id })
      : 0;

  const results = [];
  for (const entry of resolvedItems) {
    const qKey = String(entry.manifestItem.questionId);
    const out = await applySingleQuestionUpsert({
      instituteId,
      attempt,
      manifestItem: entry.manifestItem,
      aqRow: entry.aqRow,
      existingResp: existingMap.get(qKey) || null,
      input: entry.item,
      maxOrderReached,
      now,
    });
    maxOrderReached = out.maxOrderReached;
    existingMap.set(qKey, out.doc);
    results.push({
      questionId: qKey,
      saved: out.status !== 'stale_ignored',
      deduplicated: out.status === 'deduplicated',
      staleIgnored: out.status === 'stale_ignored',
      response: formatSavedResponseDto({ attemptSeed: attempt.attemptSeed, aqRow: entry.aqRow, responseDoc: out.doc }),
    });
  }

  const summary = await syncAttemptProgressCounters({
    instituteId,
    attempt,
    currentQuestionIndex: payload.currentQuestionIndex,
    now,
  });

  return {
    results,
    summary,
    timer: formatTimerState(attempt, now),
  };
};

const markQuestionForReview = async ({ access, attemptId, questionId, markedForReview }) => {
  const { instituteId, attempt, aqMap, manifestMap, now } = await loadMutableStudentAttempt({
    access,
    attemptId,
    requireQuestionId: questionId,
  });

  const manifestItem = manifestMap.get(String(questionId));
  const aqRow = aqMap.get(String(questionId));
  const existingResp = await AssessmentResponse.findOne({ attemptId: attempt._id, questionId: manifestItem.questionId })
    .byTenant(instituteId)
    .lean();

  if (attempt.assessmentSnapshot?.reviewPolicy === REVIEW_POLICIES.LOCK_REVIEWED && existingResp?.lockedByReview) {
    throw AppError.forbidden('Reviewed questions are locked by assessment policy and cannot be modified.', {
      code: 'REVIEW_LOCKED',
    });
  }

  if (attempt.assessmentSnapshot?.navigationPolicy === NAVIGATION_POLICIES.SEQUENTIAL) {
    const maxOrderReached = await computeMaxOrderReached({ instituteId, attemptId: attempt._id });
    assertSequentialAccess({ attempt, manifestOrder: manifestItem.order, maxOrderReached });
  }

  const nextMarked = Boolean(markedForReview);
  const isAnswered = Boolean(existingResp?.isAnswered);
  const nextStatus = deriveGeneralResponseStatus({
    isAnswered,
    markedForReview: nextMarked,
    visited: true,
  });
  const nextLocked = Boolean(
    existingResp?.lockedByReview ||
      (nextMarked && attempt.assessmentSnapshot?.reviewPolicy === REVIEW_POLICIES.LOCK_REVIEWED)
  );
  const nextRevision = (existingResp?.revision || 0) + 1;

  const savedDoc = await AssessmentResponse.findOneAndUpdate(
    { attemptId: attempt._id, questionId: manifestItem.questionId },
    {
      $set: {
        questionVersion: manifestItem.questionVersion,
        questionType: manifestItem.questionType,
        order: manifestItem.order,
        markedForReview: nextMarked,
        lockedByReview: nextLocked,
        responseStatus: nextStatus,
        revision: nextRevision,
        savedAt: now,
      },
      $setOnInsert: {
        instituteId,
        attemptId: attempt._id,
        assessmentId: attempt.assessmentId,
        studentId: attempt.studentId,
        questionId: manifestItem.questionId,
        responsePayload: {},
        isAnswered: false,
      },
    },
    { upsert: true, new: true, runValidators: true }
  ).byTenant(instituteId);

  const summary = await syncAttemptProgressCounters({ instituteId, attempt, now });

  return {
    response: formatSavedResponseDto({ attemptSeed: attempt.attemptSeed, aqRow, responseDoc: savedDoc }),
    summary,
    timer: formatTimerState(attempt, now),
  };
};

module.exports = {
  syncAttemptProgressCounters,
  saveQuestionResponse,
  batchSaveResponses,
  markQuestionForReview,
};
