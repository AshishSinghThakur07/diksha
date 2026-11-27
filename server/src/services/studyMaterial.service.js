// server/src/services/studyMaterial.service.js
// Core business logic, academic reference binding, lifecycle transitions, search/library queries, and Module 21 integration (Module 22).

const AcademicSession = require('../models/AcademicSession');
const Batch = require('../models/Batch');
const Branch = require('../models/Branch');
const Course = require('../models/Course');
const File = require('../models/File');
const Institute = require('../models/Institute');
const StudyMaterial = require('../models/StudyMaterial');
const Subject = require('../models/Subject');
const User = require('../models/User');
const {
  MATERIAL_STATUS,
  MATERIAL_TYPES,
  AUDIENCE_TYPES,
  DIFFICULTY_LEVELS,
  MATERIAL_LANGUAGES,
  DEFAULT_STUDY_MATERIAL_CATEGORIES,
} = StudyMaterial;
const { PERMISSIONS, roleHasPermission } = require('../authorization/permissions');
const { ROLES, toCanonicalRole } = require('../authorization/roles');
const AppError = require('../utils/AppError');
const fileStorageService = require('./fileStorage.service');
const accessSvc = require('./studyMaterialAccess.service');
const { ensureFreshStudyMaterials } = require('../jobs/studyMaterialScheduler');
const { onStudyMaterialPublished, onStudyMaterialScheduled } = require('./studyMaterialHooks.service');

const escapeRegex = (str) => String(str).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const formatCapabilities = ({ access, ctx, material }) => {
  const isCreator = String(material.createdBy) === ctx.userIdStr;
  const isStaff = access.role === ROLES.INSTITUTE_ADMIN ||
    (access.role === ROLES.BRANCH_ADMIN &&
      (isCreator || !material.branchId || ctx.branchGrants.has(String(material.branchId))));
  const tutorCreator = access.role === ROLES.TUTOR && isCreator;
  const canModify = (isStaff || tutorCreator) && material.status !== MATERIAL_STATUS.DELETED;

  return {
    canEdit: canModify && roleHasPermission(access.role, PERMISSIONS.STUDY_MATERIAL_UPDATE),
    canPublish:
      canModify &&
      [MATERIAL_STATUS.DRAFT, MATERIAL_STATUS.SCHEDULED, MATERIAL_STATUS.ARCHIVED].includes(material.status) &&
      roleHasPermission(access.role, PERMISSIONS.STUDY_MATERIAL_PUBLISH),
    canUnpublish:
      canModify &&
      [MATERIAL_STATUS.PUBLISHED, MATERIAL_STATUS.SCHEDULED].includes(material.status) &&
      roleHasPermission(access.role, PERMISSIONS.STUDY_MATERIAL_PUBLISH),
    canArchive:
      canModify &&
      material.status !== MATERIAL_STATUS.ARCHIVED &&
      roleHasPermission(access.role, PERMISSIONS.STUDY_MATERIAL_ARCHIVE),
    canRestore:
      (isStaff || tutorCreator) &&
      [MATERIAL_STATUS.ARCHIVED, MATERIAL_STATUS.DELETED].includes(material.status) &&
      roleHasPermission(access.role, PERMISSIONS.STUDY_MATERIAL_UPDATE),
    canDelete:
      (isStaff || tutorCreator) &&
      material.status !== MATERIAL_STATUS.DELETED &&
      roleHasPermission(access.role, PERMISSIONS.STUDY_MATERIAL_DELETE),
    canDownload:
      material.materialType === MATERIAL_TYPES.FILE && Boolean(material.fileId),
  };
};

