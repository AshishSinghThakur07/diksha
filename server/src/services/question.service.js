// server/src/services/question.service.js
// Core business logic for Question CRUD, academic mapping, search/filtering, duplicate detection,
// Module 21 attachments, and immutable QuestionVersion history (Module 26).

const mongoose = require('mongoose');
const AcademicSession = require('../models/AcademicSession');
const Branch = require('../models/Branch');
const Course = require('../models/Course');
const CourseSubject = require('../models/CourseSubject');
const File = require('../models/File');
const Question = require('../models/Question');
const QuestionBank = require('../models/QuestionBank');
const QuestionBankItem = require('../models/QuestionBankItem');
const QuestionVersion = require('../models/QuestionVersion');
const Subject = require('../models/Subject');
const User = require('../models/User');
const {
  QUESTION_TYPES,
  OPTION_BASED_TYPES,
  DIFFICULTY_LEVELS,
  QUESTION_STATUSES,
  computeDuplicateSignature,
} = Question;
const { PERMISSIONS, roleHasPermission } = require('../authorization/permissions');
const { ROLES, toCanonicalRole } = require('../authorization/roles');
const AppError = require('../utils/AppError');
const accessSvc = require('./questionBankAccess.service');

const escapeRegex = (str) => String(str).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const normalizeOptionsInput = (questionType, rawOptions = [], typeConfig = {}) => {
  const isImageChoice =
    questionType === 'image_based' &&
    ['single_choice', 'multiple_choice'].includes(typeConfig?.imageQuestion?.interactionMode);
  if (!OPTION_BASED_TYPES.has(questionType) && !isImageChoice) return [];
  if (questionType === 'true_false' && (!Array.isArray(rawOptions) || rawOptions.length === 0)) {
    return [
      { optionId: 'opt_true', text: 'True', attachmentFileId: null, order: 1 },
      { optionId: 'opt_false', text: 'False', attachmentFileId: null, order: 2 },
    ];
  }
  return (rawOptions || []).map((opt, idx) => ({
    optionId: opt.optionId && String(opt.optionId).trim() ? String(opt.optionId).trim() : `opt_${idx + 1}`,
    text: String(opt.text || '').trim(),
    attachmentFileId: opt.attachmentFileId || null,
    order: Number.isInteger(opt.order) ? opt.order : idx + 1,
  }));
};

const normalizeAnswerKeyInput = (questionType, rawKey = {}, _options = [], typeConfig = {}) => {
  const key = rawKey && typeof rawKey === 'object' ? { ...rawKey } : {};
  const isImageChoice =
    questionType === 'image_based' &&
    ['single_choice', 'multiple_choice'].includes(typeConfig?.imageQuestion?.interactionMode);

  if (OPTION_BASED_TYPES.has(questionType) || isImageChoice) {
    const rawCorrect = Array.isArray(key.correctOptionIds) ? key.correctOptionIds.map((x) => String(x).trim()) : [];
    const validCorrect = [...new Set(rawCorrect.filter(Boolean))];
    return {
      correctOptionIds: validCorrect,
      acceptedAnswers: [],
      caseSensitive: false,
      trimWhitespace: true,
      sampleAnswer: '',
      rubric: key.rubric ? String(key.rubric).trim() : '',
    };
  }

  const accepted = Array.isArray(key.acceptedAnswers)
    ? [...new Set(key.acceptedAnswers.map((a) => String(a || '').trim()).filter(Boolean))]
    : [];

  return {
    correctOptionIds: [],
    acceptedAnswers: accepted,
    blankAnswers: Array.isArray(key.blankAnswers) ? key.blankAnswers : [],
    matchingPairs: Array.isArray(key.matchingPairs) ? key.matchingPairs : [],
    correctOrderIds: Array.isArray(key.correctOrderIds) ? key.correctOrderIds.map(String) : [],
    numericalKey: key.numericalKey || undefined,
    subQuestionKeys: Array.isArray(key.subQuestionKeys) ? key.subQuestionKeys : [],
    caseSensitive: Boolean(key.caseSensitive),
    trimWhitespace: key.trimWhitespace !== undefined ? Boolean(key.trimWhitespace) : true,
    sampleAnswer: key.sampleAnswer ? String(key.sampleAnswer).trim() : '',
    rubric: key.rubric ? String(key.rubric).trim() : '',
  };
};

const buildSnapshotFromQuestion = (q) => ({
  branchId: q.branchId || null,
  academicSessionId: q.academicSessionId || null,
  courseId: q.courseId || null,
  subjectId: q.subjectId || null,
  chapterNumber: q.chapterNumber ?? null,
  chapterTitle: q.chapterTitle || '',
  topic: q.topic || '',
  learningOutcome: q.learningOutcome || '',
  questionType: q.questionType,
  evaluationMethod: q.evaluationMethod,
  questionText: q.questionText,
  options: (q.options || []).map((o) => ({
    optionId: o.optionId,
    text: o.text,
    attachmentFileId: o.attachmentFileId || null,
    order: o.order,
  })),
  typeConfig: q.typeConfig ? { ...q.typeConfig.toObject?.() || q.typeConfig } : {},
  answerKey: q.answerKey ? { ...(q.answerKey.toObject?.() || q.answerKey) } : {},
  explanation: q.explanation || '',
  difficulty: q.difficulty,
  marks: q.marks,
  negativeMarks: q.negativeMarks || 0,
  partialMarkingAllowed: Boolean(q.partialMarkingAllowed),
  tags: Array.isArray(q.tags) ? [...q.tags] : [],
  attachmentFileIds: (q.attachmentFileIds || []).map((id) => id),
  status: q.status,
});

const recordQuestionVersion = async ({ instituteId, question, changeType, changeNote, changedBy }) => {
  await QuestionVersion.create({
    instituteId,
    questionId: question._id,
    version: question.version,
    changeType,
    changeNote: changeNote || '',
    changedBy,
    snapshot: buildSnapshotFromQuestion(question),
  });
};

