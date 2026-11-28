// server/src/services/quizQuestions.service.js
// Question Bank Snapshot Selection, Deterministic Pool Sampling & Self-Practice Quiz Builder (Module 32).

const File = require('../models/File');
const Question = require('../models/Question');
const QuestionBank = require('../models/QuestionBank');
const QuestionBankItem = require('../models/QuestionBankItem');
const Quiz = require('../models/Quiz');
const { QUIZ_STATUSES, QUIZ_VISIBILITIES, QUIZ_SCORING_POLICIES, QUIZ_RESULT_VISIBILITIES } = Quiz;
const { PERMISSIONS, roleHasPermission } = require('../authorization/permissions');
const AppError = require('../utils/AppError');
const { createSeededRng } = require('./mcq/mcqRandomization.service');
const quizAccess = require('./quizAccess.service');
const { computeQuizTotalsFromQuestions } = require('./quiz.service');

const buildFrozenQuizQuestionItems = async ({ instituteId, questions, overridesById = new Map(), startOrder = 1 }) => {
  const allFileIds = [
    ...new Set(questions.flatMap((q) => (q.attachmentFileIds || []).map(String))),
  ];
  let fileMap = new Map();
  if (allFileIds.length > 0) {
    const fileRows = await File.find({
      _id: { $in: allFileIds },
      status: 'active',
      deletedAt: null,
    })
      .byTenant(instituteId)
      .select('_id originalName mimeType sizeBytes extension category')
      .lean();
    fileMap = new Map(fileRows.map((f) => [String(f._id), f]));
  }

  return questions.map((qDoc, idx) => {
    const qIdStr = String(qDoc._id);
    const ov = overridesById.get(qIdStr) || {};
    const marks = Number(ov.marks ?? qDoc.marks ?? 1);
    const negativeMarks = Math.min(marks, Math.max(0, Number(ov.negativeMarks ?? qDoc.negativeMarks ?? 0)));
    const attachments = (qDoc.attachmentFileIds || [])
      .map((fid) => fileMap.get(String(fid)))
      .filter(Boolean)
      .map((f) => ({
        id: String(f._id),
        originalName: f.originalName,
        mimeType: f.mimeType,
        sizeBytes: f.sizeBytes,
        extension: f.extension,
      }));

    return {
      questionId: qDoc._id,
      questionVersion: Number(qDoc.version || 1),
      order: startOrder + idx,
      questionType: qDoc.questionType,
      evaluationMethod: qDoc.evaluationMethod || 'auto',
      marks,
      negativeMarks,
      partialMarkingAllowed:
        ov.partialMarkingAllowed !== undefined ? Boolean(ov.partialMarkingAllowed) : Boolean(qDoc.partialMarkingAllowed),
      questionSnapshot: {
        questionText: qDoc.questionText,
        options: (qDoc.options || []).map((o, i) => ({
          optionId: o.optionId,
          text: o.text,
          attachmentFileId: o.attachmentFileId || null,
          order: o.order ?? i + 1,
        })),
        typeConfig: qDoc.typeConfig || {},
        attachmentFileIds: qDoc.attachmentFileIds || [],
        attachments,
        difficulty: qDoc.difficulty || 'medium',
        topic: qDoc.topic || '',
        chapterNumber: qDoc.chapterNumber || null,
        subjectId: qDoc.subjectId || null,
      },
      snapshotAnswerKey: qDoc.answerKey || {},
      snapshotExplanation: qDoc.explanation || '',
    };
  });
};

const selectQuizQuestions = async ({ access, quizId, payload }) => {
  if (!roleHasPermission(access.role, PERMISSIONS.QUIZ_UPDATE) || !quizAccess.STAFF_ROLES.has(access.role)) {
    throw AppError.forbidden('You do not have permission to configure quiz questions.');
  }

  const instituteId = quizAccess.requireInstituteScope(access);
  const ctx = await quizAccess.resolveAttemptViewerContext(access);
  const quiz = await Quiz.findOne({ _id: quizId })
    .byTenant(instituteId)
    .select('+questions.snapshotAnswerKey +questions.snapshotExplanation');
  if (!quiz || quiz.isSelfPractice) throw AppError.notFound('Quiz not found.');

  quizAccess.assertStaffCanManageQuiz({ access, ctx, quiz });
  if (quiz.snapshotLocked) {
    throw AppError.conflict('Questions cannot be changed once quiz snapshot is locked/published.', {
      code: 'QUIZ_SNAPSHOT_LOCKED',
    });
  }

  const uniqueIds = [...new Set(payload.items.map((i) => String(i.questionId)))];
  const overridesMap = new Map(payload.items.map((i) => [String(i.questionId), i]));

  const qDocs = await Question.find({
    _id: { $in: uniqueIds },
    status: { $ne: 'archived' },
  })
    .byTenant(instituteId)
    .select('+answerKey +explanation')
    .lean();

  if (qDocs.length !== uniqueIds.length) {
    throw AppError.badRequest('One or more selected questions were not found or are archived.', {
      code: 'INVALID_QUIZ_QUESTIONS',
    });
  }

  const baseList = payload.replaceExisting ? [] : [...(quiz.questions || [])];
  const existingSet = new Set(baseList.map((q) => String(q.questionId)));
  const orderedNewDocs = uniqueIds
    .filter((id) => !existingSet.has(id))
    .map((id) => qDocs.find((q) => String(q._id) === id))
    .filter(Boolean);

  const built = await buildFrozenQuizQuestionItems({
    instituteId,
    questions: orderedNewDocs,
    overridesById: overridesMap,
    startOrder: baseList.length + 1,
  });

  quiz.questions = [...baseList, ...built].map((q, idx) => ({ ...q, order: idx + 1 }));
  computeQuizTotalsFromQuestions(quiz);
  quiz.updatedBy = access.userId;
  await quiz.save();

  return quiz.toSafeJSON({ includeAnswerKey: true });
};