const hydrateMaterials = async (instituteId, docs, access, ctx) => {
  if (!docs || docs.length === 0) return [];

  const sessionIds = [...new Set(docs.map((d) => d.academicSessionId).filter(Boolean).map(String))];
  const courseIds = [...new Set(docs.map((d) => d.courseId).filter(Boolean).map(String))];
  const subjectIds = [...new Set(docs.map((d) => d.subjectId).filter(Boolean).map(String))];
  const branchIds = [...new Set(docs.map((d) => d.branchId).filter(Boolean).map(String))];
  const batchIds = [...new Set(docs.flatMap((d) => d.batchIds || []).filter(Boolean).map(String))];
  const fileIds = [...new Set(docs.map((d) => d.fileId).filter(Boolean).map(String))];
  const creatorIds = [...new Set(docs.map((d) => d.createdBy).filter(Boolean).map(String))];

  const [sessions, courses, subjects, branches, batches, files, creators] = await Promise.all([
    sessionIds.length
      ? AcademicSession.find({ _id: { $in: sessionIds } }).byTenant(instituteId).select('name sessionCode').lean()
      : [],
    courseIds.length
      ? Course.find({ _id: { $in: courseIds } }).byTenant(instituteId).select('name courseCode').lean()
      : [],
    subjectIds.length
      ? Subject.find({ _id: { $in: subjectIds } }).byTenant(instituteId).select('name subjectCode').lean()
      : [],
    branchIds.length
      ? Branch.find({ _id: { $in: branchIds } }).byTenant(instituteId).select('name code').lean()
      : [],
    batchIds.length
      ? Batch.find({ _id: { $in: batchIds } }).byTenant(instituteId).select('name batchCode').lean()
      : [],
    fileIds.length
      ? File.find({ _id: { $in: fileIds } }).byTenant(instituteId).select('originalName mimeType sizeBytes extension status storageProvider').lean()
      : [],
    creatorIds.length
      ? User.find({ _id: { $in: creatorIds }, instituteId }).select('fullName role').lean()
      : [],
  ]);

  const toMap = (arr) => new Map(arr.map((x) => [String(x._id), x]));
  const sessionMap = toMap(sessions);
  const courseMap = toMap(courses);
  const subjectMap = toMap(subjects);
  const branchMap = toMap(branches);
  const batchMap = toMap(batches);
  const fileMap = toMap(files);
  const creatorMap = toMap(creators);

  return docs.map((doc) => {
    const plain = typeof doc.toObject === 'function' ? doc.toObject() : { ...doc };
    const f = plain.fileId ? fileMap.get(String(plain.fileId)) || null : null;
    const u = plain.createdBy ? creatorMap.get(String(plain.createdBy)) || null : null;

    return {
      ...plain,
      branch: plain.branchId ? branchMap.get(String(plain.branchId)) || null : null,
      academicSession: plain.academicSessionId ? sessionMap.get(String(plain.academicSessionId)) || null : null,
      course: plain.courseId ? courseMap.get(String(plain.courseId)) || null : null,
      subject: plain.subjectId ? subjectMap.get(String(plain.subjectId)) || null : null,
      batches: (plain.batchIds || []).map((id) => batchMap.get(String(id))).filter(Boolean),
      file: f
        ? {
            id: String(f._id),
            originalName: f.originalName,
            mimeType: f.mimeType,
            sizeBytes: f.sizeBytes,
            extension: f.extension,
            status: f.status,
            storageProvider: f.storageProvider,
          }
        : null,
      creator: u
        ? {
            id: String(u._id),
            fullName: u.fullName || 'DIKSHA Instructor',
            role: toCanonicalRole(u.role) || u.role,
          }
        : null,
      capabilities: formatCapabilities({ access, ctx, material: plain }),
    };
  });
};

