// server/src/services/questionBank.service.js
// Business logic for Question Bank Collections & M:N QuestionBankItem associations (Module 26).

const AcademicSession = require('../models/AcademicSession');
const Branch = require('../models/Branch');
const Course = require('../models/Course');
const Question = require('../models/Question');
const { QUESTION_STATUSES } = Question;
const QuestionBank = require('../models/QuestionBank');
const { QUESTION_BANK_STATUS, QUESTION_BANK_VISIBILITY } = QuestionBank;
const QuestionBankItem = require('../models/QuestionBankItem');
const Subject = require('../models/Subject');
const User = require('../models/User');
const { PERMISSIONS, roleHasPermission } = require('../authorization/permissions');
const { ROLES, toCanonicalRole } = require('../authorization/roles');
const AppError = require('../utils/AppError');
const accessSvc = require('./questionBankAccess.service');
const questionService = require('./question.service');

const escapeRegex = (str) => String(str).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const formatBankCapabilities = ({ access, ctx, bank }) => {
  const isOwner = String(bank.ownerId) === ctx.userIdStr;
  const canMutate =
    access.role === ROLES.INSTITUTE_ADMIN ||
    (access.role === ROLES.BRANCH_ADMIN &&
      (isOwner ||
        (bank.visibility !== QUESTION_BANK_VISIBILITY.PRIVATE &&
          (!bank.branchId || ctx.branchGrants.has(String(bank.branchId)))))) ||
    (access.role === ROLES.TUTOR && isOwner);

  return {
    canEdit: canMutate && bank.status === QUESTION_BANK_STATUS.ACTIVE && roleHasPermission(access.role, PERMISSIONS.QUESTION_BANK_UPDATE),
    canArchive: canMutate && bank.status === QUESTION_BANK_STATUS.ACTIVE && roleHasPermission(access.role, PERMISSIONS.QUESTION_BANK_ARCHIVE),
    canRestore: canMutate && bank.status === QUESTION_BANK_STATUS.ARCHIVED && roleHasPermission(access.role, PERMISSIONS.QUESTION_BANK_UPDATE),
    canManageItems:
      canMutate && bank.status === QUESTION_BANK_STATUS.ACTIVE && roleHasPermission(access.role, PERMISSIONS.QUESTION_BANK_MANAGE_ITEMS),
  };
};

const hydrateBanks = async (instituteId, docs, access, ctx) => {
  if (!docs || docs.length === 0) return [];

  const branchIds = [...new Set(docs.map((d) => d.branchId).filter(Boolean).map(String))];
  const sessionIds = [...new Set(docs.map((d) => d.academicSessionId).filter(Boolean).map(String))];
  const courseIds = [...new Set(docs.map((d) => d.courseId).filter(Boolean).map(String))];
  const subjectIds = [...new Set(docs.map((d) => d.subjectId).filter(Boolean).map(String))];
  const ownerIds = [...new Set(docs.map((d) => d.ownerId).filter(Boolean).map(String))];

  const [branches, sessions, courses, subjects, owners] = await Promise.all([
    branchIds.length ? Branch.find({ _id: { $in: branchIds } }).byTenant(instituteId).select('name code').lean() : [],
    sessionIds.length ? AcademicSession.find({ _id: { $in: sessionIds } }).byTenant(instituteId).select('name sessionCode').lean() : [],
    courseIds.length ? Course.find({ _id: { $in: courseIds } }).byTenant(instituteId).select('name courseCode').lean() : [],
    subjectIds.length ? Subject.find({ _id: { $in: subjectIds } }).byTenant(instituteId).select('name subjectCode').lean() : [],
    ownerIds.length ? User.find({ _id: { $in: ownerIds }, instituteId }).select('fullName role').lean() : [],
  ]);

  const toMap = (arr) => new Map(arr.map((x) => [String(x._id), x]));
  const branchMap = toMap(branches);
  const sessionMap = toMap(sessions);
  const courseMap = toMap(courses);
  const subjectMap = toMap(subjects);
  const ownerMap = toMap(owners);

  return docs.map((doc) => {
    const plain = typeof doc.toObject === 'function' ? doc.toObject() : { ...doc };
    delete plain.clientRequestId;
    const owner = plain.ownerId ? ownerMap.get(String(plain.ownerId)) || null : null;

    return {
      ...plain,
      branch: plain.branchId ? branchMap.get(String(plain.branchId)) || null : null,
      academicSession: plain.academicSessionId ? sessionMap.get(String(plain.academicSessionId)) || null : null,
      course: plain.courseId ? courseMap.get(String(plain.courseId)) || null : null,
      subject: plain.subjectId ? subjectMap.get(String(plain.subjectId)) || null : null,
      owner: owner
        ? { id: String(owner._id), fullName: owner.fullName || 'Instructor', role: toCanonicalRole(owner.role) || owner.role }
        : null,
      capabilities: formatBankCapabilities({ access, ctx, bank: plain }),
    };
  });
};

