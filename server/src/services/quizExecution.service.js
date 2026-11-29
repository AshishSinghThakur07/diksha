// server/src/services/quizExecution.service.js
// Interactive Quiz Execution Engine: Start/Resume, Shuffling, Option Masking, Autosave,
// Timer Reconciliation, & Module-31 Scoring Integration (Module 32).

const crypto = require('crypto');
const Assessment = require('../models/Assessment');
const QuestionEvaluation = require('../models/QuestionEvaluation');
const Quiz = require('../models/Quiz');
const QuizAttempt = require('../models/QuizAttempt');
const Student = require('../models/Student');
const { QUIZ_SCORING_POLICIES, QUIZ_RESULT_VISIBILITIES } = Quiz;
const { QUIZ_ATTEMPT_STATUSES } = QuizAttempt;
const { NEGATIVE_MARKING_POLICIES, RESULT_RELEASE_POLICIES } = Assessment;
const { PERMISSIONS, roleHasPermission } = require('../authorization/permissions');
const { ROLES } = require('../authorization/roles');
const AppError = require('../utils/AppError');
const { createSeededRng } = require('./mcq/mcqRandomization.service');
const { PARTIAL_MARKING_MODES, PARTIAL_WRONG_PENALTY_MODES, UNANSWERED_POLICIES, roundMarks } = require('./mcq/mcqContracts');
const { sanitizeQuestionForDelivery } = require('./questions/advancedQuestionContracts');
const { buildOptionMaskMaps, buildSyntheticQuestionRow } = require('./assessmentAttemptHelpers');
const { unmaskAndValidateQuestionResponse } = require('./assessmentAttemptResponse.service');
const { evaluateSingleAttemptQuestion } = require('./evaluation/evaluationGrading.service');
const { computeAggregateTotalsFromQuestionEvals } = require('./evaluation/assessmentEvaluation.service');
const quizAccess = require('./quizAccess.service');
const { evaluateStudentQuizEligibility, isAttemptResultReleased } = require('./quiz.service');
const { invalidateStudentAnalyticsCache } = require('./analytics/studentDashboardAnalytics.service');
const { invalidateBatchAnalyticsCache } = require('./analytics/batchDashboardAnalytics.service');

const EXECUTION_GRACE_MS = 5000;
const FINALIZED_QUIZ_ATTEMPT_STATUSES = new Set([QUIZ_ATTEMPT_STATUSES.SUBMITTED, QUIZ_ATTEMPT_STATUSES.AUTO_SUBMITTED]);

const buildQuizPolicySnapshot = (quizOrSnap) => {
  let negativeMarkingPolicy = NEGATIVE_MARKING_POLICIES.DISABLED;
  if (quizOrSnap.scoringPolicy === QUIZ_SCORING_POLICIES.STANDARD) {
    negativeMarkingPolicy = NEGATIVE_MARKING_POLICIES.USE_QUESTION_DEFAULT;
  } else if (quizOrSnap.scoringPolicy === QUIZ_SCORING_POLICIES.CUSTOM_RATIO) {
    negativeMarkingPolicy = NEGATIVE_MARKING_POLICIES.CUSTOM_RATIO;
  }

  return Object.freeze({
    negativeMarkingPolicy,
    customNegativeRatio: Math.min(1, Math.max(0, Number(quizOrSnap.customNegativeRatio ?? 0.25))),
    partialMarkingMode:
      quizOrSnap.partialMarkingEnabled !== false ? PARTIAL_MARKING_MODES.PROPORTIONAL : PARTIAL_MARKING_MODES.NONE,
    partialWrongPenaltyMode: PARTIAL_WRONG_PENALTY_MODES.NEGATIVE_MARKS,
    unansweredPolicy: UNANSWERED_POLICIES.ZERO,
    roundDecimals: 2,
    passingMarks: Math.max(0, Number(quizOrSnap.passingMarks ?? 0)),
    resultReleasePolicy: RESULT_RELEASE_POLICIES.IMMEDIATE,
    policyVersion: 'diksha.quiz.eval.v1',
  });
};

const computeQuizAttemptExpiresAt = ({ quiz, startedAt }) => {
  const endWindowMs = quiz.endsAt ? new Date(quiz.endsAt).getTime() : Infinity;
  if (quiz.durationMinutes) {
    const durMs = Number(quiz.durationMinutes) * 60 * 1000;
    return new Date(Math.min(startedAt.getTime() + durMs, endWindowMs));
  }
  return Number.isFinite(endWindowMs) ? new Date(endWindowMs) : null;
};

const buildOrderedQuestionIds = ({ quiz, attemptSeed }) => {
  const ids = (quiz.questions || []).map((q) => String(q.questionId));
  if (!quiz.randomizeQuestions || ids.length <= 1) return ids;

  const rng = createSeededRng(`${attemptSeed}:quiz_questions`);
  const copy = [...ids];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
};