const getMetadata = async ({ access, institute }) => {
  const instituteId = accessSvc.requireInstituteScope(access);
  const ctx = await accessSvc.resolveMaterialActorContext(access);

  const instDoc =
    institute?.settings?.studyMaterialCategories
      ? institute
      : await Institute.findById(instituteId).select('settings.studyMaterialCategories').lean();

  const categories =
    Array.isArray(instDoc?.settings?.studyMaterialCategories) && instDoc.settings.studyMaterialCategories.length > 0
      ? instDoc.settings.studyMaterialCategories
      : [...DEFAULT_STUDY_MATERIAL_CATEGORIES];

  const batchFilter =
    ctx.role === ROLES.BRANCH_ADMIN
      ? { branchId: { $in: [...ctx.branchGrants] }, archivedAt: null }
      : ctx.role === ROLES.TUTOR
        ? { _id: { $in: [...ctx.assignedBatchIds] }, archivedAt: null }
        : ctx.role === ROLES.STUDENT
          ? { _id: { $in: [...ctx.enrolledBatchIds] }, archivedAt: null }
          : ctx.role === ROLES.PARENT
            ? { _id: { $in: [...ctx.childBatchIds] }, archivedAt: null }
            : { archivedAt: null };

  const branchFilter =
    ctx.role === ROLES.BRANCH_ADMIN
      ? { _id: { $in: [...ctx.branchGrants] }, archivedAt: null }
      : ctx.role === ROLES.TUTOR
        ? { _id: { $in: [...ctx.tutorBranchIds] }, archivedAt: null }
        : { archivedAt: null };

  const [sessions, courses, subjects, batches, branches] = await Promise.all([
    AcademicSession.find({ archivedAt: null }).byTenant(instituteId).select('name sessionCode isCurrent status').sort({ startDate: -1 }).lean(),
    Course.find({ archivedAt: null }).byTenant(instituteId).select('name courseCode status').sort({ name: 1 }).lean(),
    Subject.find({ archivedAt: null }).byTenant(instituteId).select('name subjectCode status').sort({ name: 1 }).lean(),
    Batch.find(batchFilter).byTenant(instituteId).select('name batchCode branchId').sort({ name: 1 }).lean(),
    Branch.find(branchFilter).byTenant(instituteId).select('name code').sort({ name: 1 }).lean(),
  ]);

  return {
    categories,
    materialTypes: Object.values(MATERIAL_TYPES),
    audienceTypes: Object.values(AUDIENCE_TYPES),
    difficultyLevels: DIFFICULTY_LEVELS,
    languages: MATERIAL_LANGUAGES,
    statuses: Object.values(MATERIAL_STATUS),
    sessions,
    courses,
    subjects,
    batches,
    branches,
  };
};