const formatCapabilities = ({ access, ctx, question }) => {
  const isCreator = String(question.createdBy) === ctx.userIdStr;
  const canMutate =
    access.role === ROLES.INSTITUTE_ADMIN ||
    (access.role === ROLES.BRANCH_ADMIN &&
      (isCreator || !question.branchId || ctx.branchGrants.has(String(question.branchId)))) ||
    (access.role === ROLES.TUTOR && isCreator);

  return {
    canEdit: canMutate && question.status !== QUESTION_STATUSES.ARCHIVED && roleHasPermission(access.role, PERMISSIONS.QUESTION_UPDATE),
    canArchive: canMutate && question.status !== QUESTION_STATUSES.ARCHIVED && roleHasPermission(access.role, PERMISSIONS.QUESTION_ARCHIVE),
    canRestore: canMutate && question.status === QUESTION_STATUSES.ARCHIVED && roleHasPermission(access.role, PERMISSIONS.QUESTION_UPDATE),
    canViewAnswerKey: accessSvc.canActorViewAnswerKey({ access, ctx, question }),
  };
};

const hydrateQuestions = async (instituteId, docs, access, ctx, { includeAnswerKey = false } = {}) => {
  if (!docs || docs.length === 0) return [];

  const sessionIds = [...new Set(docs.map((d) => d.academicSessionId).filter(Boolean).map(String))];
  const courseIds = [...new Set(docs.map((d) => d.courseId).filter(Boolean).map(String))];
  const subjectIds = [...new Set(docs.map((d) => d.subjectId).filter(Boolean).map(String))];
  const branchIds = [...new Set(docs.map((d) => d.branchId).filter(Boolean).map(String))];
  const fileIds = [
    ...new Set([
      ...docs.flatMap((d) => d.attachmentFileIds || []).filter(Boolean).map(String),
      ...docs.flatMap((d) => (d.options || []).map((o) => o.attachmentFileId).filter(Boolean)).map(String),
    ]),
  ];
  const creatorIds = [...new Set(docs.map((d) => d.createdBy).filter(Boolean).map(String))];

  const [sessions, courses, subjects, branches, files, creators] = await Promise.all([
    sessionIds.length ? AcademicSession.find({ _id: { $in: sessionIds } }).byTenant(instituteId).select('name sessionCode').lean() : [],
    courseIds.length ? Course.find({ _id: { $in: courseIds } }).byTenant(instituteId).select('name courseCode').lean() : [],
    subjectIds.length ? Subject.find({ _id: { $in: subjectIds } }).byTenant(instituteId).select('name subjectCode').lean() : [],
    branchIds.length ? Branch.find({ _id: { $in: branchIds } }).byTenant(instituteId).select('name code').lean() : [],
    fileIds.length
      ? File.find({ _id: { $in: fileIds }, status: 'active' }).byTenant(instituteId).select('originalName mimeType sizeBytes extension').lean()
      : [],
    creatorIds.length ? User.find({ _id: { $in: creatorIds }, instituteId }).select('fullName role').lean() : [],
  ]);

  const toMap = (arr) => new Map(arr.map((x) => [String(x._id), x]));
  const sessionMap = toMap(sessions);
  const courseMap = toMap(courses);
  const subjectMap = toMap(subjects);
  const branchMap = toMap(branches);
  const fileMap = toMap(files);
  const creatorMap = toMap(creators);

  return docs.map((doc) => {
    const canSeeSecret = includeAnswerKey && accessSvc.canActorViewAnswerKey({ access, ctx, question: doc });
    const plain = typeof doc.toSafeJSON === 'function' ? doc.toSafeJSON({ includeAnswerKey: canSeeSecret }) : { ...doc };
    if (!canSeeSecret) {
      delete plain.answerKey;
      delete plain.explanation;
    }
    delete plain.duplicateSignature;
    delete plain.clientRequestId;

    const u = plain.createdBy ? creatorMap.get(String(plain.createdBy)) || null : null;
    return {
      ...plain,
      branch: plain.branchId ? branchMap.get(String(plain.branchId)) || null : null,
      academicSession: plain.academicSessionId ? sessionMap.get(String(plain.academicSessionId)) || null : null,
      course: plain.courseId ? courseMap.get(String(plain.courseId)) || null : null,
      subject: plain.subjectId ? subjectMap.get(String(plain.subjectId)) || null : null,
      attachments: (plain.attachmentFileIds || [])
        .map((id) => fileMap.get(String(id)))
        .filter(Boolean)
        .map((f) => ({ id: String(f._id), originalName: f.originalName, mimeType: f.mimeType, sizeBytes: f.sizeBytes, extension: f.extension })),
      creator: u
        ? { id: String(u._id), fullName: u.fullName || 'Instructor', role: toCanonicalRole(u.role) || u.role }
        : null,
      capabilities: formatCapabilities({ access, ctx, question: plain }),
    };
  });
};

const bindQuestionFiles = async (instituteId, questionId, fileIds = []) => {
  if (!fileIds.length) return;
  await File.updateMany(
    { _id: { $in: fileIds }, resourceTypeRef: 'None', resourceId: null },
    { $set: { resourceTypeRef: 'Question', resourceId: questionId, accessLevel: 'restricted' } }
  ).byTenant(instituteId);
};

