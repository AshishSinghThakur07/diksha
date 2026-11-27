// server/src/services/announcement.service.js
// Comprehensive Announcements Management business logic (Module 19):
// CRUD, configurable categories, audience targeting, publishing/scheduling lifecycle,
// personalized feeds, idempotent read receipts & acknowledgements, attachment auth, and audit trail.

const Announcement = require('../models/Announcement');
const AnnouncementReceipt = require('../models/AnnouncementReceipt');
const AnnouncementEvent = require('../models/AnnouncementEvent');
const AcademicSession = require('../models/AcademicSession');
const Batch = require('../models/Batch');
const Branch = require('../models/Branch');
const Institute = require('../models/Institute');
const User = require('../models/User');
const AppError = require('../utils/AppError');
const { PERMISSIONS } = require('../authorization/permissions');
const { ROLES, toCanonicalRole } = require('../authorization/roles');
const { decide, REASONS, batchScopeFilter } = require('../authorization/accessContext');
const { ensureFreshAnnouncements } = require('../jobs/announcementScheduler');
const {
  validateTargetAudience,
  resolveCallerVisibilityContext,
  buildFeedVisibilityFilter,
  resolveExpectedAudienceUsers,
  loadTutorAssignedBatchIds,
} = require('./announcementAudience.service');
const {
  saveAnnouncementAttachment,
  getAttachmentForDownload,
  deleteAttachmentRecord,
  cleanupAnnouncementAttachments,
} = require('./announcementAttachments.service');
const {
  onAnnouncementPublished,
  onAnnouncementScheduled,
  onAnnouncementAcknowledged,
} = require('./announcementHooks.service');
const {
  parse,
  objectIdSchema,
  createAnnouncementSchema,
  updateAnnouncementSchema,
  publishActionSchema,
  listAnnouncementsQuerySchema,
} = require('../validators/announcement.validator');

const {
  ANNOUNCEMENT_STATUS,
  ANNOUNCEMENT_PRIORITY,
  AUDIENCE_TYPE,
  DEFAULT_ANNOUNCEMENT_CATEGORIES,
} = Announcement;
const { RECEIPT_STATUS } = AnnouncementReceipt;

const escapeRegex = (str) => String(str).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const formatUserRef = (u) =>
  u
    ? {
        id: String(u._id),
        fullName: u.fullName || u.name || [u.firstName, u.lastName].filter(Boolean).join(' ').trim() || u.email || 'User',
        role: toCanonicalRole(u.role) || u.role,
      }
    : null;

const assertBranchWriteAllowed = async (access, permission, branchId = null) => {
  if (
    !access.isInstituteWide &&
    access.role === ROLES.BRANCH_ADMIN &&
    access.branchGrants.size === 0 &&
    permission !== PERMISSIONS.ANNOUNCEMENT_READ
  ) {
    throw AppError.forbidden('You must be assigned to an active branch to manage announcements.', {
      code: 'BRANCH_ACCESS_REQUIRED',
    });
  }
  const branch = branchId
    ? await Branch.findOne({ _id: branchId }).byTenant(access.instituteId).select('instituteId status').lean()
    : null;
  const decision = decide(access, permission, branch);
  if (!decision.allowed) {
    if (decision.reason === REASONS.BRANCH_SUSPENDED) {
      throw AppError.forbidden('This branch is suspended.', { code: 'BRANCH_SUSPENDED' });
    }
    if (decision.reason === REASONS.BRANCH_ARCHIVED) {
      throw AppError.forbidden('This branch is archived.', { code: 'BRANCH_ARCHIVED' });
    }
    if (decision.reason === REASONS.OUT_OF_SCOPE) {
      throw AppError.notFound('Branch not found.');
    }
    throw AppError.forbidden('You do not have permission to perform this action.');
  }
};

const assertCanManageAnnouncement = (access, ann) => {
  if (access.role === ROLES.INSTITUTE_ADMIN) return;
  if (access.role === ROLES.BRANCH_ADMIN) {
    if (ann.branchId && !access.branchGrants.has(String(ann.branchId))) {
      throw AppError.notFound('Announcement not found.');
    }
    if (!ann.branchId && String(ann.createdBy) !== String(access.userId)) {
      throw AppError.forbidden('Branch administrators cannot modify institute-wide announcements created by owners.');
    }
    return;
  }
  if (access.role === ROLES.TUTOR) {
    if (String(ann.createdBy) !== String(access.userId)) {
      throw AppError.forbidden('Teachers can only modify announcements they created.');
    }
    return;
  }
  throw AppError.forbidden('You do not have permission to manage announcements.');
};

const recordAnnouncementEvent = async ({
  instituteId,
  announcementId,
  type,
  access = null,
  previousStatus = null,
  nextStatus = null,
  changedFields = [],
  note = '',
  meta = {},
}) => {
  await AnnouncementEvent.create({
    instituteId,
    announcementId,
    type,
    actorId: access?.userId || null,
    actorRole: access?.role || 'system',
    previousStatus,
    nextStatus,
    changedFields,
    note,
    meta,
  });
};

