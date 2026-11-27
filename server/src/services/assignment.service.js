// server/src/services/assignment.service.js
// Core business logic for Assignment CRUD, publication lifecycle, batch targeting, and hydration (Module 24).

const AcademicSession = require('../models/AcademicSession');
const Assignment = require('../models/Assignment');
const AssignmentSubmission = require('../models/AssignmentSubmission');
const Batch = require('../models/Batch');
const Branch = require('../models/Branch');
const Course = require('../models/Course');
const File = require('../models/File');
const Student = require('../models/Student');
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

  if (ctx.role === ROLES.STUDENT && ctx.student) {
    const subs = await AssignmentSubmission.find({
      assignmentId: doc._id,
      studentId: ctx.student._id,
    })
      .byTenant(instituteId)
      .sort({ attemptNumber: -1 })
      .lean();
    const latest = subs[0] || null;
    const subFiles = latest?.fileIds?.length
      ? await File.find({ _id: { $in: latest.fileIds }, status: 'active' })
          .byTenant(instituteId)
          .select('originalName mimeType sizeBytes extension')
          .lean()
      : [];
    const fileMap = new Map(
      subFiles.map((f) => [
        String(f._id),
        { id: String(f._id), originalName: f.originalName, mimeType: f.mimeType, sizeBytes: f.sizeBytes, extension: f.extension },
      ])
    );
    return {
      ...hydrated,
      studentStatus: deriveStudentAssignmentStatus(doc, latest),
      attemptCount: subs.length,
      mySubmission: latest ? formatSubmissionSummary(latest, fileMap) : null,
    };
  }

  if (ctx.role === ROLES.PARENT && ctx.childIds.size > 0) {
    const subs = await AssignmentSubmission.find({
      assignmentId: doc._id,
      studentId: { $in: [...ctx.childIds] },
    })
      .byTenant(instituteId)
      .sort({ attemptNumber: -1 })
      .lean();
    const latestByChild = new Map();
    const fids = [];
    for (const s of subs) {
      const sid = String(s.studentId);
      if (!latestByChild.has(sid)) {
        latestByChild.set(sid, s);
        for (const fid of s.fileIds || []) fids.push(fid);
      }
    }
    const [childrenDocs, subFiles] = await Promise.all([
      Student.find({ _id: { $in: [...ctx.childIds] }, archivedAt: null })
        .byTenant(instituteId)
        .select('_id firstName lastName admissionNumber branchId')
        .lean(),
      fids.length
        ? File.find({ _id: { $in: [...new Set(fids.map(String))] }, status: 'active' })
            .byTenant(instituteId)
            .select('originalName mimeType sizeBytes extension')
            .lean()
        : [],
    ]);
    const fileMap = new Map(
      subFiles.map((f) => [
        String(f._id),
        { id: String(f._id), originalName: f.originalName, mimeType: f.mimeType, sizeBytes: f.sizeBytes, extension: f.extension },
      ])
    );
    const childSubmissions = childrenDocs
      .filter((c) => {
        if (doc.branchId && String(doc.branchId) !== String(c.branchId)) return false;
        const direct = (doc.studentIds || []).some((sid) => String(sid) === String(c._id));
        const inBatch = (doc.batchIds || []).some((bid) => ctx.childBatchIds.has(String(bid)));
        return direct || inBatch;
      })
      .map((child) => {
        const latest = latestByChild.get(String(child._id)) || null;
        return {
          student: {
            _id: String(child._id),
            fullName: [child.firstName, child.lastName].filter(Boolean).join(' '),
            admissionNumber: child.admissionNumber,
          },
          studentStatus: deriveStudentAssignmentStatus(doc, latest),
          submission: formatSubmissionSummary(latest, fileMap),
        };
      });
    return {
      ...hydrated,
      childSubmissions,
      studentStatus: childSubmissions[0]?.studentStatus || 'pending',
      mySubmission: childSubmissions.length === 1 ? childSubmissions[0].submission : null,
    };
  }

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

const deriveStudentAssignmentStatus = (assignment, latestSubmission, nowMs = Date.now()) => {
  if (latestSubmission) {
    if (latestSubmission.status === 'resubmission_requested') return 'resubmission_requested';
    if (latestSubmission.status === 'evaluated') return 'evaluated';
    if (latestSubmission.status === 'under_review') return 'under_review';
    return 'submitted';
  }
  if (assignment.dueAt && new Date(assignment.dueAt).getTime() < nowMs) {
    return 'overdue';
  }
  return 'pending';
};

