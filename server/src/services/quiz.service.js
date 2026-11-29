// server/src/services/quiz.service.js
// Quiz Builder CRUD, Lifecycle, Discovery & Reuse Adapter Service (Module 32).

const Quiz = require('../models/Quiz');
const QuizAttempt = require('../models/QuizAttempt');
const {
  QUIZ_STATUSES,
  QUIZ_VISIBILITIES,
  QUIZ_SCORING_POLICIES,
  QUIZ_RESULT_VISIBILITIES,
} = Quiz;
const { PERMISSIONS, roleHasPermission } = require('../authorization/permissions');
const { ROLES } = require('../authorization/roles');
const AppError = require('../utils/AppError');
const { roundMarks } = require('./mcq/mcqContracts');
const quizAccess = require('./quizAccess.service');
const { onQuizPublished, onQuizClosed } = require('./quizHooks.service');

const resolveInitialQuizStatus = ({ startsAt, endsAt, now = new Date() }) => {
  if (endsAt && new Date(endsAt) <= now) return QUIZ_STATUSES.CLOSED;
  if (startsAt && new Date(startsAt) <= now) return QUIZ_STATUSES.ACTIVE;
  if (startsAt && new Date(startsAt) > now) return QUIZ_STATUSES.PUBLISHED;
  return QUIZ_STATUSES.ACTIVE;
};

const computeQuizTotalsFromQuestions = (quiz) => {
  const items = Array.isArray(quiz.questions) ? quiz.questions : [];
  let sum = 0;
  for (const q of items) {
    sum += Number(q.marks || 0);
  }
  quiz.questionCount = items.length;
  quiz.totalMarks = roundMarks(sum, 2);
  if (quiz.passingMarks > quiz.totalMarks) {
    quiz.passingMarks = quiz.totalMarks;
  }
};

const createQuiz = async ({ access, payload }) => {
  if (!roleHasPermission(access.role, PERMISSIONS.QUIZ_CREATE) || !quizAccess.STAFF_ROLES.has(access.role)) {
    throw AppError.forbidden('Only authorized faculty and administrators may create quizzes.');
  }

  const instituteId = quizAccess.requireInstituteScope(access);
  const ctx = await quizAccess.resolveAttemptViewerContext(access);

  const branchId =
    payload.branchId ||
    (access.role === ROLES.BRANCH_ADMIN ? [...ctx.branchGrants][0] || null : null);

  quizAccess.assertStaffCanManageQuiz({
    access,
    ctx,
    quiz: null,
    targetBranchId: branchId,
    targetBatchIds: payload.batchIds,
  });

  await quizAccess.assertQuizReferencesBelongToInstitute({ instituteId, payload });

  const quiz = await Quiz.create({
    instituteId,
    branchId,
    academicSessionId: payload.academicSessionId || null,
    courseId: payload.courseId || null,
    subjectId: payload.subjectId || null,
    chapterNumbers: [...new Set(payload.chapterNumbers || [])],
    topics: [...new Set((payload.topics || []).map((t) => String(t).trim()).filter(Boolean))],
    title: payload.title,
    description: payload.description || '',
    instructions: payload.instructions || '',
    quizType: payload.quizType || 'practice',
    isSelfPractice: false,
    visibility: payload.visibility || QUIZ_VISIBILITIES.BATCH_RESTRICTED,
    batchIds: payload.batchIds || [],
    durationMinutes: payload.durationMinutes ?? null,
    attemptLimit: payload.attemptLimit ?? 0,
    passingMarks: payload.passingMarks ?? 0,
    randomizeQuestions: Boolean(payload.randomizeQuestions),
    randomizeOptions: payload.randomizeOptions !== undefined ? Boolean(payload.randomizeOptions) : true,
    scoringPolicy: payload.scoringPolicy || QUIZ_SCORING_POLICIES.NO_NEGATIVE,
    customNegativeRatio: payload.customNegativeRatio ?? 0.25,
    partialMarkingEnabled: payload.partialMarkingEnabled !== undefined ? Boolean(payload.partialMarkingEnabled) : true,
    startsAt: payload.startsAt ? new Date(payload.startsAt) : null,
    endsAt: payload.endsAt ? new Date(payload.endsAt) : null,
    scheduledPublishAt: payload.scheduledPublishAt ? new Date(payload.scheduledPublishAt) : null,
    resultVisibility: payload.resultVisibility,
    showExplanations: payload.showExplanations !== undefined ? Boolean(payload.showExplanations) : true,
    allowReview: payload.allowReview !== undefined ? Boolean(payload.allowReview) : true,
    status: QUIZ_STATUSES.DRAFT,
    createdBy: access.userId,
    updatedBy: access.userId,
  });

  return quiz.toSafeJSON({ includeAnswerKey: true });
};