const hydrateAnnouncements = async (instituteId, docs, { userId = null } = {}) => {
  if (!docs.length) return [];

  const annIds = docs.map((d) => d._id);
  const userIds = new Set();
  const batchIds = new Set();
  const acadIds = new Set();
  const branchIds = new Set();

  for (const d of docs) {
    if (d.createdBy) userIds.add(String(d.createdBy));
    if (d.updatedBy) userIds.add(String(d.updatedBy));
    if (d.branchId) branchIds.add(String(d.branchId));
    if (d.academicSessionId) acadIds.add(String(d.academicSessionId));
    for (const b of d.targetBatchIds || []) batchIds.add(String(b));
    for (const u of d.targetUserIds || []) userIds.add(String(u));
  }

  const [users, batches, sessions, branches, receipts] = await Promise.all([
    userIds.size ? User.find({ _id: { $in: [...userIds] }, instituteId }).select('fullName role email').lean() : [],
    batchIds.size ? Batch.find({ _id: { $in: [...batchIds] } }).byTenant(instituteId).select('name batchCode').lean() : [],
    acadIds.size ? AcademicSession.find({ _id: { $in: [...acadIds] } }).byTenant(instituteId).select('name sessionCode').lean() : [],
    branchIds.size ? Branch.find({ _id: { $in: [...branchIds] } }).byTenant(instituteId).select('name code').lean() : [],
    userId
      ? AnnouncementReceipt.find({ announcementId: { $in: annIds }, userId }).byTenant(instituteId).lean()
      : [],
  ]);

  const userMap = new Map(users.map((u) => [String(u._id), formatUserRef(u)]));
  const batchMap = new Map(batches.map((b) => [String(b._id), { id: String(b._id), name: b.name, batchCode: b.batchCode }]));
  const sessionMap = new Map(sessions.map((s) => [String(s._id), { id: String(s._id), name: s.name, sessionCode: s.sessionCode }]));
  const branchMap = new Map(branches.map((b) => [String(b._id), { id: String(b._id), name: b.name, code: b.code }]));
  const receiptMap = new Map(receipts.map((r) => [String(r.announcementId), r]));

  return docs.map((d) => {
    const rec = receiptMap.get(String(d._id));
    return {
      id: String(d._id),
      instituteId: String(d.instituteId),
      branchId: d.branchId ? String(d.branchId) : null,
      branch: d.branchId ? branchMap.get(String(d.branchId)) || null : null,
      title: d.title,
      description: d.description || (d.content ? d.content.slice(0, 180) : ''),
      content: d.content,
      category: d.category,
      priority: d.priority,
      audienceType: d.audienceType,
      targetRoles: d.targetRoles || [],
      targetBatchIds: (d.targetBatchIds || []).map(String),
      targetBatches: (d.targetBatchIds || []).map((id) => batchMap.get(String(id))).filter(Boolean),
      targetUserIds: (d.targetUserIds || []).map(String),
      targetUsers: (d.targetUserIds || []).map((id) => userMap.get(String(id))).filter(Boolean),
      academicSessionId: d.academicSessionId ? String(d.academicSessionId) : null,
      academicSession: d.academicSessionId ? sessionMap.get(String(d.academicSessionId)) || null : null,
      attachments: (d.attachments || []).map((a) => ({
        attachmentId: String(a.attachmentId),
        originalName: a.originalName,
        mimeType: a.mimeType,
        sizeBytes: a.sizeBytes,
        uploadedAt: a.uploadedAt,
      })),
      status: d.status,
      isPinned: Boolean(d.isPinned),
      pinnedAt: d.pinnedAt || null,
      requiresAcknowledgement: Boolean(d.requiresAcknowledgement),
      scheduledAt: d.scheduledAt || null,
      publishedAt: d.publishedAt || null,
      expiresAt: d.expiresAt || null,
      expiredAt: d.expiredAt || null,
      archivedAt: d.archivedAt || null,
      createdBy: d.createdBy ? String(d.createdBy) : null,
      createdByUser: d.createdBy ? userMap.get(String(d.createdBy)) || null : null,
      updatedBy: d.updatedBy ? String(d.updatedBy) : null,
      updatedByUser: d.updatedBy ? userMap.get(String(d.updatedBy)) || null : null,
      createdAt: d.createdAt,
      updatedAt: d.updatedAt,
      receipt: rec
        ? {
            status: rec.status,
            readAt: rec.readAt,
            acknowledgedAt: rec.acknowledgedAt,
          }
        : { status: 'unread', readAt: null, acknowledgedAt: null },
    };
  });
};

const getMetadata = async (access) => {
  await assertBranchWriteAllowed(access, PERMISSIONS.ANNOUNCEMENT_READ);
  const inst = await Institute.findById(access.instituteId).select('settings.announcementCategories').lean();
  const categories =
    inst?.settings?.announcementCategories?.length > 0
      ? inst.settings.announcementCategories
      : [...DEFAULT_ANNOUNCEMENT_CATEGORIES];

  const isStaff = [ROLES.INSTITUTE_ADMIN, ROLES.BRANCH_ADMIN, ROLES.TUTOR].includes(access.role);
  if (!isStaff) {
    return {
      categories,
      priorities: Object.values(ANNOUNCEMENT_PRIORITY),
      audienceTypes: Object.values(AUDIENCE_TYPE),
      statuses: Object.values(ANNOUNCEMENT_STATUS),
      branches: [],
      batches: [],
      academicSessions: [],
      recipients: [],
    };
  }

  let batchQuery = { archivedAt: null, ...batchScopeFilter(access) };
  if (access.role === ROLES.TUTOR) {
    const tutorInfo = await loadTutorAssignedBatchIds(access);
    batchQuery = { _id: { $in: tutorInfo.batchIds }, archivedAt: null };
  }

  const [branches, batches, academicSessions, users] = await Promise.all([
    Branch.find(access.isInstituteWide ? {} : { _id: { $in: [...access.branchGrants.keys()] } })
      .byTenant(access.instituteId)
      .select('name code status')
      .lean(),
    Batch.find(batchQuery).byTenant(access.instituteId).select('name batchCode branchId').lean(),
    AcademicSession.find({ archivedAt: null }).byTenant(access.instituteId).select('name sessionCode status isCurrent').lean(),
    access.isInstituteWide || access.role === ROLES.BRANCH_ADMIN
      ? User.find({ instituteId: access.instituteId, status: 'active', role: { $ne: 'super_admin' } })
          .select('fullName role email')
          .limit(200)
          .lean()
      : [],
  ]);

  return {
    categories,
    priorities: Object.values(ANNOUNCEMENT_PRIORITY),
    audienceTypes: Object.values(AUDIENCE_TYPE),
    statuses: Object.values(ANNOUNCEMENT_STATUS),
    branches: branches.map((b) => ({ id: String(b._id), name: b.name, code: b.code, status: b.status })),
    batches: batches.map((b) => ({ id: String(b._id), name: b.name, batchCode: b.batchCode, branchId: String(b.branchId) })),
    academicSessions: academicSessions.map((s) => ({
      id: String(s._id),
      name: s.name,
      sessionCode: s.sessionCode,
      status: s.status,
      isCurrent: Boolean(s.isCurrent),
    })),
    recipients: users.map(formatUserRef),
  };
};