const createMaterial = async ({ access, payload }) => {
  const instituteId = accessSvc.requireInstituteScope(access);
  if (!roleHasPermission(access.role, PERMISSIONS.STUDY_MATERIAL_CREATE)) {
    throw AppError.forbidden('Your role does not have permission to create study materials.');
  }

  if (payload.clientRequestId) {
    const existingDup = await StudyMaterial.findOne({
      createdBy: access.userId,
      clientRequestId: payload.clientRequestId,
    }).byTenant(instituteId);
    if (existingDup) {
      const ctx = await accessSvc.resolveMaterialActorContext(access);
      const [hydrated] = await hydrateMaterials(instituteId, [existingDup], access, ctx);
      return { material: hydrated, deduplicated: true };
    }
  }

  if (payload.status === MATERIAL_STATUS.PUBLISHED || payload.status === MATERIAL_STATUS.SCHEDULED) {
    if (!roleHasPermission(access.role, PERMISSIONS.STUDY_MATERIAL_PUBLISH)) {
      throw AppError.forbidden('Your role does not have permission to publish or schedule study materials.');
    }
  }

  if (payload.status === MATERIAL_STATUS.SCHEDULED && (!payload.scheduledAt || payload.scheduledAt.getTime() <= Date.now())) {
    throw AppError.badRequest('Scheduled publication timestamp must be in the future.', {
      code: 'INVALID_SCHEDULE_TIME',
    });
  }

  const ctx = await accessSvc.resolveMaterialActorContext(access);
  const { fileDoc } = await accessSvc.validateAcademicAndActorWrite({ access, ctx, payload });

  const now = new Date();
  let material;
  try {
    material = await StudyMaterial.create({
      instituteId,
      branchId: payload.branchId || null,
      academicSessionId: payload.academicSessionId || null,
      courseId: payload.courseId || null,
      subjectId: payload.subjectId || null,
      chapterNumber: payload.chapterNumber ?? null,
      chapterTitle: payload.chapterTitle || '',
      topic: payload.topic || '',
      category: payload.category || 'Class Notes',
      title: payload.title,
      description: payload.description || '',
      materialType: payload.materialType,
      fileId: payload.materialType === MATERIAL_TYPES.FILE ? payload.fileId : null,
      externalUrl: payload.materialType === MATERIAL_TYPES.FILE ? null : payload.externalUrl,
      audienceType: payload.audienceType,
      batchIds: payload.batchIds || [],
      studentIds: payload.studentIds || [],
      parentVisible: Boolean(payload.parentVisible),
      tags: payload.tags || [],
      language: payload.language || 'en',
      difficultyLevel: payload.difficultyLevel || 'all',
      status: payload.status || MATERIAL_STATUS.DRAFT,
      scheduledAt: payload.status === MATERIAL_STATUS.SCHEDULED ? payload.scheduledAt : null,
      publishedAt: payload.status === MATERIAL_STATUS.PUBLISHED ? now : null,
      clientRequestId: payload.clientRequestId || null,
      createdBy: access.userId,
      updatedBy: access.userId,
    });
  } catch (err) {
    if (err && err.code === 11000 && payload.clientRequestId) {
      const raced = await StudyMaterial.findOne({
        createdBy: access.userId,
        clientRequestId: payload.clientRequestId,
      }).byTenant(instituteId);
      if (raced) {
        const [hydrated] = await hydrateMaterials(instituteId, [raced], access, ctx);
        return { material: hydrated, deduplicated: true };
      }
    }
    throw err;
  }

  // Link Module 21 File -> StudyMaterial if unassigned
  if (fileDoc && (fileDoc.resourceTypeRef === 'None' || !fileDoc.resourceId)) {
    await File.updateOne(
      { _id: fileDoc._id },
      {
        $set: {
          resourceTypeRef: 'StudyMaterial',
          resourceId: material._id,
          accessLevel: 'restricted',
        },
      }
    ).byTenant(instituteId);
  }

  const [hydrated] = await hydrateMaterials(instituteId, [material], access, ctx);
  if (material.status === MATERIAL_STATUS.PUBLISHED) {
    await onStudyMaterialPublished(material);
  } else if (material.status === MATERIAL_STATUS.SCHEDULED) {
    await onStudyMaterialScheduled(material);
  }
  return { material: hydrated, deduplicated: false };
};

const getMaterialById = async ({ access, materialId }) => {
  const instituteId = accessSvc.requireInstituteScope(access);
  if (!roleHasPermission(access.role, PERMISSIONS.STUDY_MATERIAL_READ)) {
    throw AppError.forbidden('Your role does not have permission to view study materials.');
  }

  await ensureFreshStudyMaterials(instituteId);

  const doc = await StudyMaterial.findOne({ _id: materialId, status: { $ne: MATERIAL_STATUS.DELETED } }).byTenant(instituteId);
  if (!doc) {
    throw AppError.notFound('Study material not found.');
  }

  const ctx = await accessSvc.resolveMaterialActorContext(access);
  if (!accessSvc.canActorReadMaterial({ access, ctx, material: doc })) {
    throw AppError.forbidden('You do not have permission to access this study material.');
  }

  const [hydrated] = await hydrateMaterials(instituteId, [doc], access, ctx);
  return hydrated;
};

