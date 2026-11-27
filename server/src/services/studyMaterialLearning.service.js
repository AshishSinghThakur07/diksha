// server/src/services/studyMaterialLearning.service.js
// Learning experience services: bookmarks, recently accessed tracking, subject/chapter summaries,
// learning dashboard, offline eligibility, and reconnect revalidation (Module 23).

const StudyMaterial = require('../models/StudyMaterial');
const StudyMaterialBookmark = require('../models/StudyMaterialBookmark');
const StudyMaterialAccessLog = require('../models/StudyMaterialAccessLog');
const Subject = require('../models/Subject');
const { MATERIAL_STATUS, MATERIAL_TYPES } = StudyMaterial;
const { PERMISSIONS, roleHasPermission } = require('../authorization/permissions');
const AppError = require('../utils/AppError');
const accessSvc = require('./studyMaterialAccess.service');
const { hydrateMaterials } = require('./studyMaterial.service');
const { ensureFreshStudyMaterials } = require('../jobs/studyMaterialScheduler');

const MAX_OFFLINE_FILE_BYTES = 25 * 1024 * 1024; // 25 MB browser Cache Storage per-file safety cap

const assertCanReadLearning = (access) => {
  accessSvc.requireInstituteScope(access);
  if (!roleHasPermission(access.role, PERMISSIONS.STUDY_MATERIAL_READ)) {
    throw AppError.forbidden('Your role does not have permission to access study materials.');
  }
};

const loadAuthorizedPublishedMaterial = async ({ access, materialId }) => {
  const instituteId = accessSvc.requireInstituteScope(access);
  assertCanReadLearning(access);
  await ensureFreshStudyMaterials(instituteId);

  const doc = await StudyMaterial.findOne({ _id: materialId, status: { $ne: MATERIAL_STATUS.DELETED } }).byTenant(instituteId);
  if (!doc) throw AppError.notFound('Study material not found.');

  const ctx = await accessSvc.resolveMaterialActorContext(access);
  if (!accessSvc.canActorReadMaterial({ access, ctx, material: doc })) {
    throw AppError.forbidden('You do not have permission to access this study material.');
  }
  return { instituteId, doc, ctx };
};

const attachUserLearningFlags = async (instituteId, userId, hydratedList) => {
  if (!hydratedList.length) return [];
  const matIds = hydratedList.map((m) => m._id);
  const [bookmarks, logs] = await Promise.all([
    StudyMaterialBookmark.find({ userId, materialId: { $in: matIds } }).byTenant(instituteId).select('materialId createdAt').lean(),
    StudyMaterialAccessLog.find({ userId, materialId: { $in: matIds } }).byTenant(instituteId).select('materialId lastAccessedAt accessCount').lean(),
  ]);
  const bookmarkMap = new Map(bookmarks.map((b) => [String(b.materialId), b.createdAt]));
  const logMap = new Map(logs.map((l) => [String(l.materialId), l]));

  return hydratedList.map((m) => {
    const id = String(m._id);
    const log = logMap.get(id);
    const sizeBytes = m.file?.sizeBytes || 0;
    const offlineEligible =
      m.status === MATERIAL_STATUS.PUBLISHED &&
      m.materialType === MATERIAL_TYPES.FILE &&
      Boolean(m.file?.id) &&
      sizeBytes <= MAX_OFFLINE_FILE_BYTES;

    return {
      ...m,
      isBookmarked: bookmarkMap.has(id),
      bookmarkedAt: bookmarkMap.get(id) || null,
      lastAccessedAt: log?.lastAccessedAt || null,
      accessCount: log?.accessCount || 0,
      offlineEligible,
    };
  });
};

const addBookmark = async ({ access, materialId }) => {
  const { instituteId, doc } = await loadAuthorizedPublishedMaterial({ access, materialId });
  if (doc.status !== MATERIAL_STATUS.PUBLISHED) {
    throw AppError.badRequest('Only published study materials can be bookmarked.');
  }

  const bookmark = await StudyMaterialBookmark.findOneAndUpdate(
    { userId: access.userId, materialId: doc._id },
    { $setOnInsert: { userId: access.userId, materialId: doc._id } },
    { upsert: true, new: true, setDefaultsOnInsert: true }
  ).byTenant(instituteId);

  return {
    materialId: String(doc._id),
    bookmarked: true,
    bookmarkedAt: bookmark.createdAt,
  };
};