const createAnnouncement = async (access, rawBody) => {
  await assertBranchWriteAllowed(access, PERMISSIONS.ANNOUNCEMENT_CREATE, rawBody?.branchId || null);
  const input = parse(createAnnouncementSchema, rawBody);

  if (input.action === 'publish' || input.action === 'schedule') {
    await assertBranchWriteAllowed(access, PERMISSIONS.ANNOUNCEMENT_PUBLISH, input.branchId || null);
  }

  const audience = await validateTargetAudience(access, input);
  const now = new Date();

  let status = ANNOUNCEMENT_STATUS.DRAFT;
  let publishedAt = null;
  let scheduledAt = null;
  const expiresAt = input.expiresAt ? new Date(input.expiresAt) : null;

  if (input.action === 'publish') {
    if (expiresAt && expiresAt.getTime() <= now.getTime()) {
      throw AppError.badRequest('Expiry date must be in the future when publishing immediately.', {
        code: 'INVALID_EXPIRY_DATE',
      });
    }
    status = ANNOUNCEMENT_STATUS.PUBLISHED;
    publishedAt = now;
  } else if (input.action === 'schedule') {
    scheduledAt = new Date(input.scheduledAt);
    if (expiresAt && expiresAt.getTime() <= scheduledAt.getTime()) {
      throw AppError.badRequest('Expiry date must be later than scheduled publication time.', {
        code: 'INVALID_EXPIRY_DATE',
      });
    }
    if (scheduledAt.getTime() <= now.getTime()) {
      status = ANNOUNCEMENT_STATUS.PUBLISHED;
      publishedAt = now;
    } else {
      status = ANNOUNCEMENT_STATUS.SCHEDULED;
    }
  }

  const doc = await Announcement.create({
    instituteId: access.instituteId,
    branchId: audience.branchId,
    title: input.title,
    description: input.description || input.content.slice(0, 180),
    content: input.content,
    category: input.category,
    priority: input.priority,
    audienceType: input.audienceType,
    targetRoles: audience.targetRoles,
    targetBatchIds: audience.targetBatchIds,
    targetUserIds: audience.targetUserIds,
    academicSessionId: audience.academicSessionId,
    status,
    isPinned: input.isPinned,
    pinnedAt: input.isPinned ? now : null,
    requiresAcknowledgement: input.requiresAcknowledgement,
    scheduledAt,
    publishedAt,
    expiresAt,
    createdBy: access.userId,
    updatedBy: access.userId,
  });

  await recordAnnouncementEvent({
    instituteId: access.instituteId,
    announcementId: doc._id,
    type: 'CREATED',
    access,
    nextStatus: doc.status,
  });

  if (doc.status === ANNOUNCEMENT_STATUS.PUBLISHED) {
    await recordAnnouncementEvent({
      instituteId: access.instituteId,
      announcementId: doc._id,
      type: 'PUBLISHED',
      access,
      previousStatus: ANNOUNCEMENT_STATUS.DRAFT,
      nextStatus: ANNOUNCEMENT_STATUS.PUBLISHED,
    });
    await onAnnouncementPublished(doc);
  } else if (doc.status === ANNOUNCEMENT_STATUS.SCHEDULED) {
    await recordAnnouncementEvent({
      instituteId: access.instituteId,
      announcementId: doc._id,
      type: 'SCHEDULED',
      access,
      previousStatus: ANNOUNCEMENT_STATUS.DRAFT,
      nextStatus: ANNOUNCEMENT_STATUS.SCHEDULED,
    });
    await onAnnouncementScheduled(doc);
  }

  const [hydrated] = await hydrateAnnouncements(access.instituteId, [doc.toObject()], { userId: access.userId });
  return hydrated;
};