const listQuizzes = async ({ access, query = {} }) => {
  if (!roleHasPermission(access.role, PERMISSIONS.QUIZ_READ)) {
    throw AppError.forbidden('You do not have permission to view quizzes.');
  }

  const instituteId = quizAccess.requireInstituteScope(access);
  const ctx = await quizAccess.resolveAttemptViewerContext(access);
  const isStaff = quizAccess.STAFF_ROLES.has(access.role);

  const filter = {};
  if (query.quizType) filter.quizType = query.quizType;
  if (query.subjectId) filter.subjectId = query.subjectId;
  if (query.batchId) filter.batchIds = query.batchId;
  if (query.search) {
    const escaped = String(query.search).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    filter.$or = [{ title: { $regex: escaped, $options: 'i' } }, { topics: { $regex: escaped, $options: 'i' } }];
  }

  if (isStaff) {
    filter.status = query.status || { $ne: QUIZ_STATUSES.ARCHIVED };
    filter.isSelfPractice = false;
    if (access.role === ROLES.BRANCH_ADMIN) {
      filter.$and = [
        { $or: [{ branchId: { $in: [...ctx.branchGrants] } }, { branchId: null, createdBy: access.userId }] },
      ];
    } else if (access.role === ROLES.TUTOR) {
      filter.$and = [
        { $or: [{ createdBy: access.userId }, { batchIds: { $in: [...ctx.assignedBatchIds] } }] },
      ];
    }
  } else {
    // Student or Parent discovery
    const studentCtx =
      access.role === ROLES.STUDENT ? await quizAccess.resolveStudentContext(access, { requireStudentRole: true }) : null;

    if (query.selfPracticeOnly && studentCtx) {
      filter.isSelfPractice = true;
      filter.ownerStudentId = studentCtx.student._id;
    } else {
      const orScopes = [{ visibility: QUIZ_VISIBILITIES.INSTITUTE_WIDE, isSelfPractice: false }];
      if (studentCtx) {
        if (studentCtx.enrolledBatchIds.size > 0) {
          orScopes.push({ batchIds: { $in: [...studentCtx.enrolledBatchIds] }, isSelfPractice: false });
        }
        if (studentCtx.student.branchId) {
          orScopes.push({ visibility: QUIZ_VISIBILITIES.BRANCH_WIDE, branchId: studentCtx.student.branchId, isSelfPractice: false });
        }
        orScopes.push({ isSelfPractice: true, ownerStudentId: studentCtx.student._id });
      }
      filter.$and = [{ $or: orScopes }];
      filter.status = query.status && quizAccess.VISIBLE_STUDENT_QUIZ_STATUSES.has(query.status)
        ? query.status
        : { $in: [...quizAccess.VISIBLE_STUDENT_QUIZ_STATUSES] };
    }
  }

  const page = Math.max(1, Number(query.page) || 1);
  const limit = Math.min(50, Math.max(1, Number(query.limit) || 20));
  const skip = (page - 1) * limit;

  const [total, docs] = await Promise.all([
    Quiz.countDocuments(filter).byTenant(instituteId),
    Quiz.find(filter).byTenant(instituteId).sort({ updatedAt: -1 }).skip(skip).limit(limit),
  ]);

  const attemptCountsMap = new Map();
  const activeAttemptMap = new Map();
  if (access.role === ROLES.STUDENT && docs.length > 0) {
    const stuCtx = await quizAccess.resolveStudentContext(access, { requireStudentRole: true });
    const attRows = await QuizAttempt.find({
      quizId: { $in: docs.map((d) => d._id) },
      studentId: stuCtx.student._id,
    })
      .byTenant(instituteId)
      .select('quizId status attemptNumber scoreSummary submittedAt')
      .lean();

    for (const a of attRows) {
      const qk = String(a.quizId);
      attemptCountsMap.set(qk, (attemptCountsMap.get(qk) || 0) + 1);
      if (a.status === 'in_progress') activeAttemptMap.set(qk, String(a._id));
    }
  }

  return {
    items: docs.map((d) => {
      const safe = d.toSafeJSON({ includeAnswerKey: false });
      const qk = String(d._id);
      return {
        ...safe,
        ...(access.role === ROLES.STUDENT
          ? {
              attemptsUsed: attemptCountsMap.get(qk) || 0,
              activeAttemptId: activeAttemptMap.get(qk) || null,
            }
          : {}),
      };
    }),
    pagination: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
  };
};