const removeBookmark = async ({ access, materialId }) => {
  const instituteId = accessSvc.requireInstituteScope(access);
  assertCanReadLearning(access);

  await StudyMaterialBookmark.findOneAndDelete({
    userId: access.userId,
    materialId,
  }).byTenant(instituteId);

  return {
    materialId: String(materialId),
    bookmarked: false,
  };
};

const listBookmarks = async ({ access, query = {} }) => {
  const instituteId = accessSvc.requireInstituteScope(access);
  assertCanReadLearning(access);
  await ensureFreshStudyMaterials(instituteId);

  const ctx = await accessSvc.resolveMaterialActorContext(access);
  const scopeFilter = accessSvc.buildMaterialReadScopeFilter({ ctx });
  const page = Number(query.page) || 1;
  const limit = Math.min(50, Number(query.limit) || 20);

  const bookmarkDocs = await StudyMaterialBookmark.find({ userId: access.userId })
    .byTenant(instituteId)
    .sort({ createdAt: -1 })
    .select('materialId createdAt')
    .lean();

  if (bookmarkDocs.length === 0) {
    return { bookmarks: [], pagination: { page, limit, total: 0, pages: 1 } };
  }

  const orderedIds = bookmarkDocs.map((b) => b.materialId);
  const matFilter = {
    ...scopeFilter,
    _id: { $in: orderedIds },
    status: MATERIAL_STATUS.PUBLISHED,
  };
  if (query.subjectId) matFilter.subjectId = query.subjectId;
  if (query.category) matFilter.category = query.category;
  if (query.search) {
    const escaped = String(query.search).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const regex = new RegExp(escaped, 'i');
    matFilter.$and = [
      ...(matFilter.$and || []),
      { $or: [{ title: regex }, { description: regex }, { chapterTitle: regex }, { topic: regex }] },
    ];
  }

  const authorizedDocs = await StudyMaterial.find(matFilter).byTenant(instituteId);
  const byId = new Map(authorizedDocs.map((d) => [String(d._id), d]));
  const sortedAuthorized = orderedIds.map((id) => byId.get(String(id))).filter(Boolean);

  const total = sortedAuthorized.length;
  const pagedDocs = sortedAuthorized.slice((page - 1) * limit, page * limit);
  const hydrated = await hydrateMaterials(instituteId, pagedDocs, access, ctx);
  const enriched = await attachUserLearningFlags(instituteId, access.userId, hydrated);

  return {
    bookmarks: enriched,
    pagination: { page, limit, total, pages: Math.max(1, Math.ceil(total / limit)) },
  };
};

const recordAccess = async ({ access, materialId }) => {
  const { instituteId, doc } = await loadAuthorizedPublishedMaterial({ access, materialId });
  if (doc.status !== MATERIAL_STATUS.PUBLISHED) {
    throw AppError.badRequest('Access tracking applies only to published materials.');
  }

  const now = new Date();
  const log = await StudyMaterialAccessLog.findOneAndUpdate(
    { userId: access.userId, materialId: doc._id },
    {
      $setOnInsert: { userId: access.userId, materialId: doc._id },
      $set: { lastAccessedAt: now },
      $inc: { accessCount: 1 },
    },
    { upsert: true, new: true, setDefaultsOnInsert: true }
  ).byTenant(instituteId);

  return {
    materialId: String(doc._id),
    lastAccessedAt: log.lastAccessedAt,
    accessCount: log.accessCount,
  };
};

const listRecentMaterials = async ({ access, query = {} }) => {
  const instituteId = accessSvc.requireInstituteScope(access);
  assertCanReadLearning(access);
  await ensureFreshStudyMaterials(instituteId);

  const ctx = await accessSvc.resolveMaterialActorContext(access);
  const scopeFilter = accessSvc.buildMaterialReadScopeFilter({ ctx });
  const page = Number(query.page) || 1;
  const limit = Math.min(50, Number(query.limit) || 12);

  const logs = await StudyMaterialAccessLog.find({ userId: access.userId })
    .byTenant(instituteId)
    .sort({ lastAccessedAt: -1 })
    .limit(200)
    .select('materialId lastAccessedAt accessCount')
    .lean();

  if (logs.length === 0) {
    return { recent: [], pagination: { page, limit, total: 0, pages: 1 } };
  }

  const orderedIds = logs.map((l) => l.materialId);
  const authorizedDocs = await StudyMaterial.find({
    ...scopeFilter,
    _id: { $in: orderedIds },
    status: MATERIAL_STATUS.PUBLISHED,
  }).byTenant(instituteId);

  const byId = new Map(authorizedDocs.map((d) => [String(d._id), d]));
  const sortedAuthorized = orderedIds.map((id) => byId.get(String(id))).filter(Boolean);

  const total = sortedAuthorized.length;
  const pagedDocs = sortedAuthorized.slice((page - 1) * limit, page * limit);
  const hydrated = await hydrateMaterials(instituteId, pagedDocs, access, ctx);
  const enriched = await attachUserLearningFlags(instituteId, access.userId, hydrated);

  return {
    recent: enriched,
    pagination: { page, limit, total, pages: Math.max(1, Math.ceil(total / limit)) },
  };
};