const formatSubmissionSummary = (sub, fileMap) => {
  if (!sub) return null;
  return {
    _id: String(sub._id),
    assignmentId: String(sub.assignmentId),
    studentId: String(sub.studentId),
    attemptNumber: sub.attemptNumber,
    submissionType: sub.submissionType,
    textResponse: sub.textResponse || '',
    submittedAt: sub.submittedAt,
    isLate: Boolean(sub.isLate),
    status: sub.status,
    marksAwarded: sub.marksAwarded ?? null,
    teacherFeedback: sub.teacherFeedback || '',
    evaluatedAt: sub.evaluatedAt || null,
    resubmissionRequested: Boolean(sub.resubmissionRequested),
    resubmissionReason: sub.resubmissionReason || '',
    files: (sub.fileIds || []).map((fid) => fileMap.get(String(fid))).filter(Boolean),
  };
};

const emptyLearningSummary = () => ({
  total: 0,
  pending: 0,
  overdue: 0,
  submitted: 0,
  underReview: 0,
  evaluated: 0,
  resubmissionRequested: 0,
});

const getStudentAssignments = async ({ access, query = {} }) => {
  const instituteId = accessSvc.requireInstituteScope(access);
  if (access.role !== ROLES.STUDENT || !roleHasPermission(access.role, PERMISSIONS.ASSIGNMENT_READ)) {
    throw AppError.forbidden('Only students can access their personal assignment feed.');
  }

  await ensureFreshAssignments(instituteId);
  const ctx = await accessSvc.resolveAssignmentActorContext(access);
  const page = Number(query.page) || 1;
  const limit = Math.min(50, Number(query.limit) || 20);

  if (!ctx.student) {
    return {
      assignments: [],
      summary: emptyLearningSummary(),
      pagination: { page, limit, total: 0, pages: 1 },
    };
  }

  const filter = { ...accessSvc.buildAssignmentReadScopeFilter({ ctx }) };
  if (query.subjectId) filter.subjectId = query.subjectId;
  if (query.courseId) filter.courseId = query.courseId;
  if (query.batchId) filter.batchIds = query.batchId;
  if (query.assignmentType) filter.assignmentType = query.assignmentType;
  if (query.status) {
    if (![ASSIGNMENT_STATUS.PUBLISHED, ASSIGNMENT_STATUS.CLOSED].includes(query.status)) {
      throw AppError.forbidden('Students can only filter published or closed assignments.');
    }
    filter.status = query.status;
  }
  if (query.search) {
    const pat = new RegExp(escapeRegex(query.search), 'i');
    filter.$and = [...(filter.$and || []), { $or: [{ title: pat }, { description: pat }, { chapterTitle: pat }, { topic: pat }] }];
  }

  const sortDir = query.sortOrder === 'desc' ? -1 : 1;
  const sortField = ['dueAt', 'publishedAt', 'createdAt', 'title'].includes(query.sortBy) ? query.sortBy : 'dueAt';

  const allDocs = await Assignment.find(filter)
    .byTenant(instituteId)
    .sort({ [sortField]: sortDir, createdAt: -1 })
    .limit(500);

  const asgIds = allDocs.map((d) => d._id);
  const subs = asgIds.length
    ? await AssignmentSubmission.find({ assignmentId: { $in: asgIds }, studentId: ctx.student._id })
        .byTenant(instituteId)
        .sort({ attemptNumber: -1 })
        .lean()
    : [];

  const latestByAsg = new Map();
  const attemptCounts = new Map();
  const subFileIds = [];
  for (const s of subs) {
    const aid = String(s.assignmentId);
    attemptCounts.set(aid, (attemptCounts.get(aid) || 0) + 1);
    if (!latestByAsg.has(aid)) {
      latestByAsg.set(aid, s);
      for (const fid of s.fileIds || []) subFileIds.push(fid);
    }
  }

  const subFiles = subFileIds.length
    ? await File.find({ _id: { $in: [...new Set(subFileIds.map(String))] }, status: 'active' })
        .byTenant(instituteId)
        .select('originalName mimeType sizeBytes extension')
        .lean()
    : [];
  const subFileMap = new Map(
    subFiles.map((f) => [
      String(f._id),
      { id: String(f._id), originalName: f.originalName, mimeType: f.mimeType, sizeBytes: f.sizeBytes, extension: f.extension },
    ])
  );

  const nowMs = Date.now();
  const summary = emptyLearningSummary();
  const matchedEntries = [];

  for (const doc of allDocs) {
    const aid = String(doc._id);
    const latest = latestByAsg.get(aid) || null;
    const derived = deriveStudentAssignmentStatus(doc, latest, nowMs);
    summary.total += 1;
    if (derived === 'pending') summary.pending += 1;
    else if (derived === 'overdue') summary.overdue += 1;
    else if (derived === 'submitted') summary.submitted += 1;
    else if (derived === 'under_review') summary.underReview += 1;
    else if (derived === 'evaluated') summary.evaluated += 1;
    else if (derived === 'resubmission_requested') summary.resubmissionRequested += 1;

    if (!query.studentStatus || query.studentStatus === derived) {
      matchedEntries.push({ doc, latest, derived, attemptCount: attemptCounts.get(aid) || 0 });
    }
  }

  const total = matchedEntries.length;
  const pageEntries = matchedEntries.slice((page - 1) * limit, page * limit);
  const hydrated = await hydrateAssignments(
    instituteId,
    pageEntries.map((e) => e.doc),
    access,
    ctx,
    { includeStats: false }
  );

  const assignments = hydrated.map((item, idx) => ({
    ...item,
    studentStatus: pageEntries[idx].derived,
    attemptCount: pageEntries[idx].attemptCount,
    mySubmission: formatSubmissionSummary(pageEntries[idx].latest, subFileMap),
  }));

  return {
    assignments,
    summary,
    pagination: { page, limit, total, pages: Math.max(1, Math.ceil(total / limit)) },
  };
};