const getQuizById = async ({ access, quizId, includeAnswerKey = false }) => {
  if (!roleHasPermission(access.role, PERMISSIONS.QUIZ_READ)) {
    throw AppError.forbidden('You do not have permission to view quizzes.');
  }
  const instituteId = quizAccess.requireInstituteScope(access);
  const ctx = await quizAccess.resolveAttemptViewerContext(access);
  const isStaff = quizAccess.STAFF_ROLES.has(access.role);

  const allowKey = Boolean(isStaff && includeAnswerKey);
  const query = Quiz.findOne({ _id: quizId }).byTenant(instituteId);
  if (allowKey) {
    query.select('+questions.snapshotAnswerKey +questions.snapshotExplanation');
  }
  const quiz = await query;
  if (!quiz) throw AppError.notFound('Quiz not found.');

  if (isStaff) {
    if (quiz.isSelfPractice && access.role !== ROLES.INSTITUTE_ADMIN) {
      throw AppError.notFound('Quiz not found.');
    }
    if (!quiz.isSelfPractice) {
      quizAccess.assertStaffCanManageQuiz({ access, ctx, quiz });
    }
    return { quiz: quiz.toSafeJSON({ includeAnswerKey: allowKey }) };
  }

  // Student or Parent
  if (access.role === ROLES.STUDENT) {
    const stuCtx = await quizAccess.resolveStudentContext(access, { requireStudentRole: true });
    ctx.enrolledBatchIds = stuCtx.enrolledBatchIds;
  }
  if (!quizAccess.isStudentOrParentScopedToQuiz({ access, ctx, quiz })) {
    throw AppError.notFound('Quiz not found.');
  }

  return { quiz: quiz.toSafeJSON({ includeAnswerKey: false }) };
};

