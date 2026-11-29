// server/src/services/analytics/studentAnalyticsAccess.service.js
// Centralized Tenant, Ownership, Guardian Link & Teacher Branch/Batch Scope Verification (Module 34).

const mongoose = require('mongoose');
const Batch = require('../../models/Batch');
const Student = require('../../models/Student');
const { RESULT_STATUSES, STUDENT_VISIBLE_RESULT_STATUSES } = require('../../models/Result');
const { PERMISSIONS, roleHasPermission } = require('../../authorization/permissions');
const { ROLES } = require('../../authorization/roles');
const AppError = require('../../utils/AppError');
const resultAccess = require('../results/resultAccess.service');

const toOid = (id) =>
  id instanceof mongoose.Types.ObjectId ? id : mongoose.Types.ObjectId.createFromHexString(String(id));

const escapeRegex = (str) => String(str).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const resolveAnalyticsTarget = async ({ access, mode, requestedStudentId = null }) => {
  const instituteId = resultAccess.requireInstituteScope(access);

  if (mode === 'self') {
    if (!roleHasPermission(access.role, PERMISSIONS.STUDENT_ANALYTICS_READ_OWN) || access.role !== ROLES.STUDENT) {
      throw AppError.forbidden('Only authenticated students can access personal performance analytics.');
    }
    const stuCtx = await resultAccess.resolveStudentContext(access, { requireStudentRole: true });
    return {
      instituteId,
      student: stuCtx.student,
      viewerTier: 'student',
      isStaff: false,
    };
  }

  if (mode === 'child') {
    if (!roleHasPermission(access.role, PERMISSIONS.STUDENT_ANALYTICS_READ_OWN) || access.role !== ROLES.PARENT) {
      throw AppError.forbidden('Only authenticated parents can access child performance analytics.');
    }
    const { student } = await resultAccess.verifyParentChildLink({
      instituteId,
      access,
      studentId: requestedStudentId,
    });
    return {
      instituteId,
      student,
      viewerTier: 'parent',
      isStaff: false,
    };
  }

  // Staff access ('staff')
  if (!roleHasPermission(access.role, PERMISSIONS.STUDENT_ANALYTICS_READ) || !resultAccess.STAFF_ROLES.has(access.role)) {
    throw AppError.forbidden('You do not have permission to view student performance analytics.');
  }

  const ctx = await resultAccess.resolveAttemptViewerContext(access);
  const student = await Student.findOne({ _id: requestedStudentId, archivedAt: null })
    .byTenant(instituteId)
    .select('_id branchId firstName lastName admissionNumber rollNumber status')
    .lean();
  if (!student) {
    throw AppError.notFound('Student analytics not found.');
  }

  if (access.role === ROLES.BRANCH_ADMIN) {
    if (!student.branchId || !ctx.branchGrants.has(String(student.branchId))) {
      throw AppError.notFound('Student analytics not found.');
    }
  } else if (access.role === ROLES.TUTOR) {
    if (student.branchId && ctx.tutorBranchIds.size > 0 && !ctx.tutorBranchIds.has(String(student.branchId))) {
      throw AppError.notFound('Student analytics not found.');
    }
    const batchMatch = await Batch.exists({
      _id: { $in: [...ctx.assignedBatchIds] },
      'students.studentId': student._id,
      archivedAt: null,
    }).byTenant(instituteId);
    if (!batchMatch) {
      throw AppError.notFound('Student analytics not found.');
    }
  }

  return {
    instituteId,
    student,
    viewerTier: 'staff',
    isStaff: true,
    ctx,
  };
};

const listScopedStudentsForAnalytics = async ({ access, query = {} }) => {
  if (!roleHasPermission(access.role, PERMISSIONS.STUDENT_ANALYTICS_READ) || !resultAccess.STAFF_ROLES.has(access.role)) {
    throw AppError.forbidden('You do not have permission to browse student analytics.');
  }
  const instituteId = resultAccess.requireInstituteScope(access);
  const ctx = await resultAccess.resolveAttemptViewerContext(access);

  const filter = { archivedAt: null };
  if (access.role === ROLES.BRANCH_ADMIN) {
    filter.branchId = { $in: [...ctx.branchGrants] };
  } else if (access.role === ROLES.TUTOR) {
    const batches = await Batch.find({ _id: { $in: [...ctx.assignedBatchIds] }, archivedAt: null })
      .byTenant(instituteId)
      .select('students.studentId')
      .lean();
    const stuSet = new Set();
    for (const b of batches) {
      for (const s of b.students || []) {
        if (s.studentId) stuSet.add(String(s.studentId));
      }
    }
    filter._id = { $in: [...stuSet] };
  }

  if (query.branchId && access.role === ROLES.INSTITUTE_ADMIN) {
    filter.branchId = query.branchId;
  }
  if (query.batchId) {
    const bat = await Batch.findOne({ _id: query.batchId, archivedAt: null })
      .byTenant(instituteId)
      .select('branchId students.studentId')
      .lean();
    if (!bat) {
      return { items: [], pagination: { page: 1, limit: 25, total: 0, totalPages: 1 } };
    }
    if (access.role === ROLES.BRANCH_ADMIN && !ctx.branchGrants.has(String(bat.branchId))) {
      return { items: [], pagination: { page: 1, limit: 25, total: 0, totalPages: 1 } };
    }
    if (access.role === ROLES.TUTOR && !ctx.assignedBatchIds.has(String(bat._id))) {
      return { items: [], pagination: { page: 1, limit: 25, total: 0, totalPages: 1 } };
    }
    const batchStuIds = (bat.students || []).map((s) => s.studentId).filter(Boolean);
    if (filter._id && filter._id.$in) {
      const allowed = new Set(filter._id.$in.map(String));
      filter._id = { $in: batchStuIds.filter((id) => allowed.has(String(id))) };
    } else {
      filter._id = { $in: batchStuIds };
    }
  }

  if (query.search) {
    const rx = new RegExp(escapeRegex(query.search), 'i');
    filter.$or = [{ firstName: rx }, { lastName: rx }, { admissionNumber: rx }];
  }

  const page = Math.max(1, Number(query.page) || 1);
  const limit = Math.min(50, Math.max(1, Number(query.limit) || 20));
  const skip = (page - 1) * limit;

  const [docs, total] = await Promise.all([
    Student.find(filter)
      .byTenant(instituteId)
      .select('_id branchId firstName lastName admissionNumber rollNumber grade status')
      .sort({ firstName: 1, lastName: 1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    Student.countDocuments(filter).byTenant(instituteId),
  ]);

  return {
    items: docs.map((s) => ({
      _id: String(s._id),
      branchId: s.branchId ? String(s.branchId) : null,
      fullName: `${s.firstName || ''} ${s.lastName || ''}`.trim(),
      admissionNumber: s.admissionNumber || '',
      rollNumber: s.rollNumber || '',
      grade: s.grade || '',
      status: s.status,
    })),
    pagination: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
  };
};

const getAllowedResultStatuses = ({ isStaff, includeUnpublishedFinalized = true }) => {
  if (!isStaff) return [...STUDENT_VISIBLE_RESULT_STATUSES];
  if (includeUnpublishedFinalized) {
    return [RESULT_STATUSES.FINALIZED, RESULT_STATUSES.PUBLISHED, RESULT_STATUSES.CORRECTED];
  }
  return [...STUDENT_VISIBLE_RESULT_STATUSES];
};

module.exports = {
  toOid,
  resolveAnalyticsTarget,
  listScopedStudentsForAnalytics,
  getAllowedResultStatuses,
};
