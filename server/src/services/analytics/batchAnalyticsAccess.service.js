// server/src/services/analytics/batchAnalyticsAccess.service.js
// Centralized Tenant, Branch, Tutor-Batch Scope & Filter Normalization for Batch Analytics (Module 35).

const mongoose = require('mongoose');
const Batch = require('../../models/Batch');
const { RESULT_STATUSES } = require('../../models/Result');
const { PERMISSIONS, roleHasPermission } = require('../../authorization/permissions');
const { ROLES } = require('../../authorization/roles');
const { resolveAnalyticsDateWindow } = require('../../attendance/calculations');
const AppError = require('../../utils/AppError');
const resultAccess = require('../results/resultAccess.service');

const OFFICIAL_RESULT_STATUSES = Object.freeze([
  RESULT_STATUSES.FINALIZED,
  RESULT_STATUSES.PUBLISHED,
  RESULT_STATUSES.CORRECTED,
]);

const PROVISIONAL_RESULT_STATUSES = Object.freeze([
  RESULT_STATUSES.DRAFT,
  RESULT_STATUSES.PENDING_REVIEW,
]);

const CONDUCTED_ASSESSMENT_STATUSES = Object.freeze([
  'published',
  'active',
  'closed',
  'archived',
]);

const CONDUCTED_QUIZ_STATUSES = Object.freeze([
  'published',
  'active',
  'closed',
]);

const toOid = (id) =>
  id instanceof mongoose.Types.ObjectId ? id : mongoose.Types.ObjectId.createFromHexString(String(id));

const round2 = (value) => {
  if (value === null || value === undefined || Number.isNaN(Number(value))) return null;
  return Math.round(Number(value) * 100) / 100;
};

const clampNumber = (raw, fallback, min, max) => {
  if (raw === undefined || raw === null || raw === '') return fallback;
  const num = Number(raw);
  if (!Number.isFinite(num)) return fallback;
  return Math.min(max, Math.max(min, num));
};

const buildScopeKey = (filters) => {
  const parts = [
    `session=${filters.academicSessionId || 'all'}`,
    `subject=${filters.subjectId || 'all'}`,
    `assessment=${filters.assessmentId || 'all'}`,
    `period=${filters.attendancePeriod || 'all'}`,
    `from=${filters.dateFromKey || 'none'}`,
    `to=${filters.dateToKey || 'none'}`,
    `attTh=${filters.attendanceThreshold}`,
    `supTh=${filters.supportThreshold}`,
    `page=${filters.page}`,
    `limit=${filters.limit}`,
    `sort=${filters.sortBy}:${filters.sortDir}`,
    `q=${filters.search || ''}`,
  ];
  return parts.join('|').slice(0, 250);
};

const normalizeBatchAnalyticsFilters = (query = {}) => {
  const academicSessionId = query.academicSessionId && mongoose.Types.ObjectId.isValid(query.academicSessionId)
    ? String(query.academicSessionId)
    : null;
  const subjectId = query.subjectId && mongoose.Types.ObjectId.isValid(query.subjectId)
    ? String(query.subjectId)
    : null;
  const assessmentId = query.assessmentId && mongoose.Types.ObjectId.isValid(query.assessmentId)
    ? String(query.assessmentId)
    : null;

  const allowedPeriods = new Set(['7d', '30d', '90d', 'all', 'custom']);
  const attendancePeriod = allowedPeriods.has(query.attendancePeriod) ? query.attendancePeriod : 'all';

  let dateFrom = null;
  let dateTo = null;
  let dateFromKey = null;
  let dateToKey = null;

  if (query.dateFrom || query.dateTo) {
    const startRaw = query.dateFrom ? new Date(query.dateFrom) : null;
    const endRaw = query.dateTo ? new Date(query.dateTo) : null;
    if (startRaw && !Number.isNaN(startRaw.getTime())) {
      dateFrom = new Date(Date.UTC(startRaw.getUTCFullYear(), startRaw.getUTCMonth(), startRaw.getUTCDate(), 0, 0, 0, 0));
      dateFromKey = dateFrom.toISOString().slice(0, 10);
    }
    if (endRaw && !Number.isNaN(endRaw.getTime())) {
      dateTo = new Date(Date.UTC(endRaw.getUTCFullYear(), endRaw.getUTCMonth(), endRaw.getUTCDate(), 23, 59, 59, 999));
      dateToKey = dateTo.toISOString().slice(0, 10);
    }
  } else if (attendancePeriod !== 'all' && attendancePeriod !== 'custom') {
    const days = attendancePeriod === '7d' ? 7 : attendancePeriod === '30d' ? 30 : 90;
    const win = resolveAnalyticsDateWindow({ days });
    dateFrom = win.startDate;
    dateTo = win.endDate;
    dateFromKey = win.fromDateKey;
    dateToKey = win.toDateKey;
  }

  const attendanceThreshold = clampNumber(query.attendanceThreshold, 75, 1, 100);
  const supportThreshold = clampNumber(query.supportThreshold, 40, 1, 100);
  const page = Math.max(1, Math.floor(clampNumber(query.page, 1, 1, 1000)));
  const limit = Math.max(1, Math.min(50, Math.floor(clampNumber(query.limit, 10, 1, 50))));
  const allowedSorts = new Set(['averagePercentage', 'attendancePercentage', 'studentName', 'completedCount']);
  const sortBy = allowedSorts.has(query.sortBy) ? query.sortBy : 'averagePercentage';
  const sortDir = query.sortDir === 'asc' ? 'asc' : 'desc';
  const search = typeof query.search === 'string' ? query.search.trim().slice(0, 80) : '';

  const filters = {
    academicSessionId,
    subjectId,
    assessmentId,
    attendancePeriod,
    dateFrom,
    dateTo,
    dateFromKey,
    dateToKey,
    attendanceThreshold,
    supportThreshold,
    page,
    limit,
    sortBy,
    sortDir,
    search,
  };
  filters.scopeKey = buildScopeKey(filters);
  return filters;
};