const applyCommonListFilters = (queryObj, baseAnd = []) => {
  const and = [...baseAnd];
  if (queryObj.category) and.push({ category: queryObj.category });
  if (queryObj.priority) and.push({ priority: queryObj.priority });
  if (queryObj.audienceType) and.push({ audienceType: queryObj.audienceType });
  if (queryObj.batchId) and.push({ targetBatchIds: queryObj.batchId });
  if (queryObj.search) {
    const rx = new RegExp(escapeRegex(queryObj.search), 'i');
    and.push({ $or: [{ title: rx }, { description: rx }, { content: rx }, { category: rx }] });
  }
  if (queryObj.startDate || queryObj.endDate) {
    const range = {};
    if (queryObj.startDate) range.$gte = new Date(queryObj.startDate);
    if (queryObj.endDate) range.$lte = new Date(queryObj.endDate);
    and.push({ $or: [{ publishedAt: range }, { scheduledAt: range }, { createdAt: range }] });
  }
  return and.length === 1 ? and[0] : { $and: and };
};

const listManagementAnnouncements = async (access, rawQuery, { statusOverride = null } = {}) => {
  await assertBranchWriteAllowed(access, PERMISSIONS.ANNOUNCEMENT_CREATE);
  await ensureFreshAnnouncements(access.instituteId);

  const query = parse(listAnnouncementsQuerySchema, rawQuery);
  const and = [];

  const effStatus = statusOverride || query.status;
  if (effStatus === ANNOUNCEMENT_STATUS.ARCHIVED || query.includeArchived) {
    if (effStatus === ANNOUNCEMENT_STATUS.ARCHIVED) {
      and.push({ status: ANNOUNCEMENT_STATUS.ARCHIVED });
    }
  } else {
    and.push({ archivedAt: null });
  }
  if (effStatus) and.push({ status: effStatus });

  if (access.role === ROLES.BRANCH_ADMIN) {
    and.push({
      $or: [
        { branchId: { $in: [...access.branchGrants.keys()] } },
        { createdBy: access.userId },
        { branchId: null, status: ANNOUNCEMENT_STATUS.PUBLISHED },
      ],
    });
  } else if (access.role === ROLES.TUTOR) {
    and.push({ createdBy: access.userId });
  }

  const filter = applyCommonListFilters(query, and);
  const total = await Announcement.countDocuments(filter).byTenant(access.instituteId);
  const rows = await Announcement.find(filter)
    .byTenant(access.instituteId)
    .sort({ isPinned: -1, createdAt: -1 })
    .skip((query.page - 1) * query.limit)
    .limit(query.limit)
    .lean();

  const announcements = await hydrateAnnouncements(access.instituteId, rows, { userId: access.userId });
  return {
    announcements,
    pagination: {
      page: query.page,
      limit: query.limit,
      total,
      pages: Math.max(1, Math.ceil(total / query.limit)),
    },
  };
};

const getMyFeed = async (access, rawQuery) => {
  await assertBranchWriteAllowed(access, PERMISSIONS.ANNOUNCEMENT_READ);
  await ensureFreshAnnouncements(access.instituteId);

  const query = parse(listAnnouncementsQuerySchema, rawQuery);
  const visCtx = await resolveCallerVisibilityContext(access);
  const visibility = buildFeedVisibilityFilter(visCtx);

  let readIds = [];
  if (query.unreadOnly) {
    readIds = await AnnouncementReceipt.distinct('announcementId', { userId: access.userId }).byTenant(access.instituteId);
  }

  const filter = applyCommonListFilters(query, [
    visibility,
    ...(query.unreadOnly && readIds.length ? [{ _id: { $nin: readIds } }] : []),
  ]);

  const total = await Announcement.countDocuments(filter).byTenant(access.instituteId);
  const rows = await Announcement.find(filter)
    .byTenant(access.instituteId)
    .sort({ isPinned: -1, publishedAt: -1, createdAt: -1 })
    .skip((query.page - 1) * query.limit)
    .limit(query.limit)
    .lean();

  const announcements = await hydrateAnnouncements(access.instituteId, rows, { userId: access.userId });
  return {
    announcements,
    pagination: {
      page: query.page,
      limit: query.limit,
      total,
      pages: Math.max(1, Math.ceil(total / query.limit)),
    },
  };
};

const getUnreadCount = async (access) => {
  await assertBranchWriteAllowed(access, PERMISSIONS.ANNOUNCEMENT_READ);
  await ensureFreshAnnouncements(access.instituteId);

  const visCtx = await resolveCallerVisibilityContext(access);
  const visibility = buildFeedVisibilityFilter(visCtx);
  const visibleIds = await Announcement.distinct('_id', visibility).byTenant(access.instituteId);
  if (!visibleIds.length) return { unreadCount: 0, pendingAcknowledgementCount: 0 };

  const receipts = await AnnouncementReceipt.find({
    userId: access.userId,
    announcementId: { $in: visibleIds },
  })
    .byTenant(access.instituteId)
    .select('announcementId status')
    .lean();

  const readSet = new Set(receipts.map((r) => String(r.announcementId)));
  const ackedSet = new Set(
    receipts.filter((r) => r.status === RECEIPT_STATUS.ACKNOWLEDGED).map((r) => String(r.announcementId))
  );

  const ackRequiredIds = await Announcement.distinct('_id', {
    _id: { $in: visibleIds },
    requiresAcknowledgement: true,
  }).byTenant(access.instituteId);

  return {
    unreadCount: visibleIds.filter((id) => !readSet.has(String(id))).length,
    pendingAcknowledgementCount: ackRequiredIds.filter((id) => !ackedSet.has(String(id))).length,
  };
};