const removeQuizQuestion = async ({ access, quizId, questionId }) => {
  if (!roleHasPermission(access.role, PERMISSIONS.QUIZ_UPDATE) || !quizAccess.STAFF_ROLES.has(access.role)) {
    throw AppError.forbidden('You do not have permission to edit quiz questions.');
  }
  const instituteId = quizAccess.requireInstituteScope(access);
  const ctx = await quizAccess.resolveAttemptViewerContext(access);
  const quiz = await Quiz.findOne({ _id: quizId })
    .byTenant(instituteId)
    .select('+questions.snapshotAnswerKey +questions.snapshotExplanation');
  if (!quiz || quiz.isSelfPractice) throw AppError.notFound('Quiz not found.');

  quizAccess.assertStaffCanManageQuiz({ access, ctx, quiz });
  if (quiz.snapshotLocked) {
    throw AppError.conflict('Questions cannot be removed once quiz snapshot is locked.', {
      code: 'QUIZ_SNAPSHOT_LOCKED',
    });
  }

  quiz.questions = (quiz.questions || [])
    .filter((q) => String(q.questionId) !== String(questionId))
    .map((q, idx) => ({ ...q.toObject(), order: idx + 1 }));
  computeQuizTotalsFromQuestions(quiz);
  quiz.updatedBy = access.userId;
  await quiz.save();

  return quiz.toSafeJSON({ includeAnswerKey: true });
};

const findCandidateQuestionsFromPool = async ({
  instituteId,
  questionBankId = null,
  subjectId = null,
  chapterNumbers = [],
  topics = [],
  difficulty = 'all',
  questionType = 'all',
  excludePrivateBanks = false,
  excludeIds = [],
}) => {
  const filter = { status: 'published' };
  if (subjectId) filter.subjectId = subjectId;
  if (Array.isArray(chapterNumbers) && chapterNumbers.length > 0) filter.chapterNumber = { $in: chapterNumbers };
  if (Array.isArray(topics) && topics.length > 0) filter.topic = { $in: topics };
  if (difficulty && difficulty !== 'all') filter.difficulty = difficulty;
  if (questionType && questionType !== 'all') filter.questionType = questionType;

  const excludedSet = new Set(excludeIds.map(String));
  if (questionBankId) {
    const bank = await QuestionBank.findOne({ _id: questionBankId, status: { $ne: 'archived' } })
      .byTenant(instituteId)
      .select('_id')
      .lean();
    if (!bank) throw AppError.notFound('Question bank not found.');
    const bankItems = await QuestionBankItem.find({ questionBankId: bank._id })
      .byTenant(instituteId)
      .select('questionId')
      .lean();
    const bankIds = bankItems.map((item) => String(item.questionId));
    if (bankIds.length === 0) return [];
    filter._id = { $in: bankIds };
  }

  if (excludePrivateBanks) {
    const privBanks = await QuestionBank.find({ visibility: 'private', status: { $ne: 'archived' } })
      .byTenant(instituteId)
      .select('_id')
      .lean();
    if (privBanks.length > 0) {
      const privItems = await QuestionBankItem.find({ questionBankId: { $in: privBanks.map((b) => b._id) } })
        .byTenant(instituteId)
        .select('questionId')
        .lean();
      for (const item of privItems) excludedSet.add(String(item.questionId));
    }
  }

  const rows = await Question.find(filter)
    .byTenant(instituteId)
    .select('+answerKey +explanation')
    .sort({ createdAt: 1, _id: 1 })
    .lean();

  return rows.filter((r) => !excludedSet.has(String(r._id)));
};