const updateQuiz = async ({ access, quizId, payload }) => {
  if (!roleHasPermission(access.role, PERMISSIONS.QUIZ_UPDATE) || !quizAccess.STAFF_ROLES.has(access.role)) {
    throw AppError.forbidden('You do not have permission to update quizzes.');
  }
  const instituteId = quizAccess.requireInstituteScope(access);
  const ctx = await quizAccess.resolveAttemptViewerContext(access);
  const quiz = await Quiz.findOne({ _id: quizId }).byTenant(instituteId);
  if (!quiz || quiz.isSelfPractice) throw AppError.notFound('Quiz not found.');

  quizAccess.assertStaffCanManageQuiz({
    access,
    ctx,
    quiz,
    targetBatchIds: payload.batchIds,
  });

  if (quiz.status === QUIZ_STATUSES.ARCHIVED) {
    throw AppError.conflict('Archived quizzes cannot be modified.');
  }
  if (quiz.snapshotLocked && (payload.scoringPolicy !== undefined || payload.durationMinutes !== undefined)) {
    throw AppError.conflict('Scoring policy and timing cannot be altered once attempts have started.', {
      code: 'QUIZ_SNAPSHOT_LOCKED',
    });
  }

  await quizAccess.assertQuizReferencesBelongToInstitute({ instituteId, payload });

  const fields = [
    'title',
    'description',
    'instructions',
    'quizType',
    'subjectId',
    'courseId',
    'chapterNumbers',
    'topics',
    'visibility',
    'batchIds',
    'durationMinutes',
    'attemptLimit',
    'passingMarks',
    'randomizeQuestions',
    'randomizeOptions',
    'scoringPolicy',
    'customNegativeRatio',
    'partialMarkingEnabled',
    'resultVisibility',
    'showExplanations',
    'allowReview',
  ];
  for (const key of fields) {
    if (payload[key] !== undefined) quiz[key] = payload[key];
  }
  if (payload.startsAt !== undefined) quiz.startsAt = payload.startsAt ? new Date(payload.startsAt) : null;
  if (payload.endsAt !== undefined) quiz.endsAt = payload.endsAt ? new Date(payload.endsAt) : null;
  quiz.updatedBy = access.userId;

  await quiz.save();
  return quiz.toSafeJSON({ includeAnswerKey: true });
};

const publishQuiz = async ({ access, quizId }) => {
  if (!roleHasPermission(access.role, PERMISSIONS.QUIZ_PUBLISH) || !quizAccess.STAFF_ROLES.has(access.role)) {
    throw AppError.forbidden('You do not have permission to publish quizzes.');
  }
  const instituteId = quizAccess.requireInstituteScope(access);
  const ctx = await quizAccess.resolveAttemptViewerContext(access);
  const quiz = await Quiz.findOne({ _id: quizId }).byTenant(instituteId);
  if (!quiz || quiz.isSelfPractice) throw AppError.notFound('Quiz not found.');

  quizAccess.assertStaffCanManageQuiz({ access, ctx, quiz });

  if (quiz.status === QUIZ_STATUSES.ARCHIVED) {
    throw AppError.conflict('Archived quizzes cannot be published.');
  }
  if (!Array.isArray(quiz.questions) || quiz.questions.length === 0) {
    throw AppError.badRequest('Quiz must have at least one question before publishing.', {
      code: 'EMPTY_QUIZ',
    });
  }
  if (quiz.visibility === QUIZ_VISIBILITIES.BATCH_RESTRICTED && (!quiz.batchIds || quiz.batchIds.length === 0)) {
    throw AppError.badRequest('Batch-restricted quizzes require at least one assigned batch.', {
      code: 'QUIZ_BATCHES_REQUIRED',
    });
  }

  computeQuizTotalsFromQuestions(quiz);
  const now = new Date();
  quiz.status = resolveInitialQuizStatus({ startsAt: quiz.startsAt, endsAt: quiz.endsAt, now });
  quiz.publishedAt = quiz.publishedAt || now;
  quiz.snapshotLocked = true;
  quiz.updatedBy = access.userId;
  await quiz.save();

  await onQuizPublished(quiz);

  return quiz.toSafeJSON({ includeAnswerKey: false });
};

const closeQuiz = async ({ access, quizId }) => {
  if (!roleHasPermission(access.role, PERMISSIONS.QUIZ_PUBLISH) || !quizAccess.STAFF_ROLES.has(access.role)) {
    throw AppError.forbidden('You do not have permission to close quizzes.');
  }
  const instituteId = quizAccess.requireInstituteScope(access);
  const ctx = await quizAccess.resolveAttemptViewerContext(access);
  const quiz = await Quiz.findOne({ _id: quizId }).byTenant(instituteId);
  if (!quiz || quiz.isSelfPractice) throw AppError.notFound('Quiz not found.');

  quizAccess.assertStaffCanManageQuiz({ access, ctx, quiz });
  quiz.status = QUIZ_STATUSES.CLOSED;
  quiz.closedAt = new Date();
  quiz.updatedBy = access.userId;
  await quiz.save();

  await onQuizClosed(quiz);

  return quiz.toSafeJSON({ includeAnswerKey: false });
};