const createQuestionBank = async ({ access, payload }) => {
  const instituteId = accessSvc.requireInstituteScope(access);
  if (!roleHasPermission(access.role, PERMISSIONS.QUESTION_BANK_CREATE)) {
    throw AppError.forbidden('Your role does not have permission to create question banks.');
  }

  const ctx = await accessSvc.resolveQuestionBankActorContext(access);

  if (payload.clientRequestId) {
    const dupReq = await QuestionBank.findOne({ createdBy: access.userId, clientRequestId: payload.clientRequestId }).byTenant(instituteId);
    if (dupReq) {
      const [hydrated] = await hydrateBanks(instituteId, [dupReq], access, ctx);
      return { questionBank: hydrated, deduplicated: true };
    }
  }

  await accessSvc.validateAcademicAndFileReferences({ access, ctx, payload });

  let bank;
  try {
    bank = await QuestionBank.create({
      instituteId,
      branchId: payload.branchId || null,
      academicSessionId: payload.academicSessionId || null,
      courseId: payload.courseId || null,
      subjectId: payload.subjectId || null,
      name: payload.name,
      description: payload.description || '',
      ownerId: access.userId,
      visibility: payload.visibility || QUESTION_BANK_VISIBILITY.DEPARTMENT,
      questionCount: 0,
      status: QUESTION_BANK_STATUS.ACTIVE,
      clientRequestId: payload.clientRequestId || null,
      createdBy: access.userId,
      updatedBy: access.userId,
    });
  } catch (err) {
    if (err && err.code === 11000) {
      if (payload.clientRequestId) {
        const raced = await QuestionBank.findOne({ createdBy: access.userId, clientRequestId: payload.clientRequestId }).byTenant(instituteId);
        if (raced) {
          const [hydrated] = await hydrateBanks(instituteId, [raced], access, ctx);
          return { questionBank: hydrated, deduplicated: true };
        }
      }
      throw AppError.conflict('You already have an active question bank with this name.', {
        code: 'DUPLICATE_QUESTION_BANK',
      });
    }
    throw err;
  }

  const [hydrated] = await hydrateBanks(instituteId, [bank], access, ctx);
  return { questionBank: hydrated, deduplicated: false };
};