const formatQuizTimer = (attempt, now = new Date()) => {
  if (!attempt.expiresAt) {
    return {
      serverNow: now.toISOString(),
      startedAt: attempt.startedAt,
      expiresAt: null,
      submittedAt: attempt.submittedAt,
      status: attempt.status,
      remainingSeconds: null,
      isExpired: attempt.status !== QUIZ_ATTEMPT_STATUSES.IN_PROGRESS,
    };
  }
  const expiresMs = new Date(attempt.expiresAt).getTime();
  const remainingSeconds =
    attempt.status === QUIZ_ATTEMPT_STATUSES.IN_PROGRESS ? Math.max(0, Math.floor((expiresMs - now.getTime()) / 1000)) : 0;
  return {
    serverNow: now.toISOString(),
    startedAt: attempt.startedAt,
    expiresAt: attempt.expiresAt,
    submittedAt: attempt.submittedAt,
    status: attempt.status,
    remainingSeconds,
    isExpired: remainingSeconds <= 0 || attempt.status !== QUIZ_ATTEMPT_STATUSES.IN_PROGRESS,
  };
};

const toDeliveredQuizQuestion = ({ attempt, qItem, displayOrder, savedResp }) => {
  const syntheticQ = buildSyntheticQuestionRow(qItem);
  const optSeed = attempt.quizSnapshot?.randomizeOptions
    ? `${attempt.attemptSeed}:opt`
    : `${attempt.attemptSeed}:canonical`;

  const delivered = sanitizeQuestionForDelivery({ question: syntheticQ, seed: optSeed });
  const { forwardMap } = buildOptionMaskMaps({ attemptSeed: attempt.attemptSeed, questionRow: qItem });
  let maskedOptions = delivered.options || [];

  if (maskedOptions.length > 0 && forwardMap.size > 0) {
    if (attempt.quizSnapshot?.randomizeOptions && qItem.questionType !== 'true_false') {
      const rng = createSeededRng(`${attempt.attemptSeed}:qopt:${qItem.questionId}`);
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

  const rawPayload = savedResp?.responsePayload ? { ...savedResp.responsePayload } : {};
  if (Array.isArray(rawPayload.selectedOptionIds) && forwardMap.size > 0) {
    rawPayload.selectedOptionIds = rawPayload.selectedOptionIds.map((cid) => forwardMap.get(String(cid)) || cid);
  }

  return {
    ...delivered,
    questionId: String(qItem.questionId),
    displayOrder,
    marks: qItem.marks,
    negativeMarks: qItem.negativeMarks || 0,
    options: maskedOptions,
    savedState: {
      isAnswered: Boolean(savedResp?.isAnswered),
      flaggedForReview: Boolean(savedResp?.flaggedForReview),
      responsePayload: rawPayload,
      savedAt: savedResp?.savedAt || null,
    },
  };
};

const gradeQuizAttemptWithModule31 = ({ quiz, attempt, responsesList, now = new Date() }) => {
  const policySnapshot = buildQuizPolicySnapshot({
    scoringPolicy: attempt.quizSnapshot?.scoringPolicy || quiz.scoringPolicy,
    customNegativeRatio: attempt.quizSnapshot?.customNegativeRatio ?? quiz.customNegativeRatio,
    partialMarkingEnabled: attempt.quizSnapshot?.partialMarkingEnabled ?? quiz.partialMarkingEnabled,
    passingMarks: attempt.quizSnapshot?.passingMarks ?? quiz.passingMarks,
  });

  const qMap = new Map((quiz.questions || []).map((q) => [String(q.questionId), q]));
  const orderedIds =
    Array.isArray(attempt.quizSnapshot?.orderedQuestionIds) && attempt.quizSnapshot.orderedQuestionIds.length > 0
      ? attempt.quizSnapshot.orderedQuestionIds.map(String)
      : (quiz.questions || []).map((q) => String(q.questionId));
  const respMap = new Map((responsesList || []).map((r) => [String(r.questionId), r]));

  const qEvals = [];
  const breakdown = [];

  orderedIds.forEach((qIdStr, idx) => {
    const qItem = qMap.get(qIdStr);
    if (!qItem) return;
    const saved = respMap.get(qIdStr) || null;
    const result = evaluateSingleAttemptQuestion({
      aqRow: qItem,
      manifestItem: { order: idx + 1, marks: qItem.marks, negativeMarks: qItem.negativeMarks || 0 },
      responseDoc: saved ? { _id: null, responsePayload: saved.responsePayload || {} } : null,
      policySnapshot,
      now,
    });
    qEvals.push(result);

    let studentDisplayResponse = saved?.responsePayload ? { ...saved.responsePayload } : {};
    if (Array.isArray(studentDisplayResponse.selectedOptionIds) && qItem.questionSnapshot?.options) {
      const optTextMap = new Map(qItem.questionSnapshot.options.map((o) => [String(o.optionId), o.text]));
      studentDisplayResponse = {
        ...studentDisplayResponse,
        selectedOptionTexts: studentDisplayResponse.selectedOptionIds.map((id) => optTextMap.get(String(id)) || id),
      };
    }

    breakdown.push({
      questionId: String(qItem.questionId),
      order: idx + 1,
      questionType: qItem.questionType,
      questionText: qItem.questionSnapshot?.questionText || '',
      topic: qItem.questionSnapshot?.topic || '',
      status: result.status,
      isCorrect: result.isCorrect,
      requiresManualReview: result.requiresManualReview,
      awardedMarks: result.awardedMarks,
      maximumMarks: result.maximumMarks,
      negativeMarksApplied: result.negativeMarksApplied,
      explanation: qItem.snapshotExplanation || '',
      evaluationNote: result.evaluationNote || '',
      studentResponse: studentDisplayResponse,
    });
  });

  const totals = computeAggregateTotalsFromQuestionEvals({ qEvals, policySnapshot });

  const scoreSummary = {
    objectiveMarks: totals.objectiveMarks,
    subjectiveMarks: totals.subjectiveMarks,
    awardedMarks: totals.totalMarks,
    maximumMarks: totals.maximumMarks,
    percentage: totals.percentage,
    passed: totals.passed,
    correctCount: totals.correctCount,
    incorrectCount: totals.incorrectCount,
    partialCount: totals.partialCount,
    unansweredCount: totals.unansweredCount,
    negativeMarksDeducted: totals.negativeMarksDeducted,
    pendingManualCount: totals.pendingManualCount,
    policyVersion: policySnapshot.policyVersion,
  };

  return { scoreSummary, questionBreakdown: breakdown };
};

const finalizeAttemptAtomically = async ({
  instituteId,
  quiz,
  attempt,
  targetStatus,
  clientSubmitRequestId = undefined,
  submittedAt = new Date(),
  now = new Date(),
}) => {
  const { scoreSummary, questionBreakdown } = gradeQuizAttemptWithModule31({
    quiz,
    attempt,
    responsesList: attempt.responses || [],
    now,
  });

  const answeredCount = (attempt.responses || []).filter((r) => r.isAnswered).length;
  const markedForReviewCount = (attempt.responses || []).filter((r) => r.flaggedForReview).length;

  const claimed = await QuizAttempt.findOneAndUpdate(
    { _id: attempt._id, status: QUIZ_ATTEMPT_STATUSES.IN_PROGRESS },
    {
      $set: {
        status: targetStatus,
        submittedAt,
        lastActivityAt: now,
        answeredCount,
        markedForReviewCount,
        scoreSummary,
        questionBreakdown,
        evaluatedAt: now,
        ...(clientSubmitRequestId ? { clientSubmitRequestId } : {}),
      },
    },
    { new: true }
  ).byTenant(instituteId);

  const finalDoc = claimed || (await QuizAttempt.findById(attempt._id).byTenant(instituteId));
  if (finalDoc?.studentId) {
    await invalidateStudentAnalyticsCache({ instituteId, studentId: finalDoc.studentId });
    const quizBatchIds = Array.isArray(quiz?.batchIds) ? quiz.batchIds : [];
    if (quizBatchIds.length === 1) {
      await invalidateBatchAnalyticsCache({ instituteId, batchId: quizBatchIds[0] });
    } else if (quizBatchIds.length > 1) {
      await invalidateBatchAnalyticsCache({ instituteId });
    }
  }
  return finalDoc;
};

const formatAttemptOutcomeDto = ({ attempt, quiz, includeStaffDetails = false, now = new Date() }) => {
  const rv = attempt.quizSnapshot?.resultVisibility || quiz.resultVisibility || QUIZ_RESULT_VISIBILITIES.IMMEDIATE_WITH_EXPLANATIONS;
  const released = includeStaffDetails || isAttemptResultReleased({ quiz, now });

  if (!released) {
    return {
      attemptId: String(attempt._id),
      quizId: String(attempt.quizId),
      quizTitle: attempt.quizSnapshot?.title || quiz.title,
      attemptNumber: attempt.attemptNumber,
      status: attempt.status,
      startedAt: attempt.startedAt,
      submittedAt: attempt.submittedAt,
      resultsReleased: false,
      resultVisibility: rv,
      scoreSummary: null,
      questionBreakdown: [],
    };
  }

  let visibleBreakdown = [];
  if (includeStaffDetails) {
    visibleBreakdown = attempt.questionBreakdown || [];
  } else if (
    (rv === QUIZ_RESULT_VISIBILITIES.IMMEDIATE_WITH_EXPLANATIONS || rv === QUIZ_RESULT_VISIBILITIES.AFTER_SUBMIT) &&
    attempt.quizSnapshot?.allowReview !== false
  ) {
    const showExp = Boolean(
      rv === QUIZ_RESULT_VISIBILITIES.IMMEDIATE_WITH_EXPLANATIONS && attempt.quizSnapshot?.showExplanations !== false
    );
    visibleBreakdown = (attempt.questionBreakdown || []).map((row) => ({
      questionId: String(row.questionId),
      order: row.order,
      questionType: row.questionType,
      questionText: row.questionText,
      topic: row.topic,
      status: row.status,
      isCorrect: row.isCorrect,
      requiresManualReview: row.requiresManualReview,
      awardedMarks: row.awardedMarks,
      maximumMarks: row.maximumMarks,
      negativeMarksApplied: row.negativeMarksApplied,
      explanation: showExp ? row.explanation || '' : '',
      evaluationNote: row.evaluationNote || '',
      studentResponse: row.studentResponse || {},
    }));
  }

  return {
    attemptId: String(attempt._id),
    quizId: String(attempt.quizId),
    quizTitle: attempt.quizSnapshot?.title || quiz.title,
    attemptNumber: attempt.attemptNumber,
    status: attempt.status,
    startedAt: attempt.startedAt,
    submittedAt: attempt.submittedAt,
    evaluatedAt: attempt.evaluatedAt,
    resultsReleased: true,
    resultVisibility: rv,
    scoreSummary: attempt.scoreSummary,
    questionBreakdown: visibleBreakdown,
  };
};

const buildDeliveryResponse = ({ attempt, quiz, resumed, now = new Date() }) => {
  const qMap = new Map((quiz.questions || []).map((q) => [String(q.questionId), q]));
  const respMap = new Map((attempt.responses || []).map((r) => [String(r.questionId), r]));
  const orderedIds =
    Array.isArray(attempt.quizSnapshot?.orderedQuestionIds) && attempt.quizSnapshot.orderedQuestionIds.length > 0
      ? attempt.quizSnapshot.orderedQuestionIds.map(String)
      : (quiz.questions || []).map((q) => String(q.questionId));

  const questions = [];
  orderedIds.forEach((qIdStr, idx) => {
    const qItem = qMap.get(qIdStr);
    if (!qItem) return;
    questions.push(
      toDeliveredQuizQuestion({
        attempt,
        qItem,
        displayOrder: idx + 1,
        savedResp: respMap.get(qIdStr) || null,
      })
    );
  });

  return {
    resumed: Boolean(resumed),
    attempt: {
      _id: String(attempt._id),
      quizId: String(attempt.quizId),
      attemptNumber: attempt.attemptNumber,
      status: attempt.status,
      totalQuestions: attempt.totalQuestions,
      answeredCount: attempt.answeredCount,
      markedForReviewCount: attempt.markedForReviewCount,
      quizSnapshot: {
        title: attempt.quizSnapshot?.title,
        quizType: attempt.quizSnapshot?.quizType,
        durationMinutes: attempt.quizSnapshot?.durationMinutes,
        totalMarks: attempt.quizSnapshot?.totalMarks,
        passingMarks: attempt.quizSnapshot?.passingMarks,
        scoringPolicy: attempt.quizSnapshot?.scoringPolicy,
        resultVisibility: attempt.quizSnapshot?.resultVisibility,
      },
    },
    timer: formatQuizTimer(attempt, now),
    questions,
  };
};

const startOrResumeQuizAttempt = async ({ access, quizId, payload = {} }) => {
  if (!roleHasPermission(access.role, PERMISSIONS.QUIZ_ATTEMPT) || access.role !== ROLES.STUDENT) {
    throw AppError.forbidden('Only authenticated students may start quiz attempts.');
  }

  const instituteId = quizAccess.requireInstituteScope(access);
  const ctx = await quizAccess.resolveAttemptViewerContext(access);
  const student = ctx.student;

  const quiz = await Quiz.findOne({ _id: quizId })
    .byTenant(instituteId)
    .select('+questions.snapshotAnswerKey +questions.snapshotExplanation');
  if (!quiz || !quizAccess.isStudentOrParentScopedToQuiz({ access, ctx, quiz })) {
    throw AppError.notFound('Quiz not found.');
  }
  if (!Array.isArray(quiz.questions) || quiz.questions.length === 0) {
    throw AppError.badRequest('Quiz has no configured questions.', { code: 'EMPTY_QUIZ' });
  }

  const now = new Date();
  if (payload.clientStartRequestId) {
    const idem = await QuizAttempt.findOne({
      quizId: quiz._id,
      studentId: student._id,
      clientStartRequestId: payload.clientStartRequestId,
    }).byTenant(instituteId);
    if (idem && idem.status === QUIZ_ATTEMPT_STATUSES.IN_PROGRESS) {
      if (!idem.expiresAt || new Date(idem.expiresAt) > now) {
        return buildDeliveryResponse({ attempt: idem, quiz, resumed: true, now });
      }
    }
  }

  let attempts = await QuizAttempt.find({ quizId: quiz._id, studentId: student._id })
    .byTenant(instituteId)
    .sort({ attemptNumber: -1 });

  const existingActive = attempts.find((a) => a.status === QUIZ_ATTEMPT_STATUSES.IN_PROGRESS);
  if (existingActive) {
    if (!existingActive.expiresAt || new Date(existingActive.expiresAt) > now) {
      return buildDeliveryResponse({ attempt: existingActive, quiz, resumed: true, now });
    }
    await finalizeAttemptAtomically({
      instituteId,
      quiz,
      attempt: existingActive,
      targetStatus: QUIZ_ATTEMPT_STATUSES.AUTO_SUBMITTED,
      submittedAt: existingActive.expiresAt,
      now,
    });
    attempts = await QuizAttempt.find({ quizId: quiz._id, studentId: student._id })
      .byTenant(instituteId)
      .sort({ attemptNumber: -1 });
  }

  const eligibility = evaluateStudentQuizEligibility({ quiz, attempts, now });
  if (!eligibility.canStart) {
    throw AppError.conflict(eligibility.message, { code: eligibility.reasonCode });
  }

  const attemptNumber = (attempts[0]?.attemptNumber || 0) + 1;
  const attemptSeed = crypto.randomBytes(16).toString('hex');
  const orderedQuestionIds = buildOrderedQuestionIds({ quiz, attemptSeed });
  const expiresAt = computeQuizAttemptExpiresAt({ quiz, startedAt: now });

  let created;
  try {
    created = await QuizAttempt.create({
      instituteId,
      branchId: quiz.branchId || student.branchId || null,
      quizId: quiz._id,
      quizVersion: quiz.quizVersion || 1,
      studentId: student._id,
      startedByUserId: access.userId,
      attemptNumber,
      attemptSeed,
      isSelfPractice: Boolean(quiz.isSelfPractice),
      quizSnapshot: {
        title: quiz.title,
        quizType: quiz.quizType,
        durationMinutes: quiz.durationMinutes ?? null,
        totalMarks: quiz.totalMarks,
        passingMarks: quiz.passingMarks || 0,
        scoringPolicy: quiz.scoringPolicy,
        customNegativeRatio: quiz.customNegativeRatio ?? 0.25,
        partialMarkingEnabled: quiz.partialMarkingEnabled !== false,
        resultVisibility: quiz.resultVisibility,
        showExplanations: quiz.showExplanations !== false,
        allowReview: quiz.allowReview !== false,
        randomizeQuestions: Boolean(quiz.randomizeQuestions),
        randomizeOptions: Boolean(quiz.randomizeOptions),
        orderedQuestionIds,
      },
      responses: [],
      startedAt: now,
      expiresAt,
      lastActivityAt: now,
      status: QUIZ_ATTEMPT_STATUSES.IN_PROGRESS,
      totalQuestions: orderedQuestionIds.length,
      answeredCount: 0,
      markedForReviewCount: 0,
      clientStartRequestId: payload.clientStartRequestId || undefined,
      createdBy: access.userId,
      updatedBy: access.userId,
    });
  } catch (err) {
    if (err?.code === 11000) {
      const winner = await QuizAttempt.findOne({
        quizId: quiz._id,
        studentId: student._id,
        status: QUIZ_ATTEMPT_STATUSES.IN_PROGRESS,
      }).byTenant(instituteId);
      if (winner) {
        return buildDeliveryResponse({ attempt: winner, quiz, resumed: true, now });
      }
      throw AppError.conflict('Concurrent attempt creation conflict; please retry.', {
        code: 'QUIZ_ATTEMPT_CONFLICT',
      });
    }
    throw err;
  }

  await Quiz.updateOne(
    { _id: quiz._id },
    { $inc: { attemptCount: 1 }, $set: { snapshotLocked: true } }
  ).byTenant(instituteId);

  return buildDeliveryResponse({ attempt: created, quiz, resumed: false, now });
};

const applyResponseItemsToAttempt = async ({ instituteId, quiz, attempt, items = [], now = new Date() }) => {
  const qMap = new Map((quiz.questions || []).map((q) => [String(q.questionId), q]));
  const orderedSet = new Set((attempt.quizSnapshot?.orderedQuestionIds || []).map(String));
  const respMap = new Map((attempt.responses || []).map((r) => [String(r.questionId), r.toObject ? r.toObject() : { ...r }]));

  for (const item of items) {
    const qIdStr = String(item.questionId);
    const qItem = qMap.get(qIdStr);
    if (!qItem || (orderedSet.size > 0 && !orderedSet.has(qIdStr))) {
      throw AppError.badRequest('Question does not belong to this quiz attempt.', { code: 'INVALID_QUIZ_QUESTION' });
    }

    const { normalizedPayload, isAnswered } = await unmaskAndValidateQuestionResponse({
      attemptSeed: attempt.attemptSeed,
      aqRow: qItem,
      instituteId,
      rawResponse: item.response || {},
    });

    const prev = respMap.get(qIdStr);
    respMap.set(qIdStr, {
      questionId: qItem.questionId,
      questionVersion: qItem.questionVersion,
      questionType: qItem.questionType,
      order: qItem.order,
      responsePayload: normalizedPayload,
      isAnswered,
      flaggedForReview: item.flaggedForReview !== undefined ? Boolean(item.flaggedForReview) : Boolean(prev?.flaggedForReview),
      revision: (prev?.revision || 0) + 1,
      savedAt: now,
    });
  }

  attempt.responses = [...respMap.values()];
  attempt.answeredCount = attempt.responses.filter((r) => r.isAnswered).length;
  attempt.markedForReviewCount = attempt.responses.filter((r) => r.flaggedForReview).length;
  attempt.lastActivityAt = now;
  attempt.updatedBy = attempt.startedByUserId;
};

const saveQuizResponses = async ({ access, quizId, attemptId, payload }) => {
  if (!roleHasPermission(access.role, PERMISSIONS.QUIZ_ATTEMPT) || access.role !== ROLES.STUDENT) {
    throw AppError.forbidden('Only authenticated students may save quiz responses.');
  }

  const instituteId = quizAccess.requireInstituteScope(access);
  const ctx = await quizAccess.resolveAttemptViewerContext(access);
  const attempt = await QuizAttempt.findOne({ _id: attemptId, quizId }).byTenant(instituteId);
  if (!attempt || String(attempt.studentId) !== String(ctx.student?._id)) {
    throw AppError.notFound('Quiz attempt not found.');
  }

  const quiz = await Quiz.findOne({ _id: quizId })
    .byTenant(instituteId)
    .select('+questions.snapshotAnswerKey +questions.snapshotExplanation');
  if (!quiz) throw AppError.notFound('Quiz not found.');

  if (attempt.status !== QUIZ_ATTEMPT_STATUSES.IN_PROGRESS) {
    throw AppError.conflict('Responses cannot be saved after a quiz attempt has been submitted.', {
      code: 'QUIZ_ATTEMPT_ALREADY_SUBMITTED',
    });
  }

  const now = new Date();
  if (attempt.expiresAt && now.getTime() > new Date(attempt.expiresAt).getTime() + EXECUTION_GRACE_MS) {
    await finalizeAttemptAtomically({
      instituteId,
      quiz,
      attempt,
      targetStatus: QUIZ_ATTEMPT_STATUSES.AUTO_SUBMITTED,
      submittedAt: attempt.expiresAt,
      now,
    });
    throw AppError.conflict('Quiz timer expired; attempt has been auto-submitted.', {
      code: 'QUIZ_ATTEMPT_EXPIRED',
    });
  }

  const items = Array.isArray(payload.responses) ? payload.responses : [payload];
  await applyResponseItemsToAttempt({ instituteId, quiz, attempt, items, now });
  await attempt.save();

  return {
    attemptId: String(attempt._id),
    answeredCount: attempt.answeredCount,
    markedForReviewCount: attempt.markedForReviewCount,
    totalQuestions: attempt.totalQuestions,
    timer: formatQuizTimer(attempt, now),
  };
};

const submitQuizAttempt = async ({ access, quizId, attemptId, payload = {} }) => {
  if (!roleHasPermission(access.role, PERMISSIONS.QUIZ_ATTEMPT) || access.role !== ROLES.STUDENT) {
    throw AppError.forbidden('Only authenticated students may submit quiz attempts.');
  }

  const instituteId = quizAccess.requireInstituteScope(access);
  const ctx = await quizAccess.resolveAttemptViewerContext(access);
  const attempt = await QuizAttempt.findOne({ _id: attemptId, quizId }).byTenant(instituteId);
  if (!attempt || String(attempt.studentId) !== String(ctx.student?._id)) {
    throw AppError.notFound('Quiz attempt not found.');
  }

  const quiz = await Quiz.findOne({ _id: quizId })
    .byTenant(instituteId)
    .select('+questions.snapshotAnswerKey +questions.snapshotExplanation');
  if (!quiz) throw AppError.notFound('Quiz not found.');

  const now = new Date();
  if (FINALIZED_QUIZ_ATTEMPT_STATUSES.has(attempt.status)) {
    if (payload.clientSubmitRequestId && attempt.clientSubmitRequestId === payload.clientSubmitRequestId) {
      return {
        deduplicated: true,
        outcome: formatAttemptOutcomeDto({ attempt, quiz, includeStaffDetails: false, now }),
      };
    }
    throw AppError.conflict('This quiz attempt has already been submitted.', {
      code: 'QUIZ_ATTEMPT_ALREADY_SUBMITTED',
    });
  }

  const isPastDeadline = Boolean(attempt.expiresAt && now.getTime() > new Date(attempt.expiresAt).getTime() + EXECUTION_GRACE_MS);

  if (Array.isArray(payload.responses) && payload.responses.length > 0 && !isPastDeadline) {
    await applyResponseItemsToAttempt({ instituteId, quiz, attempt, items: payload.responses, now });
  }

  const targetStatus = isPastDeadline ? QUIZ_ATTEMPT_STATUSES.AUTO_SUBMITTED : QUIZ_ATTEMPT_STATUSES.SUBMITTED;
  const submittedAt = isPastDeadline ? attempt.expiresAt : now;

  const finalized = await finalizeAttemptAtomically({
    instituteId,
    quiz,
    attempt,
    targetStatus,
    clientSubmitRequestId: payload.clientSubmitRequestId,
    submittedAt,
    now,
  });

  return {
    deduplicated: false,
    autoSubmitted: isPastDeadline,
    outcome: formatAttemptOutcomeDto({ attempt: finalized, quiz, includeStaffDetails: false, now }),
  };
};

const getQuizAttemptResult = async ({ access, quizId, attemptId }) => {
  if (!roleHasPermission(access.role, PERMISSIONS.QUIZ_READ)) {
    throw AppError.forbidden('You do not have permission to view quiz results.');
  }

  const instituteId = quizAccess.requireInstituteScope(access);
  const ctx = await quizAccess.resolveAttemptViewerContext(access);
  const attempt = await QuizAttempt.findOne({ _id: attemptId, quizId }).byTenant(instituteId);
  if (!attempt) throw AppError.notFound('Quiz attempt not found.');

  const quiz = await Quiz.findOne({ _id: quizId })
    .byTenant(instituteId)
    .select('+questions.snapshotAnswerKey +questions.snapshotExplanation');
  if (!quiz) throw AppError.notFound('Quiz not found.');

  const isStaff = quizAccess.STAFF_ROLES.has(access.role);
  if (isStaff) {
    if (quiz.isSelfPractice && access.role !== ROLES.INSTITUTE_ADMIN) {
      throw AppError.notFound('Quiz attempt not found.');
    }
    if (!quiz.isSelfPractice) {
      quizAccess.assertStaffCanManageQuiz({ access, ctx, quiz });
    }
  } else if (access.role === ROLES.STUDENT) {
    if (String(attempt.studentId) !== String(ctx.student?._id)) {
      throw AppError.notFound('Quiz attempt not found.');
    }
  } else if (access.role === ROLES.PARENT) {
    if (!ctx.childStudentIds?.has(String(attempt.studentId))) {
      throw AppError.notFound('Quiz attempt not found.');
    }
  } else {
    throw AppError.forbidden('Unauthorized access.');
  }

  const now = new Date();
  let current = attempt;
  if (
    current.status === QUIZ_ATTEMPT_STATUSES.IN_PROGRESS &&
    current.expiresAt &&
    now.getTime() > new Date(current.expiresAt).getTime() + EXECUTION_GRACE_MS
  ) {
    current = await finalizeAttemptAtomically({
      instituteId,
      quiz,
      attempt: current,
      targetStatus: QUIZ_ATTEMPT_STATUSES.AUTO_SUBMITTED,
      submittedAt: current.expiresAt,
      now,
    });
  }

  if (current.status === QUIZ_ATTEMPT_STATUSES.IN_PROGRESS) {
    throw AppError.conflict('Quiz attempt is still in progress; submit before viewing results.', {
      code: 'QUIZ_ATTEMPT_NOT_SUBMITTED',
    });
  }

  // Silence unused import lint while keeping QuestionEvaluation constants synchronized with Module 31
  void QuestionEvaluation;

  return {
    outcome: formatAttemptOutcomeDto({
      attempt: current,
      quiz,
      includeStaffDetails: isStaff,
      now,
    }),
  };
};

const getQuizOverviewForStaff = async ({ access, quizId, query = {} }) => {
  if (!roleHasPermission(access.role, PERMISSIONS.QUIZ_READ) || !quizAccess.STAFF_ROLES.has(access.role)) {
    throw AppError.forbidden('Only authorized faculty and administrators may view quiz analytics.');
  }

  const instituteId = quizAccess.requireInstituteScope(access);
  const ctx = await quizAccess.resolveAttemptViewerContext(access);
  const quiz = await Quiz.findOne({ _id: quizId }).byTenant(instituteId);
  if (!quiz) throw AppError.notFound('Quiz not found.');
  if (quiz.isSelfPractice && access.role !== ROLES.INSTITUTE_ADMIN) {
    throw AppError.notFound('Quiz not found.');
  }
  if (!quiz.isSelfPractice) {
    quizAccess.assertStaffCanManageQuiz({ access, ctx, quiz });
  }

  const allAttempts = await QuizAttempt.find({ quizId: quiz._id })
    .byTenant(instituteId)
    .select('_id studentId attemptNumber status startedAt submittedAt answeredCount totalQuestions scoreSummary questionBreakdown')
    .sort({ submittedAt: -1, createdAt: -1 })
    .lean();

  const completed = allAttempts.filter((a) => FINALIZED_QUIZ_ATTEMPT_STATUSES.has(a.status));
  const inProgressCount = allAttempts.filter((a) => a.status === QUIZ_ATTEMPT_STATUSES.IN_PROGRESS).length;
  const uniqueStudents = new Set(allAttempts.map((a) => String(a.studentId)));

  let scoreSum = 0;
  let pctSum = 0;
  let passCount = 0;
  let highestPercentage = completed.length > 0 ? -Infinity : 0;
  let lowestPercentage = completed.length > 0 ? Infinity : 0;

  const qStatsMap = new Map(
    (quiz.questions || []).map((q, idx) => [
      String(q.questionId),
      {
        questionId: String(q.questionId),
        order: q.order || idx + 1,
        questionType: q.questionType,
        questionText: q.questionSnapshot?.questionText || '',
        topic: q.questionSnapshot?.topic || '',
        maximumMarks: q.marks,
        attemptedCount: 0,
        correctCount: 0,
        incorrectCount: 0,
        partialCount: 0,
        unansweredCount: 0,
        accuracyRate: 0,
      },
    ])
  );

  for (const att of completed) {
    const awarded = Number(att.scoreSummary?.awardedMarks || 0);
    const pct = Number(att.scoreSummary?.percentage || 0);
    scoreSum += awarded;
    pctSum += pct;
    if (att.scoreSummary?.passed) passCount += 1;
    if (pct > highestPercentage) highestPercentage = pct;
    if (pct < lowestPercentage) lowestPercentage = pct;

    for (const row of att.questionBreakdown || []) {
      const bucket = qStatsMap.get(String(row.questionId));
      if (!bucket) continue;
      if (row.status === 'correct') {
        bucket.attemptedCount += 1;
        bucket.correctCount += 1;
      } else if (row.status === 'incorrect') {
        bucket.attemptedCount += 1;
        bucket.incorrectCount += 1;
      } else if (row.status === 'partial') {
        bucket.attemptedCount += 1;
        bucket.partialCount += 1;
      } else {
        bucket.unansweredCount += 1;
      }
    }
  }

  const completedCount = completed.length;
  const questionAnalytics = [...qStatsMap.values()]
    .sort((a, b) => a.order - b.order)
    .map((q) => ({
      ...q,
      accuracyRate: completedCount > 0 ? roundMarks((q.correctCount / completedCount) * 100, 2) : 0,
    }));

  const page = Math.max(1, Number(query.page) || 1);
  const limit = Math.min(100, Math.max(1, Number(query.limit) || 25));
  const skip = (page - 1) * limit;
  const sliced = allAttempts.slice(skip, skip + limit);

  const studentIds = [...new Set(sliced.map((a) => String(a.studentId)))];
  const studentRows =
    studentIds.length > 0
      ? await Student.find({ _id: { $in: studentIds } })
          .byTenant(instituteId)
          .select('_id firstName lastName admissionNumber rollNumber')
          .lean()
      : [];
  const stuMap = new Map(studentRows.map((s) => [String(s._id), s]));

  return {
    quiz: quiz.toSafeJSON({ includeAnswerKey: false }),
    participation: {
      totalAttempts: allAttempts.length,
      completedAttempts: completedCount,
      inProgressAttempts: inProgressCount,
      uniqueStudentsCount: uniqueStudents.size,
      passCount,
      passRate: completedCount > 0 ? roundMarks((passCount / completedCount) * 100, 2) : 0,
      averageScore: completedCount > 0 ? roundMarks(scoreSum / completedCount, 2) : 0,
      averagePercentage: completedCount > 0 ? roundMarks(pctSum / completedCount, 2) : 0,
      highestPercentage: completedCount > 0 ? roundMarks(highestPercentage, 2) : 0,
      lowestPercentage: completedCount > 0 ? roundMarks(lowestPercentage, 2) : 0,
    },
    questionAnalytics,
    attempts: sliced.map((a) => {
      const stu = stuMap.get(String(a.studentId));
      return {
        attemptId: String(a._id),
        studentId: String(a.studentId),
        studentName: stu ? `${stu.firstName || ''} ${stu.lastName || ''}`.trim() : 'Student',
        admissionNumber: stu?.admissionNumber || '',
        attemptNumber: a.attemptNumber,
        status: a.status,
        startedAt: a.startedAt,
        submittedAt: a.submittedAt,
        scoreSummary: a.scoreSummary || null,
      };
    }),
    pagination: {
      page,
      limit,
      total: allAttempts.length,
      totalPages: Math.max(1, Math.ceil(allAttempts.length / limit)),
    },
  };
};

module.exports = {
  buildQuizPolicySnapshot,
  startOrResumeQuizAttempt,
  saveQuizResponses,
  submitQuizAttempt,
  getQuizAttemptResult,
  getQuizOverviewForStaff,
};