const archiveQuiz = async ({ access, quizId }) => {
  if (!roleHasPermission(access.role, PERMISSIONS.QUIZ_ARCHIVE) || !quizAccess.STAFF_ROLES.has(access.role)) {
    throw AppError.forbidden('You do not have permission to archive quizzes.');
  }
  const instituteId = quizAccess.requireInstituteScope(access);
  const ctx = await quizAccess.resolveAttemptViewerContext(access);
  const quiz = await Quiz.findOne({ _id: quizId }).byTenant(instituteId);
  if (!quiz || quiz.isSelfPractice) throw AppError.notFound('Quiz not found.');

  quizAccess.assertStaffCanManageQuiz({ access, ctx, quiz });
  quiz.status = QUIZ_STATUSES.ARCHIVED;
  quiz.archivedAt = new Date();
  quiz.updatedBy = access.userId;
  await quiz.save();

  return quiz.toSafeJSON({ includeAnswerKey: false });
};

const stripQuestionsForDiscovery = (quiz) => {
  const obj = typeof quiz.toSafeJSON === 'function' ? quiz.toSafeJSON({ includeAnswerKey: false }) : { ...quiz };
  delete obj.questions;
  return obj;
};

const evaluateStudentQuizEligibility = ({ quiz, attempts = [], now = new Date() }) => {
  const activeAttempt = attempts.find(
    (a) => a.status === 'in_progress' && (!a.expiresAt || new Date(a.expiresAt) > now)
  );
  const attemptsUsed = attempts.length;
  const attemptLimit = Number(quiz.attemptLimit || 0);
  const attemptsRemaining = attemptLimit > 0 ? Math.max(0, attemptLimit - attemptsUsed) : null;

  if (activeAttempt) {
    return {
      canStart: false,
      canResume: true,
      reasonCode: 'RESUME_ACTIVE',
      message: 'You have an active quiz attempt in progress.',
      attemptsUsed,
      attemptLimit,
      attemptsRemaining,
      activeAttemptId: String(activeAttempt._id),
    };
  }

  const nowMs = now.getTime();
  if (quiz.status === QUIZ_STATUSES.CLOSED || (quiz.endsAt && new Date(quiz.endsAt).getTime() <= nowMs)) {
    return {
      canStart: false,
      canResume: false,
      reasonCode: 'QUIZ_CLOSED',
      message: 'This quiz window has ended.',
      attemptsUsed,
      attemptLimit,
      attemptsRemaining,
      activeAttemptId: null,
    };
  }

  if (quiz.startsAt && new Date(quiz.startsAt).getTime() > nowMs) {
    return {
      canStart: false,
      canResume: false,
      reasonCode: 'QUIZ_NOT_STARTED',
      message: `This quiz opens at ${new Date(quiz.startsAt).toISOString()}.`,
      attemptsUsed,
      attemptLimit,
      attemptsRemaining,
      activeAttemptId: null,
    };
  }

  if (attemptLimit > 0 && attemptsUsed >= attemptLimit) {
    return {
      canStart: false,
      canResume: false,
      reasonCode: 'ATTEMPT_LIMIT_REACHED',
      message: `Maximum attempt limit (${attemptLimit}) reached.`,
      attemptsUsed,
      attemptLimit,
      attemptsRemaining: 0,
      activeAttemptId: null,
    };
  }

  return {
    canStart: true,
    canResume: false,
    reasonCode: 'ELIGIBLE',
    message: 'Ready to start.',
    attemptsUsed,
    attemptLimit,
    attemptsRemaining,
    activeAttemptId: null,
  };
};

const isAttemptResultReleased = ({ quiz, now = new Date() }) => {
  const rv = quiz.resultVisibility || QUIZ_RESULT_VISIBILITIES.IMMEDIATE_WITH_EXPLANATIONS;
  if (rv === QUIZ_RESULT_VISIBILITIES.HIDDEN) return false;
  if (rv === QUIZ_RESULT_VISIBILITIES.AFTER_CLOSE) {
    return quiz.status === QUIZ_STATUSES.CLOSED || (quiz.endsAt && new Date(quiz.endsAt) <= now);
  }
  return true;
};