const listQuestionBanks = async ({ access, query }) => {
  const instituteId = accessSvc.requireInstituteScope(access);
  if (!roleHasPermission(access.role, PERMISSIONS.QUESTION_BANK_READ)) {
    throw AppError.forbidden('Your role does not have permission to list question banks.');
  }

  const ctx = await accessSvc.resolveQuestionBankActorContext(access);
  const andConditions = [accessSvc.buildBankReadScopeFilter({ ctx })];

  if (query.status) andConditions.push({ status: query.status });
  if (query.visibility) andConditions.push({ visibility: query.visibility });
  if (query.subjectId) andConditions.push({ subjectId: query.subjectId });
  if (query.courseId) andConditions.push({ courseId: query.courseId });
  if (query.academicSessionId) andConditions.push({ academicSessionId: query.academicSessionId });
  if (query.ownerId) andConditions.push({ ownerId: query.ownerId });
  if (query.branchId) {
    if (ctx.role === ROLES.BRANCH_ADMIN && !ctx.branchGrants.has(String(query.branchId))) {
      throw AppError.forbidden('Requested branch is outside your assigned scope.');
    }
    andConditions.push({ branchId: query.branchId });
  }
  if (query.search) {
    const pattern = new RegExp(escapeRegex(query.search), 'i');
    andConditions.push({ $or: [{ name: pattern }, { description: pattern }] });
  }

  const filter = andConditions.length === 1 ? andConditions[0] : { $and: andConditions };
  const page = Number(query.page) || 1;
  const limit = Math.min(50, Number(query.limit) || 20);
  const sortField = ['createdAt', 'updatedAt', 'name', 'questionCount'].includes(query.sortBy) ? query.sortBy : 'createdAt';
  const sortDir = query.sortOrder === 'asc' ? 1 : -1;

  const [docs, total] = await Promise.all([
    QuestionBank.find(filter)
      .byTenant(instituteId)
      .sort({ [sortField]: sortDir, _id: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    QuestionBank.countDocuments(filter).byTenant(instituteId),
  ]);

  const questionBanks = await hydrateBanks(instituteId, docs, access, ctx);
  return {
    questionBanks,
    pagination: {
      page,
      limit,
      total,
      pages: Math.max(1, Math.ceil(total / limit)),
    },
  };
};

const getQuestionBankById = async ({ access, bankId, includeQuestions = true, includeAnswerKey = false }) => {
  const instituteId = accessSvc.requireInstituteScope(access);
  if (!roleHasPermission(access.role, PERMISSIONS.QUESTION_BANK_READ)) {
    throw AppError.forbidden('Your role does not have permission to view question banks.');
  }

  const ctx = await accessSvc.resolveQuestionBankActorContext(access);
  const doc = await QuestionBank.findOne({ _id: bankId }).byTenant(instituteId);
  if (!doc || !accessSvc.canActorReadBank({ access, ctx, bank: doc })) {
    throw AppError.notFound('Question bank not found.');
  }

  const [hydratedBank] = await hydrateBanks(instituteId, [doc], access, ctx);
  if (!includeQuestions) {
    return { questionBank: hydratedBank };
  }

  const bankItems = await QuestionBankItem.find({ questionBankId: doc._id })
    .byTenant(instituteId)
    .sort({ order: 1, addedAt: 1 })
    .lean();

  let items = [];
  if (bankItems.length > 0) {
    const qIds = bankItems.map((i) => i.questionId);
    const qQuery = Question.find({ _id: { $in: qIds } }).byTenant(instituteId);
    if (includeAnswerKey) qQuery.select('+answerKey +explanation');
    const qDocs = await qQuery;
    const readable = qDocs.filter((q) => accessSvc.canActorReadQuestion({ access, ctx, question: q }));
    const hydratedQs = await questionService.hydrateQuestions(instituteId, readable, access, ctx, { includeAnswerKey });
    const qMap = new Map(hydratedQs.map((q) => [String(q._id), q]));

    items = bankItems
      .map((bi) => {
        const q = qMap.get(String(bi.questionId));
        if (!q) return null;
        return {
          ...q,
          bankItemOrder: bi.order,
          bankAddedAt: bi.addedAt,
        };
      })
      .filter(Boolean);
  }

  return {
    questionBank: hydratedBank,
    items,
  };
};

const updateQuestionBank = async ({ access, bankId, payload }) => {
  const instituteId = accessSvc.requireInstituteScope(access);
  const existing = await QuestionBank.findOne({ _id: bankId }).byTenant(instituteId);
  if (!existing) throw AppError.notFound('Question bank not found.');

  if (existing.status === QUESTION_BANK_STATUS.ARCHIVED) {
    throw AppError.badRequest('Archived question banks must be restored before editing.', {
      code: 'QUESTION_BANK_ARCHIVED',
    });
  }

  if (payload.expectedUpdatedAt && existing.updatedAt && new Date(payload.expectedUpdatedAt).getTime() !== existing.updatedAt.getTime()) {
    throw AppError.conflict('This question bank was updated by someone else. Refresh and try again.', {
      code: 'CONCURRENT_MODIFICATION',
    });
  }

  const ctx = await accessSvc.resolveQuestionBankActorContext(access);
  await accessSvc.assertCanMutateBank({
    access,
    ctx,
    bank: existing,
    permission: PERMISSIONS.QUESTION_BANK_UPDATE,
  });

  await accessSvc.validateAcademicAndFileReferences({ access, ctx, payload, existing });

  const fields = ['name', 'description', 'branchId', 'academicSessionId', 'courseId', 'subjectId', 'visibility'];
  for (const field of fields) {
    if (payload[field] !== undefined) existing[field] = payload[field];
  }
  existing.updatedBy = access.userId;

  try {
    await existing.save();
  } catch (err) {
    if (err && err.code === 11000) {
      throw AppError.conflict('You already have an active question bank with this name.', {
        code: 'DUPLICATE_QUESTION_BANK',
      });
    }
    throw err;
  }

  const [hydrated] = await hydrateBanks(instituteId, [existing], access, ctx);
  return hydrated;
};

const archiveQuestionBank = async ({ access, bankId }) => {
  const instituteId = accessSvc.requireInstituteScope(access);
  const existing = await QuestionBank.findOne({ _id: bankId }).byTenant(instituteId);
  if (!existing) throw AppError.notFound('Question bank not found.');

  const ctx = await accessSvc.resolveQuestionBankActorContext(access);
  await accessSvc.assertCanMutateBank({
    access,
    ctx,
    bank: existing,
    permission: PERMISSIONS.QUESTION_BANK_ARCHIVE,
  });

  if (existing.status === QUESTION_BANK_STATUS.ARCHIVED) {
    const [hydrated] = await hydrateBanks(instituteId, [existing], access, ctx);
    return hydrated;
  }

  existing.status = QUESTION_BANK_STATUS.ARCHIVED;
  existing.archivedAt = new Date();
  existing.archivedBy = access.userId;
  existing.updatedBy = access.userId;
  await existing.save();

  const [hydrated] = await hydrateBanks(instituteId, [existing], access, ctx);
  return hydrated;
};

const restoreQuestionBank = async ({ access, bankId }) => {
  const instituteId = accessSvc.requireInstituteScope(access);
  const existing = await QuestionBank.findOne({ _id: bankId }).byTenant(instituteId);
  if (!existing) throw AppError.notFound('Question bank not found.');

  const ctx = await accessSvc.resolveQuestionBankActorContext(access);
  await accessSvc.assertCanMutateBank({
    access,
    ctx,
    bank: existing,
    permission: PERMISSIONS.QUESTION_BANK_UPDATE,
  });

  if (existing.status !== QUESTION_BANK_STATUS.ARCHIVED) {
    throw AppError.badRequest('Only archived question banks can be restored.', {
      code: 'INVALID_STATUS_TRANSITION',
    });
  }

  existing.status = QUESTION_BANK_STATUS.ACTIVE;
  existing.archivedAt = null;
  existing.archivedBy = null;
  existing.updatedBy = access.userId;

  try {
    await existing.save();
  } catch (err) {
    if (err && err.code === 11000) {
      throw AppError.conflict('Cannot restore: an active question bank with this name already exists.', {
        code: 'DUPLICATE_QUESTION_BANK',
      });
    }
    throw err;
  }

  const [hydrated] = await hydrateBanks(instituteId, [existing], access, ctx);
  return hydrated;
};

const addQuestionsToBank = async ({ access, bankId, questionIds }) => {
  const instituteId = accessSvc.requireInstituteScope(access);
  const bank = await QuestionBank.findOne({ _id: bankId }).byTenant(instituteId);
  if (!bank) throw AppError.notFound('Question bank not found.');
  if (bank.status === QUESTION_BANK_STATUS.ARCHIVED) {
    throw AppError.badRequest('Cannot modify items in an archived question bank.', {
      code: 'QUESTION_BANK_ARCHIVED',
    });
  }

  const ctx = await accessSvc.resolveQuestionBankActorContext(access);
  await accessSvc.assertCanMutateBank({
    access,
    ctx,
    bank,
    permission: PERMISSIONS.QUESTION_BANK_MANAGE_ITEMS,
  });

  const uniqueQIds = [...new Set(questionIds.map(String))];
  const qDocs = await Question.find({ _id: { $in: uniqueQIds } }).byTenant(instituteId).lean();
  const qMap = new Map(qDocs.map((q) => [String(q._id), q]));

  for (const qId of uniqueQIds) {
    const qDoc = qMap.get(qId);
    if (!qDoc || !accessSvc.canActorReadQuestion({ access, ctx, question: qDoc })) {
      throw AppError.notFound(`Question ${qId} was not found or is outside your access scope.`);
    }
    if (qDoc.status === QUESTION_STATUSES.ARCHIVED) {
      throw AppError.badRequest('Archived questions cannot be added to a question bank. Restore them first.', {
        code: 'QUESTION_ARCHIVED',
      });
    }
  }

  const existingItems = await QuestionBankItem.find({ questionBankId: bank._id })
    .byTenant(instituteId)
    .select('questionId order')
    .lean();
  const existingSet = new Set(existingItems.map((i) => String(i.questionId)));
  let nextOrder = existingItems.reduce((max, item) => Math.max(max, Number(item.order || 0)), 0) + 1;

  const addedQuestionIds = [];
  for (const qId of uniqueQIds) {
    if (existingSet.has(qId)) continue;
    await QuestionBankItem.create({
      instituteId,
      questionBankId: bank._id,
      questionId: qId,
      order: nextOrder,
      addedBy: access.userId,
    });
    nextOrder += 1;
    addedQuestionIds.push(qId);
  }

  const totalCount = await QuestionBankItem.countDocuments({ questionBankId: bank._id }).byTenant(instituteId);
  bank.questionCount = totalCount;
  bank.updatedBy = access.userId;
  await bank.save();

  const [hydrated] = await hydrateBanks(instituteId, [bank], access, ctx);
  return {
    questionBank: hydrated,
    addedCount: addedQuestionIds.length,
    skippedCount: uniqueQIds.length - addedQuestionIds.length,
    addedQuestionIds,
  };
};

const removeQuestionFromBank = async ({ access, bankId, questionId }) => {
  const instituteId = accessSvc.requireInstituteScope(access);
  const bank = await QuestionBank.findOne({ _id: bankId }).byTenant(instituteId);
  if (!bank) throw AppError.notFound('Question bank not found.');
  if (bank.status === QUESTION_BANK_STATUS.ARCHIVED) {
    throw AppError.badRequest('Cannot modify items in an archived question bank.', {
      code: 'QUESTION_BANK_ARCHIVED',
    });
  }

  const ctx = await accessSvc.resolveQuestionBankActorContext(access);
  await accessSvc.assertCanMutateBank({
    access,
    ctx,
    bank,
    permission: PERMISSIONS.QUESTION_BANK_MANAGE_ITEMS,
  });

  const removed = await QuestionBankItem.deleteOne({
    questionBankId: bank._id,
    questionId,
  }).byTenant(instituteId);

  if (!removed || removed.deletedCount === 0) {
    throw AppError.notFound('Question is not associated with this question bank.');
  }

  bank.questionCount = await QuestionBankItem.countDocuments({ questionBankId: bank._id }).byTenant(instituteId);
  bank.updatedBy = access.userId;
  await bank.save();

  const [hydrated] = await hydrateBanks(instituteId, [bank], access, ctx);
  return { questionBank: hydrated };
};

const reorderBankQuestions = async ({ access, bankId, orderedQuestionIds }) => {
  const instituteId = accessSvc.requireInstituteScope(access);
  const bank = await QuestionBank.findOne({ _id: bankId }).byTenant(instituteId);
  if (!bank) throw AppError.notFound('Question bank not found.');
  if (bank.status === QUESTION_BANK_STATUS.ARCHIVED) {
    throw AppError.badRequest('Cannot reorder items in an archived question bank.', {
      code: 'QUESTION_BANK_ARCHIVED',
    });
  }

  const ctx = await accessSvc.resolveQuestionBankActorContext(access);
  await accessSvc.assertCanMutateBank({
    access,
    ctx,
    bank,
    permission: PERMISSIONS.QUESTION_BANK_MANAGE_ITEMS,
  });

  const existingItems = await QuestionBankItem.find({ questionBankId: bank._id }).byTenant(instituteId).lean();
  const itemByQuestionId = new Map(existingItems.map((i) => [String(i.questionId), i]));

  const dedupedOrder = [...new Set(orderedQuestionIds.map(String))];
  for (const qId of dedupedOrder) {
    if (!itemByQuestionId.has(qId)) {
      throw AppError.badRequest(`Question ${qId} does not belong to this question bank.`, {
        code: 'INVALID_BANK_ITEM',
      });
    }
  }

  const remainingIds = existingItems
    .map((i) => String(i.questionId))
    .filter((qId) => !dedupedOrder.includes(qId));
  const finalSequence = [...dedupedOrder, ...remainingIds];

  await Promise.all(
    finalSequence.map((qId, idx) =>
      QuestionBankItem.updateOne(
        { questionBankId: bank._id, questionId: qId },
        { $set: { order: idx + 1 } }
      ).byTenant(instituteId)
    )
  );

  bank.updatedBy = access.userId;
  await bank.save();

  return getQuestionBankById({ access, bankId, includeQuestions: true });
};

module.exports = {
  createQuestionBank,
  listQuestionBanks,
  getQuestionBankById,
  updateQuestionBank,
  archiveQuestionBank,
  restoreQuestionBank,
  addQuestionsToBank,
  removeQuestionFromBank,
  reorderBankQuestions,
};