const getMetadata = async ({ access }) => {
  const instituteId = accessSvc.requireInstituteScope(access);
  const ctx = await accessSvc.resolveQuestionBankActorContext(access);

  const branchFilter =
    ctx.role === ROLES.BRANCH_ADMIN
      ? { _id: { $in: [...ctx.branchGrants] }, archivedAt: null }
      : ctx.role === ROLES.TUTOR
        ? { _id: { $in: [...ctx.tutorBranchIds] }, archivedAt: null }
        : { archivedAt: null };

  const [sessions, courses, subjects, courseSubjects, branches, banks] = await Promise.all([
    AcademicSession.find({ archivedAt: null }).byTenant(instituteId).select('name sessionCode isCurrent').sort({ startDate: -1 }).lean(),
    Course.find({ archivedAt: null }).byTenant(instituteId).select('name courseCode').sort({ name: 1 }).lean(),
    Subject.find({ archivedAt: null }).byTenant(instituteId).select('name subjectCode').sort({ name: 1 }).lean(),
    CourseSubject.find({ status: 'active' }).byTenant(instituteId).select('courseId subjectId order').sort({ order: 1 }).lean(),
    Branch.find(branchFilter).byTenant(instituteId).select('name code').sort({ name: 1 }).lean(),
    QuestionBank.find({ ...accessSvc.buildBankReadScopeFilter({ ctx }), status: 'active' })
      .byTenant(instituteId)
      .select('name subjectId visibility questionCount')
      .sort({ name: 1 })
      .limit(100)
      .lean(),
  ]);

  return {
    questionTypes: QUESTION_TYPES,
    difficultyLevels: DIFFICULTY_LEVELS,
    statuses: Object.values(QUESTION_STATUSES),
    sessions,
    courses,
    subjects,
    courseSubjects,
    branches,
    questionBanks: banks,
  };
};

const toObjectId = (value) => (value ? new mongoose.Types.ObjectId(String(value)) : null);

const buildAggregateScopeMatch = ({ ctx }) => {
  if (ctx.role === ROLES.INSTITUTE_ADMIN) {
    return {};
  }
  const userOid = toObjectId(ctx.userIdStr);
  if (ctx.role === ROLES.BRANCH_ADMIN) {
    const grantOids = [...ctx.branchGrants].map(toObjectId).filter(Boolean);
    return {
      $or: [{ branchId: null }, { branchId: { $in: grantOids } }, { createdBy: userOid }],
    };
  }
  if (ctx.role === ROLES.TUTOR) {
    const tutorBranchOids = [...ctx.tutorBranchIds].map(toObjectId).filter(Boolean);
    return {
      $or: [
        { createdBy: userOid },
        {
          status: QUESTION_STATUSES.PUBLISHED,
          ...(tutorBranchOids.length ? { $or: [{ branchId: null }, { branchId: { $in: tutorBranchOids } }] } : { branchId: null }),
        },
      ],
    };
  }
  return { _id: null };
};

const getSummary = async ({ access, query = {} }) => {
  const instituteId = accessSvc.requireInstituteScope(access);
  if (!roleHasPermission(access.role, PERMISSIONS.QUESTION_READ)) {
    throw AppError.forbidden('Your role does not have permission to view question summary analytics.');
  }

  const ctx = await accessSvc.resolveQuestionBankActorContext(access);
  const andConditions = [buildAggregateScopeMatch({ ctx })];

  if (query.subjectId) andConditions.push({ subjectId: toObjectId(query.subjectId) });
  if (query.courseId) andConditions.push({ courseId: toObjectId(query.courseId) });
  if (query.academicSessionId) andConditions.push({ academicSessionId: toObjectId(query.academicSessionId) });
  if (query.branchId) {
    if (ctx.role === ROLES.BRANCH_ADMIN && !ctx.branchGrants.has(String(query.branchId))) {
      throw AppError.forbidden('Requested branch is outside your assigned scope.');
    }
    andConditions.push({ branchId: toObjectId(query.branchId) });
  }

  const baseMatch = andConditions.length === 1 ? andConditions[0] : { $and: andConditions };
  const activeFilter = { status: { $ne: QUESTION_STATUSES.ARCHIVED } };

  const [facetResult = {}] = await Question.aggregate([
    { $match: baseMatch },
    {
      $facet: {
        total: [{ $count: 'count' }],
        byStatus: [{ $group: { _id: '$status', count: { $sum: 1 } } }],
        byType: [{ $match: activeFilter }, { $group: { _id: '$questionType', count: { $sum: 1 } } }],
        byDifficulty: [{ $match: activeFilter }, { $group: { _id: '$difficulty', count: { $sum: 1 } } }],
        bySubject: [{ $match: activeFilter }, { $group: { _id: '$subjectId', count: { $sum: 1 } } }, { $sort: { count: -1 } }],
        topTags: [
          { $match: activeFilter },
          { $unwind: '$tags' },
          { $group: { _id: '$tags', count: { $sum: 1 } } },
          { $sort: { count: -1, _id: 1 } },
          { $limit: 15 },
        ],
      },
    },
  ]).option({ tenantId: instituteId });

  const byStatus = { draft: 0, published: 0, archived: 0 };
  for (const row of facetResult.byStatus || []) {
    if (row._id && byStatus[row._id] !== undefined) byStatus[row._id] = row.count;
  }

  const byType = Object.fromEntries(QUESTION_TYPES.map((t) => [t, 0]));
  for (const row of facetResult.byType || []) {
    if (row._id && byType[row._id] !== undefined) byType[row._id] = row.count;
  }

  const byDifficulty = Object.fromEntries(DIFFICULTY_LEVELS.map((d) => [d, 0]));
  for (const row of facetResult.byDifficulty || []) {
    if (row._id && byDifficulty[row._id] !== undefined) byDifficulty[row._id] = row.count;
  }

  const subjectIds = (facetResult.bySubject || []).map((r) => r._id).filter(Boolean);
  const subjects = subjectIds.length
    ? await Subject.find({ _id: { $in: subjectIds } }).byTenant(instituteId).select('name subjectCode').lean()
    : [];
  const subjectMap = new Map(subjects.map((s) => [String(s._id), s]));

  const bySubject = (facetResult.bySubject || []).map((row) => {
    const sub = row._id ? subjectMap.get(String(row._id)) : null;
    return {
      subjectId: row._id ? String(row._id) : null,
      name: sub ? sub.name : 'Unassigned Subject',
      subjectCode: sub ? sub.subjectCode : null,
      count: row.count,
    };
  });

  const topTags = (facetResult.topTags || []).map((row) => ({ tag: row._id, count: row.count }));

  return {
    total: facetResult.total?.[0]?.count || 0,
    activeTotal: byStatus.draft + byStatus.published,
    byStatus,
    byType,
    byDifficulty,
    bySubject,
    topTags,
  };
};