const updateMaterial = async ({ access, materialId, payload }) => {
  const instituteId = accessSvc.requireInstituteScope(access);
  const existing = await StudyMaterial.findOne({ _id: materialId, status: { $ne: MATERIAL_STATUS.DELETED } }).byTenant(instituteId);
  if (!existing) {
    throw AppError.notFound('Study material not found.');
  }

  if (payload.expectedUpdatedAt && existing.updatedAt && new Date(payload.expectedUpdatedAt).getTime() !== existing.updatedAt.getTime()) {
    throw new AppError(409, 'This study material was updated by someone else. Please refresh and try again.', {
      code: 'CONCURRENT_MODIFICATION',
    });
  }

  const ctx = await accessSvc.resolveMaterialActorContext(access);
  await accessSvc.assertCanMutateMaterial({
    access,
    ctx,
    material: existing,
    permission: PERMISSIONS.STUDY_MATERIAL_UPDATE,
  });

  const { fileDoc } = await accessSvc.validateAcademicAndActorWrite({
    access,
    ctx,
    payload,
    existing,
  });

  const editableFields = [
    'title',
    'description',
    'branchId',
    'academicSessionId',
    'courseId',
    'subjectId',
    'chapterNumber',
    'chapterTitle',
    'topic',
    'category',
    'materialType',
    'fileId',
    'externalUrl',
    'audienceType',
    'batchIds',
    'studentIds',
    'parentVisible',
    'tags',
    'language',
    'difficultyLevel',
    'scheduledAt',
  ];

  const previousFileId = existing.fileId ? String(existing.fileId) : null;

  for (const field of editableFields) {
    if (payload[field] !== undefined) {
      existing[field] = payload[field];
    }
  }
  existing.updatedBy = access.userId;
  await existing.save();

  const nextFileId = existing.fileId ? String(existing.fileId) : null;
  if (previousFileId && previousFileId !== nextFileId) {
    const stillUsedElsewhere = await StudyMaterial.exists({
      _id: { $ne: existing._id },
      fileId: previousFileId,
      status: { $in: [MATERIAL_STATUS.DRAFT, MATERIAL_STATUS.SCHEDULED, MATERIAL_STATUS.PUBLISHED] },
    }).byTenant(instituteId);
    if (!stillUsedElsewhere) {
      await File.updateOne(
        { _id: previousFileId, resourceTypeRef: 'StudyMaterial', resourceId: existing._id },
        { $set: { resourceTypeRef: 'None', resourceId: null } }
      ).byTenant(instituteId);
    }
  }

  if (fileDoc && (fileDoc.resourceTypeRef === 'None' || !fileDoc.resourceId)) {
    await File.updateOne(
      { _id: fileDoc._id },
      { $set: { resourceTypeRef: 'StudyMaterial', resourceId: existing._id, accessLevel: 'restricted' } }
    ).byTenant(instituteId);
  }

  const [hydrated] = await hydrateMaterials(instituteId, [existing], access, ctx);
  return hydrated;
};

const softDeleteMaterial = async ({ access, materialId }) => {
  const instituteId = accessSvc.requireInstituteScope(access);
  const existing = await StudyMaterial.findOne({ _id: materialId, status: { $ne: MATERIAL_STATUS.DELETED } }).byTenant(instituteId);
  if (!existing) {
    throw AppError.notFound('Study material not found.');
  }

  const ctx = await accessSvc.resolveMaterialActorContext(access);
  await accessSvc.assertCanMutateMaterial({
    access,
    ctx,
    material: existing,
    permission: PERMISSIONS.STUDY_MATERIAL_DELETE,
  });

  existing.status = MATERIAL_STATUS.DELETED;
  existing.deletedAt = new Date();
  existing.deletedBy = access.userId;
  existing.updatedBy = access.userId;
  await existing.save();

  return { deletedMaterialId: String(existing._id), status: existing.status };
};