const getSubjectsSummary = async ({ access }) => {
  const instituteId = accessSvc.requireInstituteScope(access);
  assertCanReadLearning(access);
  await ensureFreshStudyMaterials(instituteId);

  const ctx = await accessSvc.resolveMaterialActorContext(access);
  const scopeFilter = { ...accessSvc.buildMaterialReadScopeFilter({ ctx }), status: MATERIAL_STATUS.PUBLISHED };

  const docs = await StudyMaterial.find(scopeFilter)
    .byTenant(instituteId)
    .select('subjectId courseId chapterNumber chapterTitle topic publishedAt')
    .lean();

  const subjectIds = [...new Set(docs.map((d) => d.subjectId).filter(Boolean).map(String))];
  const subjectDocs = subjectIds.length
    ? await Subject.find({ _id: { $in: subjectIds }, archivedAt: null })
        .byTenant(instituteId)
        .select('name subjectCode description')
        .lean()
    : [];
  const subjectMap = new Map(subjectDocs.map((s) => [String(s._id), s]));

  const buckets = new Map();
  let generalCount = 0;

  for (const d of docs) {
    if (!d.subjectId) {
      generalCount += 1;
      continue;
    }
    const sid = String(d.subjectId);
    if (!subjectMap.has(sid)) continue;
    if (!buckets.has(sid)) {
      const subj = subjectMap.get(sid);
      buckets.set(sid, {
        subjectId: sid,
        name: subj.name,
        subjectCode: subj.subjectCode || '',
        description: subj.description || '',
        materialCount: 0,
        chapters: new Map(),
        latestPublishedAt: null,
      });
    }
    const entry = buckets.get(sid);
    entry.materialCount += 1;
    if (d.publishedAt && (!entry.latestPublishedAt || new Date(d.publishedAt) > new Date(entry.latestPublishedAt))) {
      entry.latestPublishedAt = d.publishedAt;
    }
    const chKey = `${d.chapterNumber || 0}::${(d.chapterTitle || '').trim()}`;
    if (d.chapterNumber || d.chapterTitle) {
      if (!entry.chapters.has(chKey)) {
        entry.chapters.set(chKey, {
          chapterNumber: d.chapterNumber || null,
          chapterTitle: (d.chapterTitle || '').trim() || `Chapter ${d.chapterNumber}`,
          count: 0,
        });
      }
      entry.chapters.get(chKey).count += 1;
    }
  }

  const subjects = [...buckets.values()]
    .map((b) => ({
      subjectId: b.subjectId,
      name: b.name,
      subjectCode: b.subjectCode,
      description: b.description,
      materialCount: b.materialCount,
      chapterCount: b.chapters.size,
      chapters: [...b.chapters.values()].sort((a, c) => (a.chapterNumber || 9999) - (c.chapterNumber || 9999)),
      latestPublishedAt: b.latestPublishedAt,
    }))
    .sort((a, b) => a.name.localeCompare(b.name));

  return { subjects, generalMaterialsCount: generalCount };
};

