// server/src/services/assignment.service.js
// Core business logic for Assignment CRUD, publication lifecycle, batch targeting, and hydration (Module 24).

const AcademicSession = require('../models/AcademicSession');
const Assignment = require('../models/Assignment');
const AssignmentSubmission = require('../models/AssignmentSubmission');
const Batch = require('../models/Batch');
const Branch = require('../models/Branch');
const Course = require('../models/Course');
const File = require('../models/File');
const StudyMaterial = require('../models/StudyMaterial');
const Subject = require('../models/Subject');
const User = require('../models/User');
const {
  ASSIGNMENT_STATUS,
  ASSIGNMENT_TYPES,
  DIFFICULTY_LEVELS,
  SUBMISSION_TYPES,
  ALLOWED_SUBMISSION_EXTENSIONS,
} = Assignment;
const { PERMISSIONS, roleHasPermission } = require('../authorization/permissions');
const { ROLES, toCanonicalRole } = require('../authorization/roles');
const AppError = require('../utils/AppError');
const accessSvc = require('./assignmentAccess.service');
const { ensureFreshAssignments } = require('../jobs/assignmentScheduler');
const { onAssignmentPublished, onAssignmentScheduled } = require('./assignmentHooks.service');

const escapeRegex = (str) => String(str).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const formatCapabilities = ({ access, ctx, assignment }) => {
  const isStaff =
    access.role === ROLES.INSTITUTE_ADMIN ||
    (access.role === ROLES.BRANCH_ADMIN &&
      (String(assignment.createdBy) === ctx.userIdStr || !assignment.branchId || ctx.branchGrants.has(String(assignment.branchId)))) ||
    (access.role === ROLES.TUTOR &&
      (String(assignment.createdBy) === ctx.userIdStr || (assignment.batchIds || []).some((id) => ctx.assignedBatchIds.has(String(id)))));
  const notDeleted = assignment.status !== ASSIGNMENT_STATUS.DELETED;

  return {
    canEdit: isStaff && notDeleted && assignment.status !== ASSIGNMENT_STATUS.ARCHIVED && roleHasPermission(access.role, PERMISSIONS.ASSIGNMENT_UPDATE),
    canPublish: isStaff && [ASSIGNMENT_STATUS.DRAFT, ASSIGNMENT_STATUS.SCHEDULED].includes(assignment.status) && roleHasPermission(access.role, PERMISSIONS.ASSIGNMENT_PUBLISH),
    canClose: isStaff && assignment.status === ASSIGNMENT_STATUS.PUBLISHED && roleHasPermission(access.role, PERMISSIONS.ASSIGNMENT_CLOSE),
    canArchive: isStaff && notDeleted && assignment.status !== ASSIGNMENT_STATUS.ARCHIVED && roleHasPermission(access.role, PERMISSIONS.ASSIGNMENT_ARCHIVE),
    canDelete: isStaff && notDeleted && roleHasPermission(access.role, PERMISSIONS.ASSIGNMENT_DELETE),
    canEvaluate: isStaff && [ASSIGNMENT_STATUS.PUBLISHED, ASSIGNMENT_STATUS.CLOSED].includes(assignment.status) && roleHasPermission(access.role, PERMISSIONS.ASSIGNMENT_EVALUATE),
    canSubmit: access.role === ROLES.STUDENT && assignment.status === ASSIGNMENT_STATUS.PUBLISHED && roleHasPermission(access.role, PERMISSIONS.ASSIGNMENT_SUBMIT),
  };
};