const loadVisibleOrManagedAnnouncement = async (access, id) => {
  parse(objectIdSchema, id);
  await ensureFreshAnnouncements(access.instituteId);

  const doc = await Announcement.findOne({ _id: id }).byTenant(access.instituteId).lean();
  if (!doc) throw AppError.notFound('Announcement not found.');

  const canInspectAsStaff =
    access.role === ROLES.INSTITUTE_ADMIN ||
    (access.role === ROLES.BRANCH_ADMIN && (!doc.branchId || access.branchGrants.has(String(doc.branchId)))) ||
    (access.role === ROLES.TUTOR && String(doc.createdBy) === String(access.userId));

  if (canInspectAsStaff) {
    return { doc, isManagerView: true };
  }

  const visCtx = await resolveCallerVisibilityContext(access);
  const visFilter = buildFeedVisibilityFilter(visCtx);
  const visibleDoc = await Announcement.findOne({ $and: [{ _id: doc._id }, visFilter] })
    .byTenant(access.instituteId)
    .select('_id')
    .lean();

  if (!visibleDoc) {
    throw AppError.notFound('Announcement not found.');
  }
  return { doc, isManagerView: false };
};

const getAnnouncementById = async (access, id) => {
  await assertBranchWriteAllowed(access, PERMISSIONS.ANNOUNCEMENT_READ);
  const { doc, isManagerView } = await loadVisibleOrManagedAnnouncement(access, id);
  const [hydrated] = await hydrateAnnouncements(access.instituteId, [doc], { userId: access.userId });

  let events = [];
  if (isManagerView) {
    const rawEvents = await AnnouncementEvent.find({ announcementId: doc._id })
      .byTenant(access.instituteId)
      .sort({ createdAt: -1 })
      .limit(30)
      .lean();
    const actorIds = [...new Set(rawEvents.map((e) => e.actorId).filter(Boolean).map(String))];
    const actors = actorIds.length
      ? await User.find({ _id: { $in: actorIds }, instituteId: access.instituteId }).select('fullName role').lean()
      : [];
    const actorMap = new Map(actors.map((a) => [String(a._id), formatUserRef(a)]));
    events = rawEvents.map((e) => ({
      id: String(e._id),
      type: e.type,
      actorRole: e.actorRole,
      actor: e.actorId ? actorMap.get(String(e.actorId)) || null : null,
      previousStatus: e.previousStatus,
      nextStatus: e.nextStatus,
      changedFields: e.changedFields || [],
      note: e.note || '',
      createdAt: e.createdAt,
    }));
  }

  return { announcement: hydrated, events };
};

const updateAnnouncement = async (access, id, rawBody) => {
  parse(objectIdSchema, id);
  const input = parse(updateAnnouncementSchema, rawBody);
  const existing = await Announcement.findOne({ _id: id }).byTenant(access.instituteId);
  if (!existing) throw AppError.notFound('Announcement not found.');

  await assertBranchWriteAllowed(access, PERMISSIONS.ANNOUNCEMENT_UPDATE, existing.branchId || null);
  assertCanManageAnnouncement(access, existing);

  if (existing.archivedAt || existing.status === ANNOUNCEMENT_STATUS.ARCHIVED) {
    throw AppError.conflict('Archived announcements cannot be edited.', { code: 'ANNOUNCEMENT_ARCHIVED' });
  }
  if (input.expectedUpdatedAt) {
    const expectedMs = new Date(input.expectedUpdatedAt).getTime();
    const actualMs = new Date(existing.updatedAt).getTime();
    if (Number.isNaN(expectedMs) || actualMs !== expectedMs) {
      throw AppError.conflict('This announcement was modified by someone else. Refresh before saving.', {
        code: 'CONCURRENT_MODIFICATION',
      });
    }
  }

  const mergedAudiencePayload = {
    audienceType: input.audienceType ?? existing.audienceType,
    targetRoles: input.targetRoles ?? existing.targetRoles,
    targetBatchIds: input.targetBatchIds ?? existing.targetBatchIds.map(String),
    targetUserIds: input.targetUserIds ?? existing.targetUserIds.map(String),
    academicSessionId: input.academicSessionId !== undefined ? input.academicSessionId : existing.academicSessionId ? String(existing.academicSessionId) : null,
    branchId: input.branchId !== undefined ? input.branchId : existing.branchId ? String(existing.branchId) : null,
  };
  if (input.branchId !== undefined && input.branchId !== null) {
    await assertBranchWriteAllowed(access, PERMISSIONS.ANNOUNCEMENT_UPDATE, input.branchId);
  }
  const audience = await validateTargetAudience(access, mergedAudiencePayload);

  const changedFields = [];
  const trackSet = (key, val) => {
    existing[key] = val;
    changedFields.push(key);
  };

  if (input.title !== undefined) trackSet('title', input.title);
  if (input.description !== undefined) trackSet('description', input.description);
  if (input.content !== undefined) {
    trackSet('content', input.content);
    if (input.description === undefined && !existing.description) {
      existing.description = input.content.slice(0, 180);
    }
  }
  if (input.category !== undefined) trackSet('category', input.category);
  if (input.priority !== undefined) trackSet('priority', input.priority);
  if (input.requiresAcknowledgement !== undefined) trackSet('requiresAcknowledgement', input.requiresAcknowledgement);

  if (input.isPinned !== undefined && input.isPinned !== existing.isPinned) {
    existing.isPinned = input.isPinned;
    existing.pinnedAt = input.isPinned ? new Date() : null;
    changedFields.push('isPinned');
  }

  if (input.audienceType !== undefined || input.targetRoles !== undefined || input.targetBatchIds !== undefined || input.targetUserIds !== undefined || input.academicSessionId !== undefined || input.branchId !== undefined) {
    existing.branchId = audience.branchId;
    existing.audienceType = mergedAudiencePayload.audienceType;
    existing.targetRoles = audience.targetRoles;
    existing.targetBatchIds = audience.targetBatchIds;
    existing.targetUserIds = audience.targetUserIds;
    existing.academicSessionId = audience.academicSessionId;
    changedFields.push('audience');
  }

  if (input.scheduledAt !== undefined) {
    existing.scheduledAt = input.scheduledAt ? new Date(input.scheduledAt) : null;
    changedFields.push('scheduledAt');
  }
  if (input.expiresAt !== undefined) {
    existing.expiresAt = input.expiresAt ? new Date(input.expiresAt) : null;
    changedFields.push('expiresAt');
  }
  existing.updatedBy = access.userId;

  await existing.save();
  await recordAnnouncementEvent({
    instituteId: access.instituteId,
    announcementId: existing._id,
    type: 'UPDATED',
    access,
    previousStatus: existing.status,
    nextStatus: existing.status,
    changedFields,
    note: input.note || '',
  });

  const [hydrated] = await hydrateAnnouncements(access.instituteId, [existing.toObject()], { userId: access.userId });
  return hydrated;
};