const createQuestion = async ({ access, payload }) => {
  const instituteId = accessSvc.requireInstituteScope(access);
  if (!roleHasPermission(access.role, PERMISSIONS.QUESTION_CREATE)) {
    throw AppError.forbidden('Your role does not have permission to create questions.');
  }

  const ctx = await accessSvc.resolveQuestionBankActorContext(access);

  if (payload.clientRequestId) {
    const dup = await Question.findOne({ createdBy: access.userId, clientRequestId: payload.clientRequestId })
      .select('+answerKey +explanation')
      .byTenant(instituteId);
    if (dup) {
      const [hydrated] = await hydrateQuestions(instituteId, [dup], access, ctx, { includeAnswerKey: true });
      return { question: hydrated, deduplicated: true };
    }
  }

  const normalizedOptions = normalizeOptionsInput(payload.questionType, payload.options, payload.typeConfig);
  const normalizedAnswerKey = normalizeAnswerKeyInput(payload.questionType, payload.answerKey, normalizedOptions, payload.typeConfig);

  const { allFileIds } = await accessSvc.validateAcademicAndFileReferences({
    access,
    ctx,
    payload: { ...payload, options: normalizedOptions },
  });

  if (!payload.allowDuplicate) {
    const sig = computeDuplicateSignature({
      subjectId: payload.subjectId,
      questionType: payload.questionType,
      questionText: payload.questionText,
      options: normalizedOptions,
      typeConfig: payload.typeConfig,
    });
    const existingDup = await Question.findOne({
      duplicateSignature: sig,
      status: { $ne: QUESTION_STATUSES.ARCHIVED },
    })
      .byTenant(instituteId)
      .select('_id questionText status')
      .lean();
    if (existingDup) {
      throw AppError.conflict('An identical question already exists in this institute question bank.', {
        code: 'DUPLICATE_QUESTION',
        details: { duplicateQuestionId: String(existingDup._id) },
      });
    }
  }

  let linkedBank = null;
  if (payload.questionBankId) {
    linkedBank = await QuestionBank.findOne({ _id: payload.questionBankId, status: 'active' }).byTenant(instituteId);
    if (!linkedBank) {
      throw AppError.notFound('Target question bank not found or archived.');
    }
    await accessSvc.assertCanMutateBank({
      access,
      ctx,
      bank: linkedBank,
      permission: PERMISSIONS.QUESTION_BANK_MANAGE_ITEMS,
    });
  }

  let question;
  try {
    question = await Question.create({
      instituteId,
      branchId: payload.branchId || null,
      academicSessionId: payload.academicSessionId || null,
      courseId: payload.courseId || null,
      subjectId: payload.subjectId || null,
      chapterNumber: payload.chapterNumber ?? null,
      chapterTitle: payload.chapterTitle || '',
      topic: payload.topic || '',
      learningOutcome: payload.learningOutcome || '',
      questionType: payload.questionType,
      questionText: payload.questionText,
      options: normalizedOptions,
      typeConfig: payload.typeConfig || {},
      answerKey: normalizedAnswerKey,
      explanation: payload.explanation || '',
      difficulty: payload.difficulty || 'medium',
      marks: payload.marks ?? 1,
      negativeMarks: payload.negativeMarks ?? 0,
      partialMarkingAllowed: Boolean(payload.partialMarkingAllowed),
      tags: payload.tags || [],
      attachmentFileIds: payload.attachmentFileIds || [],
      status: payload.status || QUESTION_STATUSES.DRAFT,
      version: 1,
      clientRequestId: payload.clientRequestId || null,
      createdBy: access.userId,
      updatedBy: access.userId,
    });
  } catch (err) {
    if (err && err.code === 11000 && payload.clientRequestId) {
      const raced = await Question.findOne({ createdBy: access.userId, clientRequestId: payload.clientRequestId })
        .select('+answerKey +explanation')
        .byTenant(instituteId);
      if (raced) {
        const [hydrated] = await hydrateQuestions(instituteId, [raced], access, ctx, { includeAnswerKey: true });
        return { question: hydrated, deduplicated: true };
      }
    }
    throw err;
  }

  await recordQuestionVersion({
    instituteId,
    question,
    changeType: 'created',
    changeNote: payload.changeNote || 'Initial question creation',
    changedBy: access.userId,
  });

  await bindQuestionFiles(instituteId, question._id, allFileIds);

  if (linkedBank) {
    const existingCount = await QuestionBankItem.countDocuments({ questionBankId: linkedBank._id }).byTenant(instituteId);
    await QuestionBankItem.create({
      instituteId,
      questionBankId: linkedBank._id,
      questionId: question._id,
      order: existingCount + 1,
      addedBy: access.userId,
    });
    await QuestionBank.updateOne({ _id: linkedBank._id }, { $set: { questionCount: existingCount + 1 } }).byTenant(instituteId);
  }

  const [hydrated] = await hydrateQuestions(instituteId, [question], access, ctx, { includeAnswerKey: true });
  return { question: hydrated, deduplicated: false };
};

const getQuestionById = async ({ access, questionId, includeAnswerKey = true }) => {
  const instituteId = accessSvc.requireInstituteScope(access);
  if (!roleHasPermission(access.role, PERMISSIONS.QUESTION_READ)) {
    throw AppError.forbidden('Your role does not have permission to view questions.');
  }

  const ctx = await accessSvc.resolveQuestionBankActorContext(access);
  const query = Question.findOne({ _id: questionId }).byTenant(instituteId);
  if (includeAnswerKey) query.select('+answerKey +explanation');
  const doc = await query;

  if (!doc || !accessSvc.canActorReadQuestion({ access, ctx, question: doc })) {
    throw AppError.notFound('Question not found.');
  }

  const [hydrated] = await hydrateQuestions(instituteId, [doc], access, ctx, { includeAnswerKey });
  return hydrated;
};