const requireStaffBatchAnalyticsRole = (access) => {
  if (!roleHasPermission(access.role, PERMISSIONS.BATCH_ANALYTICS_READ) || !resultAccess.STAFF_ROLES.has(access.role)) {
    throw AppError.forbidden('Only authorized academic staff can access batch analytics.');
  }
};

const requirePlatformBatchAnalyticsAccess = (access) => {
  if (access?.role !== ROLES.SUPER_ADMIN || !roleHasPermission(access.role, PERMISSIONS.BATCH_ANALYTICS_PLATFORM)) {
    throw AppError.forbidden('Only platform administrators can view platform batch analytics summaries.');
  }
};

const resolveBatchTarget = async ({ access, requestedBatchId, requireExport = false }) => {
  requireStaffBatchAnalyticsRole(access);
  if (requireExport && !roleHasPermission(access.role, PERMISSIONS.BATCH_ANALYTICS_EXPORT)) {
    throw AppError.forbidden('You do not have permission to export batch analytics.');
  }
  if (!requestedBatchId || !mongoose.Types.ObjectId.isValid(requestedBatchId)) {
    throw AppError.badRequest('A valid batchId is required.');
  }

  const instituteId = resultAccess.requireInstituteScope(access);
  const ctx = await resultAccess.resolveAttemptViewerContext(access);

  const batch = await Batch.findOne({ _id: toOid(requestedBatchId), archivedAt: null })
    .byTenant(instituteId)
    .populate({ path: 'branchId', select: '_id name code status', options: { tenantId: instituteId } })
    .select('_id instituteId branchId name batchCode capacity status students tutors createdAt')
    .lean();

  if (!batch) {
    throw AppError.notFound('Batch analytics not found.');
  }

  const branchDocId = batch.branchId?._id ? String(batch.branchId._id) : batch.branchId ? String(batch.branchId) : null;

  if (access.role === ROLES.BRANCH_ADMIN) {
    if (!branchDocId || !ctx.branchGrants.has(branchDocId)) {
      throw AppError.notFound('Batch analytics not found.');
    }
  } else if (access.role === ROLES.TUTOR) {
    if (!ctx.assignedBatchIds.has(String(batch._id))) {
      throw AppError.notFound('Batch analytics not found.');
    }
    if (branchDocId && ctx.tutorBranchIds.size > 0 && !ctx.tutorBranchIds.has(branchDocId)) {
      throw AppError.notFound('Batch analytics not found.');
    }
  }

  return {
    instituteId,
    batch,
    branchId: branchDocId ? toOid(branchDocId) : null,
    enrolledStudentIds: (batch.students || []).map((entry) => toOid(entry.studentId)),
    ctx,
  };
};