const hydrateAssignments = async (instituteId, docs, access, ctx, { includeStats = false } = {}) => {
  if (!docs || docs.length === 0) return [];

  const sessionIds = [...new Set(docs.map((d) => d.academicSessionId).filter(Boolean).map(String))];
  const courseIds = [...new Set(docs.map((d) => d.courseId).filter(Boolean).map(String))];
  const subjectIds = [...new Set(docs.map((d) => d.subjectId).filter(Boolean).map(String))];
  const branchIds = [...new Set(docs.map((d) => d.branchId).filter(Boolean).map(String))];
  const batchIds = [...new Set(docs.flatMap((d) => d.batchIds || []).filter(Boolean).map(String))];
  const fileIds = [...new Set(docs.flatMap((d) => d.referenceFileIds || []).filter(Boolean).map(String))];
  const materialIds = [...new Set(docs.flatMap((d) => d.referenceMaterialIds || []).filter(Boolean).map(String))];
  const creatorIds = [...new Set(docs.map((d) => d.createdBy).filter(Boolean).map(String))];

  const [sessions, courses, subjects, branches, batches, files, materials, creators] = await Promise.all([
    sessionIds.length ? AcademicSession.find({ _id: { $in: sessionIds } }).byTenant(instituteId).select('name sessionCode').lean() : [],
    courseIds.length ? Course.find({ _id: { $in: courseIds } }).byTenant(instituteId).select('name courseCode').lean() : [],
    subjectIds.length ? Subject.find({ _id: { $in: subjectIds } }).byTenant(instituteId).select('name subjectCode').lean() : [],
    branchIds.length ? Branch.find({ _id: { $in: branchIds } }).byTenant(instituteId).select('name code').lean() : [],
    batchIds.length ? Batch.find({ _id: { $in: batchIds } }).byTenant(instituteId).select('name batchCode students').lean() : [],
    fileIds.length ? File.find({ _id: { $in: fileIds }, status: 'active' }).byTenant(instituteId).select('originalName mimeType sizeBytes extension').lean() : [],
    materialIds.length ? StudyMaterial.find({ _id: { $in: materialIds }, status: 'published' }).byTenant(instituteId).select('title category materialType').lean() : [],
    creatorIds.length ? User.find({ _id: { $in: creatorIds }, instituteId }).select('fullName role').lean() : [],
  ]);

  const toMap = (arr) => new Map(arr.map((x) => [String(x._id), x]));
  const sessionMap = toMap(sessions);
  const courseMap = toMap(courses);
  const subjectMap = toMap(subjects);
  const branchMap = toMap(branches);
  const batchMap = toMap(batches);
  const fileMap = toMap(files);
  const materialMap = toMap(materials);
  const creatorMap = toMap(creators);

  const statsByAsg = new Map();
  if (includeStats) {
    const asgIds = docs.map((d) => d._id);
    const allSubs = await AssignmentSubmission.find({ assignmentId: { $in: asgIds } })
      .byTenant(instituteId)
      .select('assignmentId studentId status isLate attemptNumber')
      .lean();
    for (const s of allSubs) {
      const aid = String(s.assignmentId);
      if (!statsByAsg.has(aid)) statsByAsg.set(aid, new Map());
      const byStu = statsByAsg.get(aid);
      const prev = byStu.get(String(s.studentId));
      if (!prev || s.attemptNumber > prev.attemptNumber) {
        byStu.set(String(s.studentId), s);
      }
    }
  }

  return docs.map((doc) => {
    const plain = typeof doc.toObject === 'function' ? doc.toObject() : { ...doc };
    const u = plain.createdBy ? creatorMap.get(String(plain.createdBy)) || null : null;
    const asgBatches = (plain.batchIds || []).map((id) => batchMap.get(String(id))).filter(Boolean);

    let stats = null;
    if (includeStats) {
      const uniqueStudentIds = new Set();
      for (const b of asgBatches) {
        for (const st of b.students || []) {
          if (st.studentId) uniqueStudentIds.add(String(st.studentId));
        }
      }
      for (const sid of plain.studentIds || []) uniqueStudentIds.add(String(sid));
      const latestMap = statsByAsg.get(String(plain._id)) || new Map();
      const latestSubs = [...latestMap.values()];
      const totalStudents = uniqueStudentIds.size;
      const submittedCount = latestSubs.length;
      const evaluatedCount = latestSubs.filter((s) => s.status === 'evaluated').length;
      const lateCount = latestSubs.filter((s) => s.isLate).length;
      stats = {
        totalStudents,
        submittedCount,
        pendingCount: Math.max(0, totalStudents - submittedCount),
        evaluatedCount,
        lateCount,
        underReviewCount: latestSubs.filter((s) => ['submitted', 'under_review'].includes(s.status)).length,
      };
    }

    return {
      ...plain,
      branch: plain.branchId ? branchMap.get(String(plain.branchId)) || null : null,
      academicSession: plain.academicSessionId ? sessionMap.get(String(plain.academicSessionId)) || null : null,
      course: plain.courseId ? courseMap.get(String(plain.courseId)) || null : null,
      subject: plain.subjectId ? subjectMap.get(String(plain.subjectId)) || null : null,
      batches: asgBatches.map((b) => ({ _id: b._id, name: b.name, batchCode: b.batchCode })),
      referenceFiles: (plain.referenceFileIds || [])
        .map((id) => fileMap.get(String(id)))
        .filter(Boolean)
        .map((f) => ({ id: String(f._id), originalName: f.originalName, mimeType: f.mimeType, sizeBytes: f.sizeBytes, extension: f.extension })),
      referenceMaterials: (plain.referenceMaterialIds || [])
        .map((id) => materialMap.get(String(id)))
        .filter(Boolean),
      creator: u ? { id: String(u._id), fullName: u.fullName || 'Instructor', role: toCanonicalRole(u.role) || u.role } : null,
      capabilities: formatCapabilities({ access, ctx, assignment: plain }),
      ...(stats ? { stats } : {}),
    };
  });
};