const listQuestions = async ({ access, query }) => {
  const instituteId = accessSvc.requireInstituteScope(access);
  if (!roleHasPermission(access.role, PERMISSIONS.QUESTION_READ)) {
    throw AppError.forbidden('Your role does not have permission to list questions.');
  }

  const ctx = await accessSvc.resolveQuestionBankActorContext(access);
  const scopeFilter = accessSvc.buildQuestionReadScopeFilter({ ctx });
  const andConditions = [scopeFilter];

  if (query.status) andConditions.push({ status: query.status });
  if (query.subjectId) andConditions.push({ subjectId: query.subjectId });
  if (query.courseId) andConditions.push({ courseId: query.courseId });
  if (query.academicSessionId) andConditions.push({ academicSessionId: query.academicSessionId });
  if (query.branchId) {
    if (ctx.role === ROLES.BRANCH_ADMIN && !ctx.branchGrants.has(String(query.branchId))) {
      throw AppError.forbidden('Requested branch is outside your assigned scope.');
    }
    andConditions.push({ branchId: query.branchId });
  }
  if (query.chapterNumber !== undefined) andConditions.push({ chapterNumber: query.chapterNumber });
  if (query.topic) andConditions.push({ topic: new RegExp(escapeRegex(query.topic), 'i') });
  if (query.difficulty) andConditions.push({ difficulty: query.difficulty });
  if (query.questionType) andConditions.push({ questionType: query.questionType });
  if (query.createdBy) andConditions.push({ createdBy: query.createdBy });
  if (query.tag) andConditions.push({ tags: String(query.tag).trim().toLowerCase() });
  if (query.tags) {
    const tagList = String(query.tags)
      .split(',')
      .map((t) => t.trim().toLowerCase())
      .filter(Boolean);
    if (tagList.length > 0) andConditions.push({ tags: { $in: tagList } });
  }
  if (query.hasAttachments === true) {
    andConditions.push({
      $or: [
        { 'attachmentFileIds.0': { $exists: true } },
        { options: { $elemMatch: { attachmentFileId: { $ne: null } } } },
      ],
    });
  } else if (query.hasAttachments === false) {
    andConditions.push({
      $and: [
        { $or: [{ attachmentFileIds: { $exists: false } }, { attachmentFileIds: { $size: 0 } }] },
        { options: { $not: { $elemMatch: { attachmentFileId: { $ne: null } } } } },
      ],
    });
  }
  if (query.questionBankId) {
    const bank = await QuestionBank.findOne({ _id: query.questionBankId }).byTenant(instituteId).lean();
    if (!bank || !accessSvc.canActorReadBank({ access, ctx, bank })) {
      throw AppError.notFound('Question bank not found.');
    }
    const items = await QuestionBankItem.find({ questionBankId: bank._id }).byTenant(instituteId).select('questionId').lean();
    andConditions.push({ _id: { $in: items.map((i) => i.questionId) } });
  }
  if (query.excludeBankId) {
    const exBank = await QuestionBank.findOne({ _id: query.excludeBankId }).byTenant(instituteId).lean();
    if (!exBank || !accessSvc.canActorReadBank({ access, ctx, bank: exBank })) {
      throw AppError.notFound('Excluded question bank not found.');
    }
    const exItems = await QuestionBankItem.find({ questionBankId: exBank._id }).byTenant(instituteId).select('questionId').lean();
    if (exItems.length > 0) {
      andConditions.push({ _id: { $nin: exItems.map((i) => i.questionId) } });
    }
  }
  if (query.search) {
    const tokens = String(query.search).trim().split(/\s+/).filter(Boolean).slice(0, 6);
    for (const token of tokens) {
      const pattern = new RegExp(escapeRegex(token), 'i');
      andConditions.push({
        $or: [
          { questionText: pattern },
          { chapterTitle: pattern },
          { topic: pattern },
          { learningOutcome: pattern },
          { tags: pattern },
        ],
      });
    }
  }

  const filter = andConditions.length === 1 ? andConditions[0] : { $and: andConditions };
  const page = Number(query.page) || 1;
  const limit = Math.min(50, Number(query.limit) || 20);
  const sortField = ['createdAt', 'updatedAt', 'difficulty', 'marks', 'usageCount', 'version'].includes(query.sortBy)
    ? query.sortBy
    : 'createdAt';
  const sortDir = query.sortOrder === 'asc' ? 1 : -1;

  const findQuery = Question.find(filter)
    .byTenant(instituteId)
    .sort({ [sortField]: sortDir, _id: -1 })
    .skip((page - 1) * limit)
    .limit(limit);
  if (query.includeAnswerKey) findQuery.select('+answerKey +explanation');

  const [docs, total] = await Promise.all([findQuery, Question.countDocuments(filter).byTenant(instituteId)]);
  const questions = await hydrateQuestions(instituteId, docs, access, ctx, {
    includeAnswerKey: Boolean(query.includeAnswerKey),
  });

  return {
    questions,
    pagination: {
      page,
      limit,
      total,
      pages: Math.max(1, Math.ceil(total / limit)),
    },
  };
};