const publishAnnouncement = async (access, id, rawBody = {}) => {
  parse(objectIdSchema, id);
  const input = parse(publishActionSchema, rawBody || {});
  const doc = await Announcement.findOne({ _id: id }).byTenant(access.instituteId);
  if (!doc) throw AppError.notFound('Announcement not found.');

  await assertBranchWriteAllowed(access, PERMISSIONS.ANNOUNCEMENT_PUBLISH, doc.branchId || null);
  assertCanManageAnnouncement(access, doc);

  if (doc.archivedAt || doc.status === ANNOUNCEMENT_STATUS.ARCHIVED) {
    throw AppError.conflict('Archived announcements cannot be published.', { code: 'ANNOUNCEMENT_ARCHIVED' });
  }

  const prevStatus = doc.status;
  const now = new Date();
  if (input.expiresAt !== undefined) {
    doc.expiresAt = input.expiresAt ? new Date(input.expiresAt) : null;
  }

  if (input.scheduledAt) {
    const sched = new Date(input.scheduledAt);
    if (doc.expiresAt && doc.expiresAt.getTime() <= sched.getTime()) {
      throw AppError.badRequest('Expiry date must be later than scheduled publication time.', { code: 'INVALID_EXPIRY_DATE' });
    }
    doc.scheduledAt = sched;
    if (sched.getTime() > now.getTime()) {
      doc.status = ANNOUNCEMENT_STATUS.SCHEDULED;
      doc.publishedAt = null;
    } else {
      doc.status = ANNOUNCEMENT_STATUS.PUBLISHED;
      doc.publishedAt = doc.publishedAt || now;
    }
  } else {
    if (doc.expiresAt && doc.expiresAt.getTime() <= now.getTime()) {
      throw AppError.badRequest('Cannot publish an announcement whose expiry date has already passed.', {
        code: 'INVALID_EXPIRY_DATE',
      });
    }
    doc.status = ANNOUNCEMENT_STATUS.PUBLISHED;
    doc.publishedAt = doc.publishedAt || now;
    doc.expiredAt = null;
  }
  doc.updatedBy = access.userId;
  await doc.save();

  await recordAnnouncementEvent({
    instituteId: access.instituteId,
    announcementId: doc._id,
    type: doc.status === ANNOUNCEMENT_STATUS.SCHEDULED ? 'SCHEDULED' : 'PUBLISHED',
    access,
    previousStatus: prevStatus,
    nextStatus: doc.status,
    note: input.note || '',
  });

  if (doc.status === ANNOUNCEMENT_STATUS.PUBLISHED) {
    await onAnnouncementPublished(doc);
  } else {
    await onAnnouncementScheduled(doc);
  }

  const [hydrated] = await hydrateAnnouncements(access.instituteId, [doc.toObject()], { userId: access.userId });
  return hydrated;
};

const archiveAnnouncement = async (access, id, rawBody = {}) => {
  parse(objectIdSchema, id);
  const doc = await Announcement.findOne({ _id: id }).byTenant(access.instituteId);
  if (!doc) throw AppError.notFound('Announcement not found.');

  await assertBranchWriteAllowed(access, PERMISSIONS.ANNOUNCEMENT_ARCHIVE, doc.branchId || null);
  assertCanManageAnnouncement(access, doc);

  if (doc.status === ANNOUNCEMENT_STATUS.ARCHIVED) {
    throw AppError.conflict('Announcement is already archived.', { code: 'ALREADY_ARCHIVED' });
  }

  const prev = doc.status;
  doc.status = ANNOUNCEMENT_STATUS.ARCHIVED;
  doc.archivedAt = new Date();
  doc.archivedBy = access.userId;
  doc.isPinned = false;
  doc.updatedBy = access.userId;
  await doc.save();

  await recordAnnouncementEvent({
    instituteId: access.instituteId,
    announcementId: doc._id,
    type: 'ARCHIVED',
    access,
    previousStatus: prev,
    nextStatus: ANNOUNCEMENT_STATUS.ARCHIVED,
    note: rawBody?.note || '',
  });

  const [hydrated] = await hydrateAnnouncements(access.instituteId, [doc.toObject()], { userId: access.userId });
  return hydrated;
};