const listScopedBatchesForAnalytics = async ({ access, query = {} }) => {
  requireStaffBatchAnalyticsRole(access);
  const instituteId = resultAccess.requireInstituteScope(access);
  const ctx = await resultAccess.resolveAttemptViewerContext(access);

  const filter = { archivedAt: null };
  if (query.status && ['active', 'archived'].includes(query.status)) {
    filter.status = query.status;
  } else {
    filter.status = 'active';
  }

  if (query.branchId && mongoose.Types.ObjectId.isValid(query.branchId)) {
    const requestedBranchId = String(query.branchId);
    if (access.role === ROLES.BRANCH_ADMIN && !ctx.branchGrants.has(requestedBranchId)) {
      return { items: [], total: 0 };
    }
    if (access.role === ROLES.TUTOR && ctx.tutorBranchIds.size > 0 && !ctx.tutorBranchIds.has(requestedBranchId)) {
      return { items: [], total: 0 };
    }
    filter.branchId = toOid(requestedBranchId);
  } else if (access.role === ROLES.BRANCH_ADMIN) {
    filter.branchId = { $in: [...ctx.branchGrants].map(toOid) };
  }

  if (access.role === ROLES.TUTOR) {
    const assigned = [...ctx.assignedBatchIds].map(toOid);
    if (assigned.length === 0) {
      return { items: [], total: 0 };
    }
    filter._id = { $in: assigned };
  }

  if (query.search && typeof query.search === 'string' && query.search.trim()) {
    const escaped = query.search.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    filter.$or = [
      { name: { $regex: escaped, $options: 'i' } },
      { batchCode: { $regex: escaped, $options: 'i' } },
    ];
  }

  const batches = await Batch.find(filter)
    .byTenant(instituteId)
    .populate({ path: 'branchId', select: '_id name code', options: { tenantId: instituteId } })
    .select('_id name batchCode capacity branchId status students tutors createdAt')
    .sort({ name: 1 })
    .limit(100)
    .lean();

  const items = batches.map((b) => ({
    batchId: String(b._id),
    name: b.name,
    batchCode: b.batchCode,
    status: b.status,
    capacity: b.capacity,
    enrolledCount: (b.students || []).length,
    tutorCount: (b.tutors || []).length,
    branch: b.branchId ? { branchId: String(b.branchId._id), name: b.branchId.name, code: b.branchId.code } : null,
  }));

  return { items, total: items.length };
};

const buildResultScopeMatch = ({ batchId, enrolledStudentIds = [], filters = {} }) => {
  const match = {
    archivedAt: null,
    $or: [
      { batchId: toOid(batchId) },
      ...(enrolledStudentIds.length > 0 ? [{ studentId: { $in: enrolledStudentIds }, batchId: null }] : []),
    ],
  };
  if (filters.academicSessionId) match.academicSessionId = toOid(filters.academicSessionId);
  if (filters.subjectId) {
    match.$and = [
      {
        $or: [
          { subjectId: toOid(filters.subjectId) },
          { 'subjectBreakdowns.subjectId': toOid(filters.subjectId) },
        ],
      },
    ];
  }
  if (filters.assessmentId) match.assessmentId = toOid(filters.assessmentId);
  if (filters.dateFrom || filters.dateTo) {
    match.createdAt = {};
    if (filters.dateFrom) match.createdAt.$gte = filters.dateFrom;
    if (filters.dateTo) match.createdAt.$lte = filters.dateTo;
  }
  return match;
};

const buildAssessmentScopeFilter = ({ batchId, filters = {} }) => {
  const filter = {
    batchIds: toOid(batchId),
    archivedAt: null,
    status: { $in: CONDUCTED_ASSESSMENT_STATUSES },
  };
  if (filters.academicSessionId) filter.academicSessionId = toOid(filters.academicSessionId);
  if (filters.subjectId) filter.subjectId = toOid(filters.subjectId);
  if (filters.assessmentId) filter._id = toOid(filters.assessmentId);
  if (filters.dateFrom || filters.dateTo) {
    filter.createdAt = {};
    if (filters.dateFrom) filter.createdAt.$gte = filters.dateFrom;
    if (filters.dateTo) filter.createdAt.$lte = filters.dateTo;
  }
  return filter;
};

const buildQuizScopeFilter = ({ batchId, filters = {} }) => {
  const filter = {
    batchIds: toOid(batchId),
    archivedAt: null,
    isSelfPractice: false,
    status: { $in: CONDUCTED_QUIZ_STATUSES },
  };
  if (filters.academicSessionId) filter.academicSessionId = toOid(filters.academicSessionId);
  if (filters.subjectId) filter.subjectId = toOid(filters.subjectId);
  if (filters.dateFrom || filters.dateTo) {
    filter.createdAt = {};
    if (filters.dateFrom) filter.createdAt.$gte = filters.dateFrom;
    if (filters.dateTo) filter.createdAt.$lte = filters.dateTo;
  }
  return filter;
};

module.exports = {
  OFFICIAL_RESULT_STATUSES,
  PROVISIONAL_RESULT_STATUSES,
  CONDUCTED_ASSESSMENT_STATUSES,
  CONDUCTED_QUIZ_STATUSES,
  toOid,
  round2,
  normalizeBatchAnalyticsFilters,
  requireStaffBatchAnalyticsRole,
  requirePlatformBatchAnalyticsAccess,
  resolveBatchTarget,
  listScopedBatchesForAnalytics,
  buildResultScopeMatch,
  buildAssessmentScopeFilter,
  buildQuizScopeFilter,
};