const sampleQuizPool = async ({ access, quizId, payload }) => {
  if (!roleHasPermission(access.role, PERMISSIONS.QUIZ_UPDATE) || !quizAccess.STAFF_ROLES.has(access.role)) {
    throw AppError.forbidden('You do not have permission to sample quiz questions.');
  }
  const instituteId = quizAccess.requireInstituteScope(access);
  const ctx = await quizAccess.resolveAttemptViewerContext(access);
  const quiz = await Quiz.findOne({ _id: quizId })
    .byTenant(instituteId)
    .select('+questions.snapshotAnswerKey +questions.snapshotExplanation');
  if (!quiz || quiz.isSelfPractice) throw AppError.notFound('Quiz not found.');

  quizAccess.assertStaffCanManageQuiz({ access, ctx, quiz });
  if (quiz.snapshotLocked) {
    throw AppError.conflict('Quiz questions are locked.', { code: 'QUIZ_SNAPSHOT_LOCKED' });
  }

  const baseList = payload.replaceExisting ? [] : [...(quiz.questions || [])];
  const excludeIds = baseList.map((q) => String(q.questionId));
  const pool = await findCandidateQuestionsFromPool({
    instituteId,
    questionBankId: payload.questionBankId,
    subjectId: payload.subjectId || quiz.subjectId,
    chapterNumbers: payload.chapterNumbers || quiz.chapterNumbers,
    topics: payload.topics || quiz.topics,
    difficulty: payload.difficulty,
    questionType: payload.questionType,
    excludeIds,
  });

  if (pool.length === 0) {
    throw AppError.badRequest('No matching published questions found in pool.', { code: 'EMPTY_QUESTION_POOL' });
  }

  const seed = payload.seed || `${quiz._id}:${Date.now()}`;
  const rng = createSeededRng(seed);
  const shuffled = [...pool];
  for (let i = shuffled.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }
  const picked = shuffled.slice(0, Math.min(payload.count || 10, shuffled.length));

  const built = await buildFrozenQuizQuestionItems({
    instituteId,
    questions: picked,
    startOrder: baseList.length + 1,
  });

  quiz.questions = [...baseList, ...built].map((q, idx) => ({ ...q, order: idx + 1 }));
  computeQuizTotalsFromQuestions(quiz);
  quiz.updatedBy = access.userId;
  await quiz.save();

  return {
    sampledCount: built.length,
    seed,
    quiz: quiz.toSafeJSON({ includeAnswerKey: true }),
  };
};

const createSelfPracticeQuiz = async ({ access, payload }) => {
  if (!roleHasPermission(access.role, PERMISSIONS.QUIZ_CREATE_PRACTICE)) {
    throw AppError.forbidden('Only students may generate self-practice quizzes.');
  }

  const stuCtx = await quizAccess.resolveStudentContext(access, { requireStudentRole: true });
  const { instituteId, student } = stuCtx;

  await quizAccess.assertQuizReferencesBelongToInstitute({
    instituteId,
    payload: { subjectId: payload.subjectId },
  });

  const pool = await findCandidateQuestionsFromPool({
    instituteId,
    subjectId: payload.subjectId || null,
    chapterNumbers: payload.chapterNumbers || [],
    topics: payload.topics || [],
    difficulty: payload.difficulty || 'all',
    excludePrivateBanks: true,
  });

  if (pool.length === 0) {
    throw AppError.badRequest('No eligible published practice questions match your selected filters.', {
      code: 'EMPTY_PRACTICE_POOL',
    });
  }

  const seed = `sp_${student._id}_${Date.now()}`;
  const rng = createSeededRng(seed);
  const shuffled = [...pool];
  for (let i = shuffled.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }
  const picked = shuffled.slice(0, Math.min(payload.questionCount || 10, shuffled.length));

  const frozenItems = await buildFrozenQuizQuestionItems({
    instituteId,
    questions: picked,
    startOrder: 1,
  });

  const title = payload.title?.trim() || `Self-Practice Quiz (${picked.length} Questions)`;
  const quiz = new Quiz({
    instituteId,
    branchId: student.branchId || null,
    subjectId: payload.subjectId || null,
    chapterNumbers: payload.chapterNumbers || [],
    topics: payload.topics || [],
    title,
    quizType: 'self_practice',
    isSelfPractice: true,
    ownerStudentId: student._id,
    visibility: QUIZ_VISIBILITIES.SELF_ONLY,
    questions: frozenItems,
    durationMinutes: payload.durationMinutes ?? null,
    attemptLimit: 0,
    randomizeQuestions: true,
    randomizeOptions: true,
    scoringPolicy: QUIZ_SCORING_POLICIES.NO_NEGATIVE,
    partialMarkingEnabled: true,
    resultVisibility: QUIZ_RESULT_VISIBILITIES.IMMEDIATE_WITH_EXPLANATIONS,
    showExplanations: true,
    allowReview: true,
    status: QUIZ_STATUSES.ACTIVE,
    publishedAt: new Date(),
    snapshotLocked: true,
    createdBy: access.userId,
    updatedBy: access.userId,
  });

  computeQuizTotalsFromQuestions(quiz);
  await quiz.save();

  return { quiz: quiz.toSafeJSON({ includeAnswerKey: false }) };
};

module.exports = {
  buildFrozenQuizQuestionItems,
  selectQuizQuestions,
  removeQuizQuestion,
  sampleQuizPool,
  createSelfPracticeQuiz,
};