const updateQuestion = async ({ access, questionId, payload }) => {
  const instituteId = accessSvc.requireInstituteScope(access);
  const existing = await Question.findOne({ _id: questionId }).select('+answerKey +explanation').byTenant(instituteId);
  if (!existing) {
    throw AppError.notFound('Question not found.');
  }

  if (existing.status === QUESTION_STATUSES.ARCHIVED) {
    throw AppError.badRequest('Archived questions must be restored before editing.', {
      code: 'QUESTION_ARCHIVED',
    });
  }

  if (payload.expectedUpdatedAt && existing.updatedAt && new Date(payload.expectedUpdatedAt).getTime() !== existing.updatedAt.getTime()) {
    throw AppError.conflict('This question was updated by someone else. Refresh and try again.', {
      code: 'CONCURRENT_MODIFICATION',
    });
  }

  const ctx = await accessSvc.resolveQuestionBankActorContext(access);
  await accessSvc.assertCanMutateQuestion({
    access,
    ctx,
    question: existing,
    permission: PERMISSIONS.QUESTION_UPDATE,
  });

  const nextType = payload.questionType || existing.questionType;
  const nextTypeConfig =
    payload.typeConfig !== undefined
      ? { ...(existing.typeConfig?.toObject?.() || {}), ...payload.typeConfig }
      : existing.typeConfig;
  const nextOptions =
    payload.options !== undefined || payload.questionType !== undefined || payload.typeConfig !== undefined
      ? normalizeOptionsInput(nextType, payload.options !== undefined ? payload.options : existing.options, nextTypeConfig)
      : existing.options;
  const nextAnswerKey =
    payload.answerKey !== undefined || payload.options !== undefined || payload.questionType !== undefined || payload.typeConfig !== undefined
      ? normalizeAnswerKeyInput(nextType, payload.answerKey !== undefined ? payload.answerKey : existing.answerKey, nextOptions, nextTypeConfig)
      : existing.answerKey;

  const { allFileIds } = await accessSvc.validateAcademicAndFileReferences({
    access,
    ctx,
    payload: { ...payload, options: nextOptions },
    existing,
  });

  const nextSubjectId = payload.subjectId !== undefined ? payload.subjectId : existing.subjectId;
  const nextText = payload.questionText !== undefined ? payload.questionText : existing.questionText;

  if (!payload.allowDuplicate) {
    const sig = computeDuplicateSignature({
      subjectId: nextSubjectId,
      questionType: nextType,
      questionText: nextText,
      options: nextOptions,
      typeConfig: nextTypeConfig,
    });
    const dup = await Question.findOne({
      _id: { $ne: existing._id },
      duplicateSignature: sig,
      status: { $ne: QUESTION_STATUSES.ARCHIVED },
    })
      .byTenant(instituteId)
      .select('_id')
      .lean();
    if (dup) {
      throw AppError.conflict('An identical question already exists in this institute question bank.', {
        code: 'DUPLICATE_QUESTION',
        details: { duplicateQuestionId: String(dup._id) },
      });
    }
  }

  // Ensure initial v1 snapshot exists before advancing version if legacy/direct-created doc lacked one
  const v1Exists = await QuestionVersion.exists({ questionId: existing._id, version: existing.version }).byTenant(instituteId);
  if (!v1Exists) {
    await recordQuestionVersion({
      instituteId,
      question: existing,
      changeType: 'created',
      changeNote: 'Historical baseline snapshot',
      changedBy: existing.createdBy || access.userId,
    });
  }

  const scalarFields = [
    'branchId',
    'academicSessionId',
    'courseId',
    'subjectId',
    'chapterNumber',
    'chapterTitle',
    'topic',
    'learningOutcome',
    'questionType',
    'questionText',
    'explanation',
    'difficulty',
    'marks',
    'negativeMarks',
    'partialMarkingAllowed',
    'tags',
    'attachmentFileIds',
    'status',
  ];
  for (const field of scalarFields) {
    if (payload[field] !== undefined) existing[field] = payload[field];
  }
  if (payload.typeConfig !== undefined) {
    existing.typeConfig = { ...(existing.typeConfig?.toObject?.() || {}), ...payload.typeConfig };
  }
  existing.options = nextOptions;
  existing.answerKey = nextAnswerKey;
  existing.version = Number(existing.version || 1) + 1;
  existing.updatedBy = access.userId;

  await existing.save();

  await recordQuestionVersion({
    instituteId,
    question: existing,
    changeType: 'updated',
    changeNote: payload.changeNote || 'Question updated',
    changedBy: access.userId,
  });

  await bindQuestionFiles(instituteId, existing._id, allFileIds);

  const [hydrated] = await hydrateQuestions(instituteId, [existing], access, ctx, { includeAnswerKey: true });
  return hydrated;
};

const archiveQuestion = async ({ access, questionId }) => {
  const instituteId = accessSvc.requireInstituteScope(access);
  const existing = await Question.findOne({ _id: questionId }).select('+answerKey +explanation').byTenant(instituteId);
  if (!existing) throw AppError.notFound('Question not found.');

  const ctx = await accessSvc.resolveQuestionBankActorContext(access);
  await accessSvc.assertCanMutateQuestion({
    access,
    ctx,
    question: existing,
    permission: PERMISSIONS.QUESTION_ARCHIVE,
  });

  if (existing.status === QUESTION_STATUSES.ARCHIVED) {
    const [hydrated] = await hydrateQuestions(instituteId, [existing], access, ctx, { includeAnswerKey: true });
    return hydrated;
  }

  existing.status = QUESTION_STATUSES.ARCHIVED;
  existing.archivedAt = new Date();
  existing.archivedBy = access.userId;
  existing.version = Number(existing.version || 1) + 1;
  existing.updatedBy = access.userId;
  await existing.save();

  await recordQuestionVersion({
    instituteId,
    question: existing,
    changeType: 'archived',
    changeNote: 'Question archived',
    changedBy: access.userId,
  });

  const [hydrated] = await hydrateQuestions(instituteId, [existing], access, ctx, { includeAnswerKey: true });
  return hydrated;
};