const redactAttemptSummaryForStudent = ({ attempt, quiz, now = new Date() }) => {
  const isFinalized = attempt.status === 'submitted' || attempt.status === 'auto_submitted';
  const released = isFinalized && isAttemptResultReleased({ quiz, now });
  return {
    _id: String(attempt._id),
    attemptNumber: attempt.attemptNumber,
    status: attempt.status,
    startedAt: attempt.startedAt,
    expiresAt: attempt.expiresAt,
    submittedAt: attempt.submittedAt,
    answeredCount: attempt.answeredCount,
    totalQuestions: attempt.totalQuestions,
    resultsReleased: released,
    scoreSummary: released ? attempt.scoreSummary : null,
  };
};

const resolveStudentOrParentScope = async ({ access, requestedStudentId = null }) => {
  if (access.role !== ROLES.STUDENT && access.role !== ROLES.PARENT) {
    throw AppError.forbidden('Student or parent quiz discovery is only available to students and parents.');
  }
  const instituteId = quizAccess.requireInstituteScope(access);
  const ctx = await quizAccess.resolveAttemptViewerContext(access);

  if (access.role === ROLES.STUDENT) {
    return { instituteId, ctx, student: ctx.student, enrolledBatchIds: ctx.enrolledBatchIds };
  }

  const childScope = await quizAccess.resolveParentTargetStudentScope({
    instituteId,
    ctx,
    requestedStudentId,
  });
  if (!childScope) {
    return { instituteId, ctx, student: null, enrolledBatchIds: new Set() };
  }

  ctx.targetChildStudent = childScope.student;
  ctx.enrolledBatchIds = childScope.enrolledBatchIds;
  return { instituteId, ctx, student: childScope.student, enrolledBatchIds: childScope.enrolledBatchIds };
};

const buildStudentDiscoveryScopeOrs = ({ student, enrolledBatchIds }) => {
  const orScopes = [{ visibility: QUIZ_VISIBILITIES.INSTITUTE_WIDE, isSelfPractice: false }];
  if (student) {
    if (enrolledBatchIds.size > 0) {
      orScopes.push({ batchIds: { $in: [...enrolledBatchIds] }, isSelfPractice: false });
    }
    if (student.branchId) {
      orScopes.push({
        visibility: QUIZ_VISIBILITIES.BRANCH_WIDE,
        branchId: student.branchId,
        isSelfPractice: false,
      });
    }
    orScopes.push({ isSelfPractice: true, ownerStudentId: student._id });
  }
  return orScopes;
};