const getMetadata = async ({ access }) => {
  const instituteId = accessSvc.requireInstituteScope(access);
  const ctx = await accessSvc.resolveAssignmentActorContext(access);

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
    AcademicSession.find({ archivedAt: null }).byTenant(instituteId).select('name sessionCode isCurrent').sort({ startDate: -1 }).lean(),
    Course.find({ archivedAt: null }).byTenant(instituteId).select('name courseCode').sort({ name: 1 }).lean(),
    Subject.find({ archivedAt: null }).byTenant(instituteId).select('name subjectCode').sort({ name: 1 }).lean(),
    Batch.find(batchFilter).byTenant(instituteId).select('name batchCode branchId').sort({ name: 1 }).lean(),
    Branch.find(branchFilter).byTenant(instituteId).select('name code').sort({ name: 1 }).lean(),
  ]);

  return {
    assignmentTypes: ASSIGNMENT_TYPES,
    difficultyLevels: DIFFICULTY_LEVELS,
    submissionTypes: SUBMISSION_TYPES,
    allowedFileExtensions: ALLOWED_SUBMISSION_EXTENSIONS,
    statuses: Object.values(ASSIGNMENT_STATUS),
    sessions,
    courses,
    subjects,
    batches,
    branches,
  };
};

const createAssignment = async ({ access, payload }) => {
  const instituteId = accessSvc.requireInstituteScope(access);
  if (!roleHasPermission(access.role, PERMISSIONS.ASSIGNMENT_CREATE)) {
    throw AppError.forbidden('Your role does not have permission to create assignments.');
  }

  if (payload.clientRequestId) {
    const dup = await Assignment.findOne({ createdBy: access.userId, clientRequestId: payload.clientRequestId }).byTenant(instituteId);
    if (dup) {
      const ctx = await accessSvc.resolveAssignmentActorContext(access);
      const [hydrated] = await hydrateAssignments(instituteId, [dup], access, ctx, { includeStats: true });
      return { assignment: hydrated, deduplicated: true };
    }
  }

  if ([ASSIGNMENT_STATUS.PUBLISHED, ASSIGNMENT_STATUS.SCHEDULED].includes(payload.status)) {
    if (!roleHasPermission(access.role, PERMISSIONS.ASSIGNMENT_PUBLISH)) {
      throw AppError.forbidden('Your role does not have permission to publish assignments.');
    }
  }
  if (payload.status === ASSIGNMENT_STATUS.SCHEDULED && (!payload.scheduledAt || payload.scheduledAt.getTime() <= Date.now())) {
    throw AppError.badRequest('Scheduled publication time must be in the future.', { code: 'INVALID_SCHEDULE_TIME' });
  }

  const ctx = await accessSvc.resolveAssignmentActorContext(access);
  await accessSvc.validateAssignmentWrite({ access, ctx, payload });

  const now = new Date();
  let assignment;
  try {
    assignment = await Assignment.create({
      instituteId,
      branchId: payload.branchId || null,
      academicSessionId: payload.academicSessionId || null,
      courseId: payload.courseId || null,
      subjectId: payload.subjectId || null,
      chapterNumber: payload.chapterNumber ?? null,
      chapterTitle: payload.chapterTitle || '',
      topic: payload.topic || '',
      title: payload.title,
      description: payload.description || '',
      instructions: payload.instructions || '',
      assignmentType: payload.assignmentType || 'homework',
      difficultyLevel: payload.difficultyLevel || 'all',
      batchIds: payload.batchIds || [],
      studentIds: payload.studentIds || [],
      referenceFileIds: payload.referenceFileIds || [],
      referenceMaterialIds: payload.referenceMaterialIds || [],
      maximumMarks: payload.maximumMarks,
      passingMarks: payload.passingMarks ?? null,
      availableFrom: payload.availableFrom || null,
      dueAt: payload.dueAt,
      allowLateSubmission: Boolean(payload.allowLateSubmission),
      allowResubmission: Boolean(payload.allowResubmission),
      maximumAttempts: payload.maximumAttempts || 1,
      allowedSubmissionTypes: payload.allowedSubmissionTypes || ['file', 'text', 'file_and_text'],
      allowedFileTypes: payload.allowedFileTypes || ['pdf', 'doc', 'docx', 'jpg', 'jpeg', 'png', 'webp'],
      maximumFileCount: payload.maximumFileCount || 5,
      maximumTextLength: payload.maximumTextLength || 10000,
      status: payload.status || ASSIGNMENT_STATUS.DRAFT,
      scheduledAt: payload.status === ASSIGNMENT_STATUS.SCHEDULED ? payload.scheduledAt : null,
      publishedAt: payload.status === ASSIGNMENT_STATUS.PUBLISHED ? now : null,
      clientRequestId: payload.clientRequestId || null,
      createdBy: access.userId,
      updatedBy: access.userId,
    });
  } catch (err) {
    if (err && err.code === 11000 && payload.clientRequestId) {
      const raced = await Assignment.findOne({ createdBy: access.userId, clientRequestId: payload.clientRequestId }).byTenant(instituteId);
      if (raced) {
        const [hydrated] = await hydrateAssignments(instituteId, [raced], access, ctx, { includeStats: true });
        return { assignment: hydrated, deduplicated: true };
      }
    }
    throw err;
  }

  if (payload.referenceFileIds?.length) {
    await File.updateMany(
      { _id: { $in: payload.referenceFileIds }, resourceTypeRef: 'None' },
      { $set: { resourceTypeRef: 'Assignment', resourceId: assignment._id, accessLevel: 'restricted' } }
    ).byTenant(instituteId);
  }

  if (assignment.status === ASSIGNMENT_STATUS.PUBLISHED) {
    await onAssignmentPublished(assignment);
  } else if (assignment.status === ASSIGNMENT_STATUS.SCHEDULED) {
    await onAssignmentScheduled(assignment);
  }

  const [hydrated] = await hydrateAssignments(instituteId, [assignment], access, ctx, { includeStats: true });
  return { assignment: hydrated, deduplicated: false };
};