const restoreQuestion = async ({ access, questionId }) => {
  const instituteId = accessSvc.requireInstituteScope(access);
  const existing = await Question.findOne({ _id: questionId }).select('+answerKey +explanation').byTenant(instituteId);
  if (!existing) throw AppError.notFound('Question not found.');

  const ctx = await accessSvc.resolveQuestionBankActorContext(access);
  await accessSvc.assertCanMutateQuestion({
    access,
    ctx,
    question: existing,
    permission: PERMISSIONS.QUESTION_UPDATE,
  });

  if (existing.status !== QUESTION_STATUSES.ARCHIVED) {
    throw AppError.badRequest('Only archived questions can be restored.', {
      code: 'INVALID_STATUS_TRANSITION',
    });
  }

  existing.status = QUESTION_STATUSES.DRAFT;
  existing.archivedAt = null;
  existing.archivedBy = null;
  existing.version = Number(existing.version || 1) + 1;
  existing.updatedBy = access.userId;
  await existing.save();

  await recordQuestionVersion({
    instituteId,
    question: existing,
    changeType: 'restored',
    changeNote: 'Question restored to draft',
    changedBy: access.userId,
  });

  const [hydrated] = await hydrateQuestions(instituteId, [existing], access, ctx, { includeAnswerKey: true });
  return hydrated;
};

const checkDuplicate = async ({ access, payload }) => {
  const instituteId = accessSvc.requireInstituteScope(access);
  if (!roleHasPermission(access.role, PERMISSIONS.QUESTION_READ)) {
    throw AppError.forbidden('Your role does not have permission to check question duplicates.');
  }

  const ctx = await accessSvc.resolveQuestionBankActorContext(access);
  const normalizedOptions = normalizeOptionsInput(payload.questionType, payload.options || []);
  const sig = computeDuplicateSignature({
    subjectId: payload.subjectId,
    questionType: payload.questionType,
    questionText: payload.questionText,
    options: normalizedOptions,
  });

  const filter = {
    duplicateSignature: sig,
    status: { $ne: QUESTION_STATUSES.ARCHIVED },
  };
  if (payload.excludeQuestionId) {
    filter._id = { $ne: payload.excludeQuestionId };
  }

  const docs = await Question.find(filter)
    .byTenant(instituteId)
    .select('_id subjectId branchId questionType questionText status createdBy createdAt')
    .sort({ createdAt: -1 })
    .limit(10)
    .lean();

  const matches = docs.map((doc) => {
    const readable = accessSvc.canActorReadQuestion({ access, ctx, question: doc });
    return {
      _id: String(doc._id),
      status: doc.status,
      questionType: doc.questionType,
      subjectId: doc.subjectId ? String(doc.subjectId) : null,
      createdAt: doc.createdAt,
      readable,
      questionText: readable ? doc.questionText : null,
    };
  });

  return {
    hasDuplicate: matches.length > 0,
    duplicateCount: matches.length,
    matches,
  };
};

const previewQuestion = async ({ access, questionId, includeAnswerKey = false }) => {
  const instituteId = accessSvc.requireInstituteScope(access);
  if (!roleHasPermission(access.role, PERMISSIONS.QUESTION_READ)) {
    throw AppError.forbidden('Your role does not have permission to preview questions.');
  }

  const ctx = await accessSvc.resolveQuestionBankActorContext(access);
  const query = Question.findOne({ _id: questionId }).byTenant(instituteId);
  if (includeAnswerKey) query.select('+answerKey +explanation');
  const doc = await query;

  if (!doc || !accessSvc.canActorReadQuestion({ access, ctx, question: doc })) {
    throw AppError.notFound('Question not found.');
  }

  const [hydrated] = await hydrateQuestions(instituteId, [doc], access, ctx, { includeAnswerKey });
  return {
    question: hydrated,
    previewMode: true,
    includeAnswerKey: Boolean(hydrated.answerKey),
  };
};

const listQuestionVersions = async ({ access, questionId }) => {
  const instituteId = accessSvc.requireInstituteScope(access);
  if (!roleHasPermission(access.role, PERMISSIONS.QUESTION_READ)) {
    throw AppError.forbidden('Your role does not have permission to inspect question history.');
  }

  const ctx = await accessSvc.resolveQuestionBankActorContext(access);
  const doc = await Question.findOne({ _id: questionId }).byTenant(instituteId).lean();
  if (!doc || !accessSvc.canActorReadQuestion({ access, ctx, question: doc })) {
    throw AppError.notFound('Question not found.');
  }

  const rows = await QuestionVersion.find({ questionId: doc._id })
    .byTenant(instituteId)
    .sort({ version: -1 })
    .lean();

  const userIds = [...new Set(rows.map((r) => r.changedBy).filter(Boolean).map(String))];
  const users = userIds.length ? await User.find({ _id: { $in: userIds }, instituteId }).select('fullName role').lean() : [];
  const userMap = new Map(users.map((u) => [String(u._id), u]));

  const versions = rows.map((row) => {
    const snap = row.snapshot ? { ...row.snapshot } : {};
    delete snap.answerKey;
    delete snap.explanation;
    const u = row.changedBy ? userMap.get(String(row.changedBy)) || null : null;
    return {
      _id: row._id,
      questionId: row.questionId,
      version: row.version,
      changeType: row.changeType,
      changeNote: row.changeNote,
      changedBy: row.changedBy,
      actor: u ? { id: String(u._id), fullName: u.fullName || 'Instructor', role: toCanonicalRole(u.role) || u.role } : null,
      createdAt: row.createdAt,
      summary: {
        questionType: snap.questionType,
        difficulty: snap.difficulty,
        marks: snap.marks,
        negativeMarks: snap.negativeMarks,
        status: snap.status,
        questionText: snap.questionText,
        optionCount: Array.isArray(snap.options) ? snap.options.length : 0,
      },
    };
  });

  return {
    questionId: String(doc._id),
    currentVersion: doc.version,
    usageCount: doc.usageCount || 0,
    status: doc.status,
    versions,
  };
};