const listAvailableQuizzesForStudent = async ({ access, query = {} }) => {
  if (!roleHasPermission(access.role, PERMISSIONS.QUIZ_READ)) {
    throw AppError.forbidden('You do not have permission to discover quizzes.');
  }

  const { instituteId, student, enrolledBatchIds } = await resolveStudentOrParentScope({
    access,
    requestedStudentId: query.studentId || null,
  });

  if (!student) {
    return {
      items: [],
      pagination: { page: 1, limit: 20, total: 0, totalPages: 1 },
    };
  }

  const filter = {};
  if (query.quizType) filter.quizType = query.quizType;
  if (query.subjectId) filter.subjectId = query.subjectId;
  if (query.search) {
    const escaped = String(query.search).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    filter.$or = [{ title: { $regex: escaped, $options: 'i' } }, { topics: { $regex: escaped, $options: 'i' } }];
  }

  if (query.selfPracticeOnly) {
    filter.isSelfPractice = true;
    filter.ownerStudentId = student._id;
    filter.status = { $in: [...quizAccess.VISIBLE_STUDENT_QUIZ_STATUSES] };
  } else {
    filter.$and = [{ $or: buildStudentDiscoveryScopeOrs({ student, enrolledBatchIds }) }];
    filter.status =
      query.status && quizAccess.VISIBLE_STUDENT_QUIZ_STATUSES.has(query.status)
        ? query.status
        : { $in: [...quizAccess.VISIBLE_STUDENT_QUIZ_STATUSES] };
  }

  const page = Math.max(1, Number(query.page) || 1);
  const limit = Math.min(50, Math.max(1, Number(query.limit) || 20));
  const skip = (page - 1) * limit;

  const [total, docs] = await Promise.all([
    Quiz.countDocuments(filter).byTenant(instituteId),
    Quiz.find(filter).byTenant(instituteId).sort({ updatedAt: -1 }).skip(skip).limit(limit),
  ]);

  const attemptsByQuizId = new Map();
  if (docs.length > 0) {
    const attRows = await QuizAttempt.find({
      quizId: { $in: docs.map((d) => d._id) },
      studentId: student._id,
    })
      .byTenant(instituteId)
      .select('_id quizId status attemptNumber startedAt expiresAt submittedAt answeredCount totalQuestions scoreSummary')
      .sort({ attemptNumber: -1 })
      .lean();
    for (const row of attRows) {
      const k = String(row.quizId);
      if (!attemptsByQuizId.has(k)) attemptsByQuizId.set(k, []);
      attemptsByQuizId.get(k).push(row);
    }
  }

  const now = new Date();
  const items = docs.map((quiz) => {
    const qAtts = attemptsByQuizId.get(String(quiz._id)) || [];
    const eligibility = evaluateStudentQuizEligibility({ quiz, attempts: qAtts, now });
    const releasedBest = qAtts
      .filter((a) => (a.status === 'submitted' || a.status === 'auto_submitted') && isAttemptResultReleased({ quiz, now }))
      .reduce((best, cur) => (!best || (cur.scoreSummary?.percentage || 0) > (best.scoreSummary?.percentage || 0) ? cur : best), null);

    return {
      ...stripQuestionsForDiscovery(quiz),
      eligibility,
      bestScoreSummary: releasedBest ? releasedBest.scoreSummary : null,
      latestAttempt: qAtts[0] ? redactAttemptSummaryForStudent({ attempt: qAtts[0], quiz, now }) : null,
    };
  });

  return {
    studentId: String(student._id),
    items,
    pagination: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
  };
};

const getQuizDetailForStudent = async ({ access, quizId, query = {} }) => {
  if (!roleHasPermission(access.role, PERMISSIONS.QUIZ_READ)) {
    throw AppError.forbidden('You do not have permission to view quiz details.');
  }

  const { instituteId, ctx, student } = await resolveStudentOrParentScope({
    access,
    requestedStudentId: query.studentId || null,
  });

  const quiz = await Quiz.findOne({ _id: quizId }).byTenant(instituteId);
  if (!quiz || !quizAccess.isStudentOrParentScopedToQuiz({ access, ctx, quiz })) {
    throw AppError.notFound('Quiz not found.');
  }

  const now = new Date();
  const qAtts = student
    ? await QuizAttempt.find({ quizId: quiz._id, studentId: student._id })
        .byTenant(instituteId)
        .select('_id quizId status attemptNumber startedAt expiresAt submittedAt answeredCount totalQuestions scoreSummary')
        .sort({ attemptNumber: -1 })
        .lean()
    : [];

  return {
    quiz: stripQuestionsForDiscovery(quiz),
    eligibility: evaluateStudentQuizEligibility({ quiz, attempts: qAtts, now }),
    attempts: qAtts.map((a) => redactAttemptSummaryForStudent({ attempt: a, quiz, now })),
  };
};

module.exports = {
  computeQuizTotalsFromQuestions,
  resolveInitialQuizStatus,
  evaluateStudentQuizEligibility,
  isAttemptResultReleased,
  createQuiz,
  listQuizzes,
  getQuizById,
  updateQuiz,
  publishQuiz,
  closeQuiz,
  archiveQuiz,
  listAvailableQuizzesForStudent,
  getQuizDetailForStudent,
};