const listMaterials = async ({ access, query, mode = 'all' }) => {
  const instituteId = accessSvc.requireInstituteScope(access);
  if (!roleHasPermission(access.role, PERMISSIONS.STUDY_MATERIAL_READ)) {
    throw AppError.forbidden('Your role does not have permission to browse study materials.');
  }

  await ensureFreshStudyMaterials(instituteId);

  const ctx = await accessSvc.resolveMaterialActorContext(access);
  if (access.role === ROLES.BRANCH_ADMIN && ctx.branchGrants.size === 0) {
    throw AppError.forbidden('You must be assigned to at least one branch to list study materials.', {
      code: 'BRANCH_ACCESS_REQUIRED',
    });
  }

  const scopeFilter = accessSvc.buildMaterialReadScopeFilter({ ctx });
  const filter = { ...scopeFilter };

  if (mode === 'my_library') {
    filter.status = MATERIAL_STATUS.PUBLISHED;
  } else if (mode === 'my_uploads') {
    filter.createdBy = access.userId;
    filter.status = query.status || { $ne: MATERIAL_STATUS.DELETED };
  } else if (query.status) {
    if (query.status !== MATERIAL_STATUS.PUBLISHED && [ROLES.STUDENT, ROLES.PARENT].includes(ctx.role)) {
      throw AppError.forbidden('Students and parents can only view published study materials.');
    }
    filter.status = query.status;
  }

  if (query.subjectId) {
    await accessSvc.assertCanBrowseSubject({ instituteId, subjectId: query.subjectId });
    filter.subjectId = query.subjectId;
  }
  if (query.courseId) filter.courseId = query.courseId;
  if (query.academicSessionId) filter.academicSessionId = query.academicSessionId;
  if (query.batchId) {
    await accessSvc.assertCanBrowseBatch({ access, ctx, batchId: query.batchId });
    filter.batchIds = query.batchId;
  }
  if (query.branchId) {
    if (ctx.role === ROLES.BRANCH_ADMIN && !ctx.branchGrants.has(String(query.branchId))) {
      throw AppError.forbidden('Requested branch is outside your assigned scope.');
    }
    filter.branchId = query.branchId;
  }
  if (query.category) filter.category = query.category;
  if (query.materialType) filter.materialType = query.materialType;
  if (query.language) filter.language = query.language;
  if (query.difficultyLevel) filter.difficultyLevel = query.difficultyLevel;
  if (query.chapterTitle) {
    filter.chapterTitle = new RegExp(escapeRegex(query.chapterTitle), 'i');
  }
  if (query.createdBy && accessSvc.isStaffAdmin(ctx.role)) {
    filter.createdBy = query.createdBy;
  }
  if (query.fromDate || query.toDate) {
    const dateCond = {};
    if (query.fromDate) dateCond.$gte = new Date(query.fromDate);
    if (query.toDate) dateCond.$lte = new Date(query.toDate);
    filter.createdAt = dateCond;
  }
  if (query.search) {
    const pattern = new RegExp(escapeRegex(query.search), 'i');
    filter.$and = [
      ...(filter.$and || []),
      { $or: [{ title: pattern }, { description: pattern }, { chapterTitle: pattern }, { topic: pattern }, { tags: pattern }] },
    ];
  }

  const page = Number(query.page) || 1;
  const limit = Math.min(100, Number(query.limit) || 20);
  const sortDir = query.sortOrder === 'asc' ? 1 : -1;
  const sortField = ['publishedAt', 'createdAt', 'title', 'chapterNumber'].includes(query.sortBy)
    ? query.sortBy
    : 'publishedAt';

  const [docs, total] = await Promise.all([
    StudyMaterial.find(filter)
      .byTenant(instituteId)
      .sort({ [sortField]: sortDir, createdAt: -1, _id: -1 })
      .skip((page - 1) * limit)
      .limit(limit),
    StudyMaterial.countDocuments(filter).byTenant(instituteId),
  ]);

  const materials = await hydrateMaterials(instituteId, docs, access, ctx);
  return {
    materials,
    pagination: {
      page,
      limit,
      total,
      pages: Math.max(1, Math.ceil(total / limit)),
    },
  };
};