const listAssignments = async ({ access, query = {} }) => {
  const instituteId = accessSvc.requireInstituteScope(access);
  if (!roleHasPermission(access.role, PERMISSIONS.ASSIGNMENT_READ)) {
    throw AppError.forbidden('Your role does not have permission to view assignments.');
  }

  await ensureFreshAssignments(instituteId);
  const ctx = await accessSvc.resolveAssignmentActorContext(access);

  if (access.role === ROLES.BRANCH_ADMIN && ctx.branchGrants.size === 0) {
    throw AppError.forbidden('Branch assignment is required.', { code: 'BRANCH_ACCESS_REQUIRED' });
  }

  const filter = { ...accessSvc.buildAssignmentReadScopeFilter({ ctx }) };
  if (query.status) {
    if ([ROLES.STUDENT, ROLES.PARENT].includes(ctx.role) && ![ASSIGNMENT_STATUS.PUBLISHED, ASSIGNMENT_STATUS.CLOSED].includes(query.status)) {
      throw AppError.forbidden('Students and parents can only filter published or closed assignments.');
    }
    filter.status = query.status;
  }
  if (query.subjectId) filter.subjectId = query.subjectId;
  if (query.courseId) filter.courseId = query.courseId;
  if (query.batchId) filter.batchIds = query.batchId;
  if (query.assignmentType) filter.assignmentType = query.assignmentType;
  if (query.search) {
    const pat = new RegExp(escapeRegex(query.search), 'i');
    filter.$and = [...(filter.$and || []), { $or: [{ title: pat }, { description: pat }, { chapterTitle: pat }, { topic: pat }] }];
  }

  const page = Number(query.page) || 1;
  const limit = Math.min(50, Number(query.limit) || 20);
  const sortDir = query.sortOrder === 'desc' ? -1 : 1;
  const sortField = ['dueAt', 'publishedAt', 'createdAt', 'title'].includes(query.sortBy) ? query.sortBy : 'dueAt';

  const [docs, total] = await Promise.all([
    Assignment.find(filter)
      .byTenant(instituteId)
      .sort({ [sortField]: sortDir, createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit),
    Assignment.countDocuments(filter).byTenant(instituteId),
  ]);

  const includeStats = [ROLES.INSTITUTE_ADMIN, ROLES.BRANCH_ADMIN, ROLES.TUTOR].includes(ctx.role);
  const assignments = await hydrateAssignments(instituteId, docs, access, ctx, { includeStats });

  return {
    assignments,
    pagination: { page, limit, total, pages: Math.max(1, Math.ceil(total / limit)) },
  };
};

const getAssignmentById = async ({ access, assignmentId }) => {
  const instituteId = accessSvc.requireInstituteScope(access);
  if (!roleHasPermission(access.role, PERMISSIONS.ASSIGNMENT_READ)) {
    throw AppError.forbidden('Your role does not have permission to view assignments.');
  }
  await ensureFreshAssignments(instituteId);

  const doc = await Assignment.findOne({ _id: assignmentId, status: { $ne: ASSIGNMENT_STATUS.DELETED } }).byTenant(instituteId);
  if (!doc) throw AppError.notFound('Assignment not found.');

  const ctx = await accessSvc.resolveAssignmentActorContext(access);
  if (!accessSvc.canActorReadAssignment({ access, ctx, assignment: doc })) {
    throw AppError.forbidden('You do not have permission to view this assignment.');
  }

  const includeStats = [ROLES.INSTITUTE_ADMIN, ROLES.BRANCH_ADMIN, ROLES.TUTOR].includes(ctx.role);
  const [hydrated] = await hydrateAssignments(instituteId, [doc], access, ctx, { includeStats });
  return hydrated;
};

const updateAssignment = async ({ access, assignmentId, payload }) => {
  const instituteId = accessSvc.requireInstituteScope(access);
  const existing = await Assignment.findOne({ _id: assignmentId, status: { $ne: ASSIGNMENT_STATUS.DELETED } }).byTenant(instituteId);
  if (!existing) throw AppError.notFound('Assignment not found.');
  if (existing.status === ASSIGNMENT_STATUS.ARCHIVED) {
    throw AppError.badRequest('Archived assignments cannot be edited.', { code: 'INVALID_STATUS_TRANSITION' });
  }
  if (payload.expectedUpdatedAt && existing.updatedAt && new Date(payload.expectedUpdatedAt).getTime() !== existing.updatedAt.getTime()) {
    throw new AppError(409, 'This assignment was updated by someone else. Refresh and try again.', { code: 'CONCURRENT_MODIFICATION' });
  }

  const ctx = await accessSvc.resolveAssignmentActorContext(access);
  await accessSvc.assertCanMutateAssignment({ access, ctx, assignment: existing, permission: PERMISSIONS.ASSIGNMENT_UPDATE });
  await accessSvc.validateAssignmentWrite({ access, ctx, payload, existing });

  const fields = [
    'title', 'description', 'instructions', 'branchId', 'academicSessionId', 'courseId', 'subjectId',
    'chapterNumber', 'chapterTitle', 'topic', 'assignmentType', 'difficultyLevel', 'batchIds', 'studentIds',
    'referenceFileIds', 'referenceMaterialIds', 'maximumMarks', 'passingMarks', 'availableFrom', 'dueAt',
    'allowLateSubmission', 'allowResubmission', 'maximumAttempts', 'allowedSubmissionTypes',
    'allowedFileTypes', 'maximumFileCount', 'maximumTextLength', 'scheduledAt',
  ];
  for (const field of fields) {
    if (payload[field] !== undefined) existing[field] = payload[field];
  }
  existing.updatedBy = access.userId;
  await existing.save();

  if (payload.referenceFileIds?.length) {
    await File.updateMany(
      { _id: { $in: payload.referenceFileIds }, resourceTypeRef: 'None' },
      { $set: { resourceTypeRef: 'Assignment', resourceId: existing._id, accessLevel: 'restricted' } }
    ).byTenant(instituteId);
  }

  const [hydrated] = await hydrateAssignments(instituteId, [existing], access, ctx, { includeStats: true });
  return hydrated;
};

const publishAssignment = async ({ access, assignmentId, payload = {} }) => {
  const instituteId = accessSvc.requireInstituteScope(access);
  const existing = await Assignment.findOne({ _id: assignmentId, status: { $ne: ASSIGNMENT_STATUS.DELETED } }).byTenant(instituteId);
  if (!existing) throw AppError.notFound('Assignment not found.');

  const ctx = await accessSvc.resolveAssignmentActorContext(access);
  await accessSvc.assertCanMutateAssignment({ access, ctx, assignment: existing, permission: PERMISSIONS.ASSIGNMENT_PUBLISH });

  if (![ASSIGNMENT_STATUS.DRAFT, ASSIGNMENT_STATUS.SCHEDULED].includes(existing.status)) {
    throw AppError.badRequest('Only draft or scheduled assignments can be published.', { code: 'INVALID_STATUS_TRANSITION' });
  }

  if (payload.scheduledAt) {
    if (new Date(payload.scheduledAt).getTime() <= Date.now()) {
      throw AppError.badRequest('Scheduled time must be in the future.', { code: 'INVALID_SCHEDULE_TIME' });
    }
    existing.status = ASSIGNMENT_STATUS.SCHEDULED;
    existing.scheduledAt = new Date(payload.scheduledAt);
    existing.publishedAt = null;
  } else {
    existing.status = ASSIGNMENT_STATUS.PUBLISHED;
    existing.scheduledAt = null;
    existing.publishedAt = existing.publishedAt || new Date();
  }
  existing.updatedBy = access.userId;
  await existing.save();

  if (existing.status === ASSIGNMENT_STATUS.PUBLISHED) {
    await onAssignmentPublished(existing);
  } else {
    await onAssignmentScheduled(existing);
  }

  const [hydrated] = await hydrateAssignments(instituteId, [existing], access, ctx, { includeStats: true });
  return hydrated;
};

const closeAssignment = async ({ access, assignmentId }) => {
  const instituteId = accessSvc.requireInstituteScope(access);
  const existing = await Assignment.findOne({ _id: assignmentId, status: { $ne: ASSIGNMENT_STATUS.DELETED } }).byTenant(instituteId);
  if (!existing) throw AppError.notFound('Assignment not found.');

  const ctx = await accessSvc.resolveAssignmentActorContext(access);
  await accessSvc.assertCanMutateAssignment({ access, ctx, assignment: existing, permission: PERMISSIONS.ASSIGNMENT_CLOSE });

  if (existing.status !== ASSIGNMENT_STATUS.PUBLISHED) {
    throw AppError.badRequest('Only published assignments can be closed.', { code: 'INVALID_STATUS_TRANSITION' });
  }

  existing.status = ASSIGNMENT_STATUS.CLOSED;
  existing.closedAt = new Date();
  existing.updatedBy = access.userId;
  await existing.save();

  const [hydrated] = await hydrateAssignments(instituteId, [existing], access, ctx, { includeStats: true });
  return hydrated;
};

const archiveAssignment = async ({ access, assignmentId }) => {
  const instituteId = accessSvc.requireInstituteScope(access);
  const existing = await Assignment.findOne({ _id: assignmentId, status: { $ne: ASSIGNMENT_STATUS.DELETED } }).byTenant(instituteId);
  if (!existing) throw AppError.notFound('Assignment not found.');

  const ctx = await accessSvc.resolveAssignmentActorContext(access);
  await accessSvc.assertCanMutateAssignment({ access, ctx, assignment: existing, permission: PERMISSIONS.ASSIGNMENT_ARCHIVE });

  existing.status = ASSIGNMENT_STATUS.ARCHIVED;
  existing.archivedAt = new Date();
  existing.archivedBy = access.userId;
  existing.updatedBy = access.userId;
  await existing.save();

  const [hydrated] = await hydrateAssignments(instituteId, [existing], access, ctx, { includeStats: true });
  return hydrated;
};

const deleteAssignment = async ({ access, assignmentId }) => {
  const instituteId = accessSvc.requireInstituteScope(access);
  const existing = await Assignment.findOne({ _id: assignmentId, status: { $ne: ASSIGNMENT_STATUS.DELETED } }).byTenant(instituteId);
  if (!existing) throw AppError.notFound('Assignment not found.');

  const ctx = await accessSvc.resolveAssignmentActorContext(access);
  await accessSvc.assertCanMutateAssignment({ access, ctx, assignment: existing, permission: PERMISSIONS.ASSIGNMENT_DELETE });

  existing.status = ASSIGNMENT_STATUS.DELETED;
  existing.deletedAt = new Date();
  existing.deletedBy = access.userId;
  existing.updatedBy = access.userId;
  await existing.save();

  return { deletedAssignmentId: String(existing._id), status: existing.status };
};

module.exports = {
  hydrateAssignments,
  getMetadata,
  createAssignment,
  listAssignments,
  getAssignmentById,
  updateAssignment,
  publishAssignment,
  closeAssignment,
  archiveAssignment,
  deleteAssignment,
};