const getParentStudentAssignments = async ({ access, query = {} }) => {
  const instituteId = accessSvc.requireInstituteScope(access);
  if (access.role !== ROLES.PARENT || !roleHasPermission(access.role, PERMISSIONS.ASSIGNMENT_READ)) {
    throw AppError.forbidden('Only guardians can access linked student assignments.');
  }

  await ensureFreshAssignments(instituteId);
  const ctx = await accessSvc.resolveAssignmentActorContext(access);
  const page = Number(query.page) || 1;
  const limit = Math.min(50, Number(query.limit) || 20);

  if (query.studentId && !ctx.childIds.has(String(query.studentId))) {
    throw AppError.forbidden('You do not have guardian access to this student.');
  }

  if (!ctx.parent || ctx.childIds.size === 0) {
    return {
      children: [],
      assignments: [],
      summary: emptyLearningSummary(),
      pagination: { page, limit, total: 0, pages: 1 },
    };
  }

  const targetChildIds = query.studentId ? [String(query.studentId)] : [...ctx.childIds];
  const [childrenDocs, childBatches] = await Promise.all([
    Student.find({ _id: { $in: [...ctx.childIds] }, archivedAt: null })
      .byTenant(instituteId)
      .select('_id firstName lastName admissionNumber branchId')
      .lean(),
    Batch.find({ 'students.studentId': { $in: targetChildIds }, archivedAt: null })
      .byTenant(instituteId)
      .select('_id branchId students.studentId')
      .lean(),
  ]);

  const batchesByChild = new Map();
  const targetBatchIds = new Set();
  for (const cId of targetChildIds) batchesByChild.set(cId, new Set());
  for (const b of childBatches) {
    for (const s of b.students || []) {
      const sid = String(s.studentId);
      if (batchesByChild.has(sid)) {
        batchesByChild.get(sid).add(String(b._id));
        targetBatchIds.add(String(b._id));
      }
    }
  }

  const now = new Date();
  const filter = {
    status: { $in: [ASSIGNMENT_STATUS.PUBLISHED, ASSIGNMENT_STATUS.CLOSED] },
    $and: [
      { $or: [{ availableFrom: null }, { availableFrom: { $lte: now } }] },
      {
        $or: [
          { batchIds: { $in: [...targetBatchIds] } },
          { studentIds: { $in: targetChildIds } },
        ],
      },
    ],
  };
  if (query.subjectId) filter.subjectId = query.subjectId;
  if (query.courseId) filter.courseId = query.courseId;
  if (query.assignmentType) filter.assignmentType = query.assignmentType;
  if (query.search) {
    const pat = new RegExp(escapeRegex(query.search), 'i');
    filter.$and.push({ $or: [{ title: pat }, { description: pat }, { chapterTitle: pat }, { topic: pat }] });
  }

  const sortDir = query.sortOrder === 'desc' ? -1 : 1;
  const sortField = ['dueAt', 'publishedAt', 'createdAt', 'title'].includes(query.sortBy) ? query.sortBy : 'dueAt';

  const allDocs = await Assignment.find(filter)
    .byTenant(instituteId)
    .sort({ [sortField]: sortDir, createdAt: -1 })
    .limit(500);

  const asgIds = allDocs.map((d) => d._id);
  const subs = asgIds.length
    ? await AssignmentSubmission.find({ assignmentId: { $in: asgIds }, studentId: { $in: targetChildIds } })
        .byTenant(instituteId)
        .sort({ attemptNumber: -1 })
        .lean()
    : [];

  const latestByKey = new Map();
  const subFileIds = [];
  for (const s of subs) {
    const key = `${s.assignmentId}:${s.studentId}`;
    if (!latestByKey.has(key)) {
      latestByKey.set(key, s);
      for (const fid of s.fileIds || []) subFileIds.push(fid);
    }
  }

  const subFiles = subFileIds.length
    ? await File.find({ _id: { $in: [...new Set(subFileIds.map(String))] }, status: 'active' })
        .byTenant(instituteId)
        .select('originalName mimeType sizeBytes extension')
        .lean()
    : [];
  const subFileMap = new Map(
    subFiles.map((f) => [
      String(f._id),
      { id: String(f._id), originalName: f.originalName, mimeType: f.mimeType, sizeBytes: f.sizeBytes, extension: f.extension },
    ])
  );

  const targetChildren = childrenDocs.filter((c) => targetChildIds.includes(String(c._id)));
  const nowMs = Date.now();
  const summary = emptyLearningSummary();
  const matchedEntries = [];

  for (const doc of allDocs) {
    const childSubmissions = [];
    for (const child of targetChildren) {
      const cid = String(child._id);
      if (doc.branchId && String(doc.branchId) !== String(child.branchId)) continue;
      const childBatchSet = batchesByChild.get(cid) || new Set();
      const inBatch = (doc.batchIds || []).some((bid) => childBatchSet.has(String(bid)));
      const direct = (doc.studentIds || []).some((sid) => String(sid) === cid);
      if (!inBatch && !direct) continue;

      const latest = latestByKey.get(`${doc._id}:${cid}`) || null;
      const derived = deriveStudentAssignmentStatus(doc, latest, nowMs);
      summary.total += 1;
      if (derived === 'pending') summary.pending += 1;
      else if (derived === 'overdue') summary.overdue += 1;
      else if (derived === 'submitted') summary.submitted += 1;
      else if (derived === 'under_review') summary.underReview += 1;
      else if (derived === 'evaluated') summary.evaluated += 1;
      else if (derived === 'resubmission_requested') summary.resubmissionRequested += 1;

      childSubmissions.push({
        student: {
          _id: String(child._id),
          fullName: [child.firstName, child.lastName].filter(Boolean).join(' '),
          admissionNumber: child.admissionNumber,
        },
        studentStatus: derived,
        submission: formatSubmissionSummary(latest, subFileMap),
      });
    }

    if (childSubmissions.length === 0) continue;
    if (query.studentStatus && !childSubmissions.some((cs) => cs.studentStatus === query.studentStatus)) continue;
    matchedEntries.push({ doc, childSubmissions });
  }

  const total = matchedEntries.length;
  const pageEntries = matchedEntries.slice((page - 1) * limit, page * limit);
  const hydrated = await hydrateAssignments(
    instituteId,
    pageEntries.map((e) => e.doc),
    access,
    ctx,
    { includeStats: false }
  );

  const assignments = hydrated.map((item, idx) => {
    const cs = pageEntries[idx].childSubmissions;
    return {
      ...item,
      childSubmissions: cs,
      studentStatus: cs[0]?.studentStatus || 'pending',
      mySubmission: cs.length === 1 ? cs[0].submission : null,
    };
  });

  return {
    children: childrenDocs.map((c) => ({
      _id: String(c._id),
      fullName: [c.firstName, c.lastName].filter(Boolean).join(' '),
      admissionNumber: c.admissionNumber,
      branchId: String(c.branchId),
    })),
    assignments,
    summary,
    pagination: { page, limit, total, pages: Math.max(1, Math.ceil(total / limit)) },
  };
};

module.exports = {
  hydrateAssignments,
  deriveStudentAssignmentStatus,
  formatSubmissionSummary,
  getMetadata,
  createAssignment,
  listAssignments,
  getStudentAssignments,
  getParentStudentAssignments,
  getAssignmentById,
  updateAssignment,
  publishAssignment,
  closeAssignment,
  archiveAssignment,
  deleteAssignment,
};