const deleteAnnouncement = async (access, id) => {
  parse(objectIdSchema, id);
  const doc = await Announcement.findOne({ _id: id }).byTenant(access.instituteId);
  if (!doc) throw AppError.notFound('Announcement not found.');

  await assertBranchWriteAllowed(access, PERMISSIONS.ANNOUNCEMENT_DELETE, doc.branchId || null);
  assertCanManageAnnouncement(access, doc);

  // Retention rule: drafts remove cleanly with attachments; published/expired soft-archive to preserve audit & receipt history.
  if (doc.status === ANNOUNCEMENT_STATUS.DRAFT) {
    await cleanupAnnouncementAttachments({ instituteId: access.instituteId, announcementId: doc._id });
    await AnnouncementReceipt.deleteMany({ announcementId: doc._id }).byTenant(access.instituteId);
    await Announcement.deleteOne({ _id: doc._id }).byTenant(access.instituteId);
    return { deleted: true, mode: 'hard_deleted_draft', id: String(doc._id) };
  }

  if (doc.status !== ANNOUNCEMENT_STATUS.ARCHIVED) {
    const prev = doc.status;
    doc.status = ANNOUNCEMENT_STATUS.ARCHIVED;
    doc.archivedAt = new Date();
    doc.archivedBy = access.userId;
    doc.isPinned = false;
    doc.updatedBy = access.userId;
    await doc.save();
    await recordAnnouncementEvent({
      instituteId: access.instituteId,
      announcementId: doc._id,
      type: 'DELETED',
      access,
      previousStatus: prev,
      nextStatus: ANNOUNCEMENT_STATUS.ARCHIVED,
      note: 'Soft-archived under retention policy',
    });
  }
  return { deleted: true, mode: 'archived_by_retention', id: String(doc._id) };
};

const markAsRead = async (access, id) => {
  await assertBranchWriteAllowed(access, PERMISSIONS.ANNOUNCEMENT_READ);
  const { doc } = await loadVisibleOrManagedAnnouncement(access, id);
  const now = new Date();

  let receipt;
  try {
    receipt = await AnnouncementReceipt.findOneAndUpdate(
      { announcementId: doc._id, userId: access.userId },
      {
        $setOnInsert: {
          instituteId: access.instituteId,
          announcementId: doc._id,
          userId: access.userId,
          status: RECEIPT_STATUS.VIEWED,
          readAt: now,
        },
      },
      { upsert: true, new: true }
    )
      .byTenant(access.instituteId)
      .lean();
  } catch (err) {
    if (err && err.code === 11000) {
      receipt = await AnnouncementReceipt.findOne({ announcementId: doc._id, userId: access.userId })
        .byTenant(access.instituteId)
        .lean();
    } else {
      throw err;
    }
  }

  return {
    announcementId: String(doc._id),
    status: receipt.status,
    readAt: receipt.readAt,
    acknowledgedAt: receipt.acknowledgedAt || null,
  };
};

const acknowledgeAnnouncement = async (access, id) => {
  await assertBranchWriteAllowed(access, PERMISSIONS.ANNOUNCEMENT_READ);
  const { doc } = await loadVisibleOrManagedAnnouncement(access, id);
  const now = new Date();

  if (doc.status !== ANNOUNCEMENT_STATUS.PUBLISHED) {
    throw AppError.badRequest('Only published announcements can be acknowledged.', {
      code: 'ANNOUNCEMENT_NOT_PUBLISHED',
    });
  }

  const receipt = await AnnouncementReceipt.findOneAndUpdate(
    { announcementId: doc._id, userId: access.userId },
    {
      $set: {
        status: RECEIPT_STATUS.ACKNOWLEDGED,
        acknowledgedAt: now,
      },
      $setOnInsert: {
        instituteId: access.instituteId,
        announcementId: doc._id,
        userId: access.userId,
        readAt: now,
      },
    },
    { upsert: true, new: true }
  )
    .byTenant(access.instituteId)
    .lean();

  await onAnnouncementAcknowledged({
    instituteId: access.instituteId,
    announcementId: doc._id,
    userId: access.userId,
    acknowledgedAt: receipt.acknowledgedAt,
  });

  return {
    announcementId: String(doc._id),
    status: receipt.status,
    readAt: receipt.readAt,
    acknowledgedAt: receipt.acknowledgedAt,
  };
};