const getAuthorizedResourceAccess = async ({ access, institute, materialId }) => {
  const instituteId = accessSvc.requireInstituteScope(access);
  if (!roleHasPermission(access.role, PERMISSIONS.STUDY_MATERIAL_READ)) {
    throw AppError.forbidden('Your role does not have permission to access study materials.');
  }

  await ensureFreshStudyMaterials(instituteId);

  const doc = await StudyMaterial.findOne({ _id: materialId, status: { $ne: MATERIAL_STATUS.DELETED } }).byTenant(instituteId);
  if (!doc) {
    throw AppError.notFound('Study material not found.');
  }

  const ctx = await accessSvc.resolveMaterialActorContext(access);
  if (!accessSvc.canActorReadMaterial({ access, ctx, material: doc })) {
    throw AppError.forbidden('You do not have permission to access this study material resource.');
  }

  if (doc.materialType === MATERIAL_TYPES.FILE) {
    if (!doc.fileId) {
      throw AppError.notFound('Attached file record is missing.');
    }
    const fileAccess = await fileStorageService.issueFileAccessUrl({
      access,
      institute,
      fileId: String(doc.fileId),
    });
    return {
      materialId: String(doc._id),
      materialType: doc.materialType,
      title: doc.title,
      fileAccess,
    };
  }

  return {
    materialId: String(doc._id),
    materialType: doc.materialType,
    title: doc.title,
    externalUrl: doc.externalUrl,
  };
};

const publishMaterial = async ({ access, materialId, payload = {} }) => {
  const instituteId = accessSvc.requireInstituteScope(access);
  const existing = await StudyMaterial.findOne({ _id: materialId, status: { $ne: MATERIAL_STATUS.DELETED } }).byTenant(instituteId);
  if (!existing) throw AppError.notFound('Study material not found.');

  const ctx = await accessSvc.resolveMaterialActorContext(access);
  await accessSvc.assertCanMutateMaterial({
    access,
    ctx,
    material: existing,
    permission: PERMISSIONS.STUDY_MATERIAL_PUBLISH,
  });

  if (existing.status === MATERIAL_STATUS.ARCHIVED) {
    throw AppError.badRequest('Archived study materials must be restored before publishing.', {
      code: 'INVALID_STATUS_TRANSITION',
    });
  }

  if (payload.scheduledAt) {
    if (new Date(payload.scheduledAt).getTime() <= Date.now()) {
      throw AppError.badRequest('Scheduled publication timestamp must be in the future.', {
        code: 'INVALID_SCHEDULE_TIME',
      });
    }
    existing.status = MATERIAL_STATUS.SCHEDULED;
    existing.scheduledAt = new Date(payload.scheduledAt);
    existing.publishedAt = null;
  } else {
    existing.status = MATERIAL_STATUS.PUBLISHED;
    existing.scheduledAt = null;
    existing.publishedAt = existing.publishedAt || new Date();
  }

  existing.updatedBy = access.userId;
  await existing.save();

  if (existing.status === MATERIAL_STATUS.PUBLISHED) {
    await onStudyMaterialPublished(existing);
  } else if (existing.status === MATERIAL_STATUS.SCHEDULED) {
    await onStudyMaterialScheduled(existing);
  }

  const [hydrated] = await hydrateMaterials(instituteId, [existing], access, ctx);
  return hydrated;
};

const unpublishMaterial = async ({ access, materialId }) => {
  const instituteId = accessSvc.requireInstituteScope(access);
  const existing = await StudyMaterial.findOne({ _id: materialId, status: { $ne: MATERIAL_STATUS.DELETED } }).byTenant(instituteId);
  if (!existing) throw AppError.notFound('Study material not found.');

  const ctx = await accessSvc.resolveMaterialActorContext(access);
  await accessSvc.assertCanMutateMaterial({
    access,
    ctx,
    material: existing,
    permission: PERMISSIONS.STUDY_MATERIAL_PUBLISH,
  });

  if (![MATERIAL_STATUS.PUBLISHED, MATERIAL_STATUS.SCHEDULED].includes(existing.status)) {
    throw AppError.badRequest('Only published or scheduled materials can be unpublished back to draft.', {
      code: 'INVALID_STATUS_TRANSITION',
    });
  }

  existing.status = MATERIAL_STATUS.DRAFT;
  existing.scheduledAt = null;
  existing.updatedBy = access.userId;
  await existing.save();

  const [hydrated] = await hydrateMaterials(instituteId, [existing], access, ctx);
  return hydrated;
};