const getQuestionVersion = async ({ access, questionId, version, includeAnswerKey = true }) => {
  const instituteId = accessSvc.requireInstituteScope(access);
  if (!roleHasPermission(access.role, PERMISSIONS.QUESTION_READ)) {
    throw AppError.forbidden('Your role does not have permission to view question version history.');
  }

  const ctx = await accessSvc.resolveQuestionBankActorContext(access);
  const question = await Question.findOne({ _id: questionId }).byTenant(instituteId).lean();
  if (!question || !accessSvc.canActorReadQuestion({ access, ctx, question })) {
    throw AppError.notFound('Question not found.');
  }

  const allowSecret = Boolean(includeAnswerKey) && accessSvc.canActorViewAnswerKey({ access, ctx, question });
  const verQuery = QuestionVersion.findOne({ questionId: question._id, version }).byTenant(instituteId);
  if (allowSecret) verQuery.select('+snapshot.answerKey +snapshot.explanation');
  const record = await verQuery.lean();
  if (!record) {
    throw AppError.notFound(`Question version ${version} was not found.`);
  }

  const snapshot = record.snapshot ? { ...record.snapshot } : {};
  if (!allowSecret) {
    delete snapshot.answerKey;
    delete snapshot.explanation;
  }

  const actorDoc = record.changedBy
    ? await User.findOne({ _id: record.changedBy, instituteId }).select('fullName role').lean()
    : null;

  return {
    _id: record._id,
    questionId: String(record.questionId),
    version: record.version,
    changeType: record.changeType,
    changeNote: record.changeNote,
    changedBy: record.changedBy,
    actor: actorDoc
      ? { id: String(actorDoc._id), fullName: actorDoc.fullName || 'Instructor', role: toCanonicalRole(actorDoc.role) || actorDoc.role }
      : null,
    createdAt: record.createdAt,
    snapshot,
  };
};

const restoreQuestionVersion = async ({ access, questionId, version, changeNote = '' }) => {
  const instituteId = accessSvc.requireInstituteScope(access);
  const existing = await Question.findOne({ _id: questionId }).select('+answerKey +explanation').byTenant(instituteId);
  if (!existing) {
    throw AppError.notFound('Question not found.');
  }

  if (existing.status === QUESTION_STATUSES.ARCHIVED) {
    throw AppError.badRequest('Restore the archived question before restoring a previous version.', {
      code: 'QUESTION_ARCHIVED',
    });
  }

  const ctx = await accessSvc.resolveQuestionBankActorContext(access);
  await accessSvc.assertCanMutateQuestion({
    access,
    ctx,
    question: existing,
    permission: PERMISSIONS.QUESTION_UPDATE,
  });

  const targetVer = await QuestionVersion.findOne({ questionId: existing._id, version })
    .select('+snapshot.answerKey +snapshot.explanation')
    .byTenant(instituteId)
    .lean();
  if (!targetVer || !targetVer.snapshot) {
    throw AppError.notFound(`Version ${version} does not exist for this question.`);
  }

  // Preserve current live version snapshot before advancing if missing
  const curExists = await QuestionVersion.exists({ questionId: existing._id, version: existing.version }).byTenant(instituteId);
  if (!curExists) {
    await recordQuestionVersion({
      instituteId,
      question: existing,
      changeType: 'updated',
      changeNote: 'Preserved snapshot prior to version restore',
      changedBy: access.userId,
    });
  }

  const snap = targetVer.snapshot;
  const { allFileIds } = await accessSvc.validateAcademicAndFileReferences({
    access,
    ctx,
    payload: {
      branchId: snap.branchId || null,
      academicSessionId: snap.academicSessionId || null,
      courseId: snap.courseId || null,
      subjectId: snap.subjectId || null,
      options: snap.options || [],
      attachmentFileIds: snap.attachmentFileIds || [],
    },
  });

  existing.branchId = snap.branchId || null;
  existing.academicSessionId = snap.academicSessionId || null;
  existing.courseId = snap.courseId || null;
  existing.subjectId = snap.subjectId || null;
  existing.chapterNumber = snap.chapterNumber ?? null;
  existing.chapterTitle = snap.chapterTitle || '';
  existing.topic = snap.topic || '';
  existing.learningOutcome = snap.learningOutcome || '';
  existing.questionType = snap.questionType;
  existing.questionText = snap.questionText;
  existing.options = snap.options || [];
  existing.typeConfig = snap.typeConfig || {};
  existing.answerKey = snap.answerKey || {};
  existing.explanation = snap.explanation || '';
  existing.difficulty = snap.difficulty;
  existing.marks = snap.marks;
  existing.negativeMarks = snap.negativeMarks || 0;
  existing.partialMarkingAllowed = Boolean(snap.partialMarkingAllowed);
  existing.tags = Array.isArray(snap.tags) ? [...snap.tags] : [];
  existing.attachmentFileIds = snap.attachmentFileIds || [];
  existing.status = snap.status === QUESTION_STATUSES.ARCHIVED ? QUESTION_STATUSES.DRAFT : snap.status || QUESTION_STATUSES.DRAFT;
  existing.version = Number(existing.version || 1) + 1;
  existing.updatedBy = access.userId;

  await existing.save();

  await recordQuestionVersion({
    instituteId,
    question: existing,
    changeType: 'restored',
    changeNote: changeNote || `Restored content from v${version}`,
    changedBy: access.userId,
  });

  await bindQuestionFiles(instituteId, existing._id, allFileIds);

  const [hydrated] = await hydrateQuestions(instituteId, [existing], access, ctx, { includeAnswerKey: true });
  return hydrated;
};

module.exports = {
  normalizeOptionsInput,
  normalizeAnswerKeyInput,
  buildSnapshotFromQuestion,
  recordQuestionVersion,
  hydrateQuestions,
  bindQuestionFiles,
  getMetadata,
  getSummary,
  checkDuplicate,
  createQuestion,
  getQuestionById,
  previewQuestion,
  listQuestionVersions,
  getQuestionVersion,
  restoreQuestionVersion,
  listQuestions,
  updateQuestion,
  archiveQuestion,
  restoreQuestion,
};