const getLearningDashboard = async ({ access }) => {
  const instituteId = accessSvc.requireInstituteScope(access);
  assertCanReadLearning(access);
  await ensureFreshStudyMaterials(instituteId);

  const ctx = await accessSvc.resolveMaterialActorContext(access);
  const scopeFilter = { ...accessSvc.buildMaterialReadScopeFilter({ ctx }), status: MATERIAL_STATUS.PUBLISHED };

  const [recentRes, bookmarksRes, subjectsRes, latestDocs, totalAvailable, totalLogsCount, totalBookmarksCount] =
    await Promise.all([
      listRecentMaterials({ access, query: { page: 1, limit: 6 } }),
      listBookmarks({ access, query: { page: 1, limit: 6 } }),
      getSubjectsSummary({ access }),
      StudyMaterial.find(scopeFilter).byTenant(instituteId).sort({ publishedAt: -1, createdAt: -1 }).limit(6),
      StudyMaterial.countDocuments(scopeFilter).byTenant(instituteId),
      StudyMaterialAccessLog.find({ userId: access.userId }).byTenant(instituteId).select('accessCount').lean(),
      StudyMaterialBookmark.countDocuments({ userId: access.userId }).byTenant(instituteId),
    ]);

  const hydratedLatest = await hydrateMaterials(instituteId, latestDocs, access, ctx);
  const recentlyPublished = await attachUserLearningFlags(instituteId, access.userId, hydratedLatest);

  const totalAccessEvents = totalLogsCount.reduce((sum, l) => sum + (l.accessCount || 0), 0);

  return {
    continueLearning: recentRes.recent[0] || recentlyPublished[0] || null,
    recentMaterials: recentRes.recent,
    recentlyPublished,
    bookmarkedMaterials: bookmarksRes.bookmarks,
    subjects: subjectsRes.subjects,
    generalMaterialsCount: subjectsRes.generalMaterialsCount,
    activitySummary: {
      availableMaterialsCount: totalAvailable,
      subjectsCount: subjectsRes.subjects.length,
      accessedMaterialsCount: totalLogsCount.length,
      totalAccessEvents,
      bookmarkCount: totalBookmarksCount,
    },
  };
};

const listOfflineEligible = async ({ access, query = {} }) => {
  const instituteId = accessSvc.requireInstituteScope(access);
  assertCanReadLearning(access);
  await ensureFreshStudyMaterials(instituteId);

  const ctx = await accessSvc.resolveMaterialActorContext(access);
  const scopeFilter = {
    ...accessSvc.buildMaterialReadScopeFilter({ ctx }),
    status: MATERIAL_STATUS.PUBLISHED,
    materialType: MATERIAL_TYPES.FILE,
  };
  if (query.subjectId) scopeFilter.subjectId = query.subjectId;
  if (query.category) scopeFilter.category = query.category;

  const page = Number(query.page) || 1;
  const limit = Math.min(50, Number(query.limit) || 20);

  const [docs, total] = await Promise.all([
    StudyMaterial.find(scopeFilter)
      .byTenant(instituteId)
      .sort({ publishedAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit),
    StudyMaterial.countDocuments(scopeFilter).byTenant(instituteId),
  ]);

  const hydrated = await hydrateMaterials(instituteId, docs, access, ctx);
  const enriched = await attachUserLearningFlags(instituteId, access.userId, hydrated);

  return {
    materials: enriched.filter((m) => m.offlineEligible),
    maxOfflineFileBytes: MAX_OFFLINE_FILE_BYTES,
    pagination: { page, limit, total, pages: Math.max(1, Math.ceil(total / limit)) },
  };
};

const revalidateOfflineMaterials = async ({ access, items = [] }) => {
  const instituteId = accessSvc.requireInstituteScope(access);
  assertCanReadLearning(access);
  await ensureFreshStudyMaterials(instituteId);

  if (!items.length) return { results: [] };

  const ctx = await accessSvc.resolveMaterialActorContext(access);
  const ids = [...new Set(items.map((i) => String(i.materialId)))];
  const docs = await StudyMaterial.find({ _id: { $in: ids }, status: { $ne: MATERIAL_STATUS.DELETED } }).byTenant(instituteId);
  const byId = new Map(docs.map((d) => [String(d._id), d]));
  const hydratedAll = await hydrateMaterials(instituteId, docs, access, ctx);
  const hydratedById = new Map(hydratedAll.map((d) => [String(d._id), d]));

  const results = items.map((item) => {
    const id = String(item.materialId);
    const doc = byId.get(id);
    if (!doc || doc.status !== MATERIAL_STATUS.PUBLISHED || !accessSvc.canActorReadMaterial({ access, ctx, material: doc })) {
      return { materialId: id, status: 'revoked_or_deleted', material: null };
    }
    const savedMs = item.savedUpdatedAt ? new Date(item.savedUpdatedAt).getTime() : 0;
    const serverMs = doc.updatedAt ? new Date(doc.updatedAt).getTime() : 0;
    const isUpdated = savedMs > 0 && serverMs > savedMs;
    return {
      materialId: id,
      status: isUpdated ? 'updated' : 'valid',
      material: hydratedById.get(id) || null,
    };
  });

  return { results };
};

module.exports = {
  MAX_OFFLINE_FILE_BYTES,
  attachUserLearningFlags,
  addBookmark,
  removeBookmark,
  listBookmarks,
  recordAccess,
  listRecentMaterials,
  getSubjectsSummary,
  getLearningDashboard,
  listOfflineEligible,
  revalidateOfflineMaterials,
};