const archiveMaterial = async ({ access, materialId }) => {
  const instituteId = accessSvc.requireInstituteScope(access);
  const existing = await StudyMaterial.findOne({ _id: materialId, status: { $ne: MATERIAL_STATUS.DELETED } }).byTenant(instituteId);
  if (!existing) throw AppError.notFound('Study material not found.');

  const ctx = await accessSvc.resolveMaterialActorContext(access);
  await accessSvc.assertCanMutateMaterial({
    access,
    ctx,
    material: existing,
    permission: PERMISSIONS.STUDY_MATERIAL_ARCHIVE,
  });

  if (existing.status === MATERIAL_STATUS.ARCHIVED) {
    const [hydrated] = await hydrateMaterials(instituteId, [existing], access, ctx);
    return hydrated;
  }

  existing.status = MATERIAL_STATUS.ARCHIVED;
  existing.archivedAt = new Date();
  existing.archivedBy = access.userId;
  existing.scheduledAt = null;
  existing.updatedBy = access.userId;
  await existing.save();

  const [hydrated] = await hydrateMaterials(instituteId, [existing], access, ctx);
  return hydrated;
};

const restoreMaterial = async ({ access, materialId }) => {
  const instituteId = accessSvc.requireInstituteScope(access);
  const existing = await StudyMaterial.findOne({ _id: materialId }).byTenant(instituteId);
  if (!existing) throw AppError.notFound('Study material not found.');

  const ctx = await accessSvc.resolveMaterialActorContext(access);
  await accessSvc.assertCanMutateMaterial({
    access,
    ctx,
    material: existing,
    permission: PERMISSIONS.STUDY_MATERIAL_UPDATE,
  });

  if (![MATERIAL_STATUS.ARCHIVED, MATERIAL_STATUS.DELETED].includes(existing.status)) {
    throw AppError.badRequest('Only archived or deleted study materials can be restored.', {
      code: 'INVALID_STATUS_TRANSITION',
    });
  }

  // Verify referenced Module 21 file still exists and is active before restoring file-backed materials
  if (existing.materialType === MATERIAL_TYPES.FILE && existing.fileId) {
    const activeFile = await File.findOne({ _id: existing.fileId, status: 'active' }).byTenant(instituteId).select('_id').lean();
    if (!activeFile) {
      throw AppError.badRequest('Cannot restore material because its underlying file is deleted or missing.', {
        code: 'FILE_UNAVAILABLE_FOR_RESTORE',
      });
    }
  }

  existing.status = MATERIAL_STATUS.DRAFT;
  existing.archivedAt = null;
  existing.archivedBy = null;
  existing.deletedAt = null;
  existing.deletedBy = null;
  existing.scheduledAt = null;
  existing.updatedBy = access.userId;
  await existing.save();

  const [hydrated] = await hydrateMaterials(instituteId, [existing], access, ctx);
  return hydrated;
};

const updateCategories = async ({ access, categories }) => {
  const instituteId = accessSvc.requireInstituteScope(access);
  if (!roleHasPermission(access.role, PERMISSIONS.STUDY_MATERIAL_MANAGE_CATEGORIES)) {
    throw AppError.forbidden('Only institute administrators may configure study material categories.');
  }
  const deduplicated = [...new Set(categories.map((c) => c.trim()).filter(Boolean))];
  const updated = await Institute.findOneAndUpdate(
    { _id: instituteId },
    { $set: { 'settings.studyMaterialCategories': deduplicated } },
    { new: true }
  ).select('settings.studyMaterialCategories').lean();
  if (!updated) throw AppError.notFound('Institute not found.');
  return updated.settings.studyMaterialCategories;
};

module.exports = {
  getMetadata,
  createMaterial,
  getMaterialById,
  updateMaterial,
  softDeleteMaterial,
  listMaterials,
  getAuthorizedResourceAccess,
  publishMaterial,
  unpublishMaterial,
  archiveMaterial,
  restoreMaterial,
  updateCategories,
  hydrateMaterials,
};