const getReceiptsAndAnalytics = async (access, id, rawQuery = {}) => {
  parse(objectIdSchema, id);
  const query = parse(listAnnouncementsQuerySchema, rawQuery);
  const doc = await Announcement.findOne({ _id: id }).byTenant(access.instituteId).lean();
  if (!doc) throw AppError.notFound('Announcement not found.');

  await assertBranchWriteAllowed(access, PERMISSIONS.ANNOUNCEMENT_VIEW_RECEIPTS, doc.branchId || null);
  assertCanManageAnnouncement(access, doc);

  const [expectedUsers, receiptDocs] = await Promise.all([
    resolveExpectedAudienceUsers(access.instituteId, doc),
    AnnouncementReceipt.find({ announcementId: doc._id }).byTenant(access.instituteId).sort({ readAt: -1 }).lean(),
  ]);

  const receiptByUserId = new Map(receiptDocs.map((r) => [String(r.userId), r]));
  const missingReaderIds = receiptDocs.map((r) => r.userId).filter((uid) => !expectedUsers.some((u) => String(u._id) === String(uid)));
  const extraUsers = missingReaderIds.length
    ? await User.find({ _id: { $in: missingReaderIds }, instituteId: access.instituteId }).select('fullName email role').lean()
    : [];
  const allUsersMap = new Map([...expectedUsers, ...extraUsers].map((u) => [String(u._id), formatUserRef(u)]));

  const viewedCount = receiptDocs.length;
  const acknowledgedCount = receiptDocs.filter((r) => r.status === RECEIPT_STATUS.ACKNOWLEDGED).length;
  const totalRecipients = Math.max(expectedUsers.length, viewedCount);
  const unreadUsers = expectedUsers.filter((u) => !receiptByUserId.has(String(u._id))).map(formatUserRef);
  const pendingAckUsers = doc.requiresAcknowledgement
    ? expectedUsers
        .filter((u) => receiptByUserId.get(String(u._id))?.status !== RECEIPT_STATUS.ACKNOWLEDGED)
        .map(formatUserRef)
    : [];

  const receipts = receiptDocs.map((r) => ({
    id: String(r._id),
    userId: String(r.userId),
    user: allUsersMap.get(String(r.userId)) || null,
    status: r.status,
    readAt: r.readAt,
    acknowledgedAt: r.acknowledgedAt,
  }));

  const startIdx = (query.page - 1) * query.limit;

  return {
    announcementId: String(doc._id),
    title: doc.title,
    requiresAcknowledgement: Boolean(doc.requiresAcknowledgement),
    summary: {
      totalRecipients,
      viewedCount,
      acknowledgedCount,
      unreadCount: Math.max(0, totalRecipients - viewedCount),
      pendingAcknowledgementCount: pendingAckUsers.length,
      readRatePercentage: totalRecipients ? Math.round((viewedCount / totalRecipients) * 10000) / 100 : null,
      acknowledgementRatePercentage:
        doc.requiresAcknowledgement && totalRecipients
          ? Math.round((acknowledgedCount / totalRecipients) * 10000) / 100
          : null,
    },
    receipts: receipts.slice(startIdx, startIdx + query.limit),
    unreadRecipients: unreadUsers.slice(0, 100),
    pendingAcknowledgementRecipients: pendingAckUsers.slice(0, 100),
    pagination: {
      page: query.page,
      limit: query.limit,
      total: receipts.length,
      pages: Math.max(1, Math.ceil(receipts.length / query.limit)),
    },
  };
};

const addAttachment = async (access, id, file) => {
  parse(objectIdSchema, id);
  const doc = await Announcement.findOne({ _id: id }).byTenant(access.instituteId);
  if (!doc) throw AppError.notFound('Announcement not found.');

  await assertBranchWriteAllowed(access, PERMISSIONS.ANNOUNCEMENT_UPDATE, doc.branchId || null);
  assertCanManageAnnouncement(access, doc);

  if (doc.archivedAt || doc.status === ANNOUNCEMENT_STATUS.ARCHIVED) {
    throw AppError.conflict('Cannot attach files to an archived announcement.', { code: 'ANNOUNCEMENT_ARCHIVED' });
  }

  const ref = await saveAnnouncementAttachment({
    instituteId: access.instituteId,
    announcementId: doc._id,
    userId: access.userId,
    file,
  });

  doc.attachments.push(ref);
  doc.updatedBy = access.userId;
  await doc.save();

  await recordAnnouncementEvent({
    instituteId: access.instituteId,
    announcementId: doc._id,
    type: 'ATTACHMENT_ADDED',
    access,
    meta: { attachmentId: String(ref.attachmentId), originalName: ref.originalName },
  });

  return {
    attachmentId: String(ref.attachmentId),
    originalName: ref.originalName,
    mimeType: ref.mimeType,
    sizeBytes: ref.sizeBytes,
    uploadedAt: ref.uploadedAt,
  };
};

const downloadAttachment = async (access, id, attachmentId) => {
  await assertBranchWriteAllowed(access, PERMISSIONS.ANNOUNCEMENT_READ);
  parse(objectIdSchema, attachmentId);
  const { doc } = await loadVisibleOrManagedAnnouncement(access, id);
  return getAttachmentForDownload({
    instituteId: access.instituteId,
    announcementId: doc._id,
    attachmentId,
  });
};

const removeAttachment = async (access, id, attachmentId) => {
  parse(objectIdSchema, id);
  parse(objectIdSchema, attachmentId);
  const doc = await Announcement.findOne({ _id: id }).byTenant(access.instituteId);
  if (!doc) throw AppError.notFound('Announcement not found.');

  await assertBranchWriteAllowed(access, PERMISSIONS.ANNOUNCEMENT_UPDATE, doc.branchId || null);
  assertCanManageAnnouncement(access, doc);

  const existed = (doc.attachments || []).some((a) => String(a.attachmentId) === String(attachmentId));
  if (!existed) throw AppError.notFound('Attachment not found.');

  doc.attachments = doc.attachments.filter((a) => String(a.attachmentId) !== String(attachmentId));
  doc.updatedBy = access.userId;
  await doc.save();
  await deleteAttachmentRecord({
    instituteId: access.instituteId,
    announcementId: doc._id,
    attachmentId,
  });

  await recordAnnouncementEvent({
    instituteId: access.instituteId,
    announcementId: doc._id,
    type: 'ATTACHMENT_REMOVED',
    access,
    meta: { attachmentId: String(attachmentId) },
  });

  return { removed: true, attachmentId: String(attachmentId) };
};

module.exports = {
  getMetadata,
  createAnnouncement,
  listManagementAnnouncements,
  getMyFeed,
  getUnreadCount,
  getAnnouncementById,
  updateAnnouncement,
  publishAnnouncement,
  archiveAnnouncement,
  deleteAnnouncement,
  markAsRead,
  acknowledgeAnnouncement,
  getReceiptsAndAnalytics,
  addAttachment,
  downloadAttachment,
  removeAttachment,
};
