// server/src/services/results/resultQuery.service.js
// Staff/Student/Parent Result Queries, Summary Metrics & Audit History Retrieval (Module 33).

const Batch = require('../../models/Batch');
const Result = require('../../models/Result');
const ResultAuditHistory = require('../../models/ResultAuditHistory');
const Student = require('../../models/Student');
const { RESULT_STATUSES, STUDENT_VISIBLE_RESULT_STATUSES } = Result;
const { PERMISSIONS, roleHasPermission } = require('../../authorization/permissions');
const { ROLES } = require('../../authorization/roles');
const AppError = require('../../utils/AppError');
const resultAccess = require('./resultAccess.service');

const escapeRegex = (str) => String(str).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const hydrateResultRows = async ({ instituteId, docs }) => {
  if (!Array.isArray(docs) || docs.length === 0) return [];
  const stuIds = [...new Set(docs.map((d) => String(d.studentId)).filter(Boolean))];
  const batchIds = [...new Set(docs.map((d) => (d.batchId ? String(d.batchId) : null)).filter(Boolean))];

  const [students, batches] = await Promise.all([
    Student.find({ _id: { $in: stuIds } })
      .byTenant(instituteId)
      .select('_id firstName lastName admissionNumber rollNumber')
      .lean(),
    batchIds.length > 0
      ? Batch.find({ _id: { $in: batchIds } }).byTenant(instituteId).select('_id name batchCode').lean()
      : [],
  ]);

  const stuMap = new Map(students.map((s) => [String(s._id), s]));
  const batchMap = new Map(batches.map((b) => [String(b._id), b]));

  return docs.map((d) => {
    const stu = stuMap.get(String(d.studentId));
    const bat = d.batchId ? batchMap.get(String(d.batchId)) : null;
    return {
      ...d,
      student: stu
        ? {
            _id: String(stu._id),
            fullName: `${stu.firstName || ''} ${stu.lastName || ''}`.trim(),
            admissionNumber: stu.admissionNumber || '',
            rollNumber: stu.rollNumber || '',
          }
        : null,
      batch: bat ? { _id: String(bat._id), name: bat.name, batchCode: bat.batchCode } : null,
    };
  });
};

const listStaffResults = async ({ access, query = {} }) => {
  if (!roleHasPermission(access.role, PERMISSIONS.RESULT_READ) || !resultAccess.STAFF_ROLES.has(access.role)) {
    throw AppError.forbidden('You do not have permission to view institute result registers.');
  }
  const instituteId = resultAccess.requireInstituteScope(access);
  const ctx = await resultAccess.resolveAttemptViewerContext(access);
  const scopeFilter = resultAccess.buildStaffScopeFilter({ access, ctx });

  const filter = { ...scopeFilter };
  if (query.sourceType) filter.sourceType = query.sourceType;
  if (query.status) filter.status = query.status;
  if (query.assessmentId) filter.assessmentId = query.assessmentId;
  if (query.quizId) filter.quizId = query.quizId;
  if (query.batchId) filter.batchId = query.batchId;
  if (query.subjectId) filter.subjectId = query.subjectId;
  if (query.academicSessionId) filter.academicSessionId = query.academicSessionId;
  if (query.studentId) filter.studentId = query.studentId;
  if (query.isProvisional !== undefined) filter.isProvisional = query.isProvisional;

  if (query.search) {
    const rx = new RegExp(escapeRegex(query.search), 'i');
    const matchedStudents = await Student.find({
      $or: [{ firstName: rx }, { lastName: rx }, { admissionNumber: rx }],
    })
      .byTenant(instituteId)
      .select('_id')
      .lean();
    const stuIds = matchedStudents.map((s) => s._id);
    filter.$and = [
      ...(filter.$and || []),
      { $or: [{ title: rx }, { termCode: rx }, ...(stuIds.length > 0 ? [{ studentId: { $in: stuIds } }] : [])] },
    ];
  }

  const page = Math.max(1, Number(query.page) || 1);
  const limit = Math.min(100, Math.max(1, Number(query.limit) || 25));
  const skip = (page - 1) * limit;

  const [docs, total] = await Promise.all([
    Result.find(filter)
      .byTenant(instituteId)
      .sort({ updatedAt: -1, _id: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    Result.countDocuments(filter).byTenant(instituteId),
  ]);

  const items = await hydrateResultRows({ instituteId, docs });
  return {
    items,
    pagination: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
  };
};

const getStaffResultSummary = async ({ access }) => {
  if (!roleHasPermission(access.role, PERMISSIONS.RESULT_READ) || !resultAccess.STAFF_ROLES.has(access.role)) {
    throw AppError.forbidden('You do not have permission to view result summary.');
  }
  const instituteId = resultAccess.requireInstituteScope(access);
  const ctx = await resultAccess.resolveAttemptViewerContext(access);
  const scopeFilter = resultAccess.buildStaffScopeFilter({ access, ctx });

  const docs = await Result.find(scopeFilter)
    .byTenant(instituteId)
    .select('status isProvisional passed percentage')
    .lean();

  const byStatus = {
    draft: 0,
    pending_review: 0,
    finalized: 0,
    published: 0,
    corrected: 0,
    archived: 0,
  };
  let provisionalCount = 0;
  let passedCount = 0;
  let pctSum = 0;

  for (const d of docs) {
    if (Object.hasOwn(byStatus, d.status)) byStatus[d.status] += 1;
    if (d.isProvisional) provisionalCount += 1;
    if (d.passed) passedCount += 1;
    pctSum += Number(d.percentage || 0);
  }

  return {
    totalResults: docs.length,
    byStatus,
    pendingPublicationCount: byStatus.finalized,
    provisionalCount,
    passedCount,
    passRate: docs.length > 0 ? Math.round((passedCount / docs.length) * 10000) / 100 : 0,
    averagePercentage: docs.length > 0 ? Math.round((pctSum / docs.length) * 100) / 100 : 0,
  };
};

const getResultAuditHistory = async ({ access, resultId }) => {
  if (!roleHasPermission(access.role, PERMISSIONS.RESULT_READ) || !resultAccess.STAFF_ROLES.has(access.role)) {
    throw AppError.forbidden('Only authorized faculty and administrators may view result audit history.');
  }
  const instituteId = resultAccess.requireInstituteScope(access);
  const ctx = await resultAccess.resolveAttemptViewerContext(access);
  const result = await Result.findOne({ _id: resultId }).byTenant(instituteId).lean();
  if (!result) throw AppError.notFound('Result record not found.');
  resultAccess.assertStaffCanManageResult({ access, ctx, result });

  const history = await ResultAuditHistory.find({ resultId: result._id })
    .byTenant(instituteId)
    .sort({ version: -1 })
    .lean();

  return { resultId: String(result._id), currentVersion: result.currentVersion, history };
};

const getResultById = async ({ access, resultId }) => {
  const instituteId = resultAccess.requireInstituteScope(access);

  if (resultAccess.STAFF_ROLES.has(access.role)) {
    if (!roleHasPermission(access.role, PERMISSIONS.RESULT_READ)) {
      throw AppError.forbidden('You do not have permission to view this result.');
    }
    const ctx = await resultAccess.resolveAttemptViewerContext(access);
    const doc = await Result.findOne({ _id: resultId }).byTenant(instituteId).lean();
    if (!doc) throw AppError.notFound('Result record not found.');
    resultAccess.assertStaffCanManageResult({ access, ctx, result: doc });
    const [hydrated] = await hydrateResultRows({ instituteId, docs: [doc] });
    return { result: hydrated };
  }

  if (!roleHasPermission(access.role, PERMISSIONS.RESULT_READ_OWN)) {
    throw AppError.forbidden('You do not have permission to view results.');
  }
  const doc = await Result.findOne({
    _id: resultId,
    status: { $in: STUDENT_VISIBLE_RESULT_STATUSES },
  })
    .byTenant(instituteId)
    .lean();
  if (!doc) throw AppError.notFound('Published result not found.');

  if (access.role === ROLES.STUDENT) {
    const stuCtx = await resultAccess.resolveStudentContext(access, { requireStudentRole: true });
    if (String(doc.studentId) !== String(stuCtx.student._id)) {
      throw AppError.notFound('Published result not found.');
    }
  } else if (access.role === ROLES.PARENT) {
    await resultAccess.verifyParentChildLink({ instituteId, access, studentId: doc.studentId });
  } else {
    throw AppError.forbidden('Unauthorized result access.');
  }

  const [hydrated] = await hydrateResultRows({ instituteId, docs: [doc] });
  return { result: sanitizeResultForStudentOrParent(hydrated) };
};

const sanitizeResultForStudentOrParent = (row) => {
  if (!row) return null;
  const safe = { ...row };
  if (!safe.policySnapshot?.rankEnabled) {
    safe.rank = null;
  }
  if (safe.status === RESULT_STATUSES.DRAFT || safe.status === RESULT_STATUSES.PENDING_REVIEW) {
    return null;
  }
  return safe;
};

const listStudentOwnResults = async ({ access, query = {} }) => {
  if (!roleHasPermission(access.role, PERMISSIONS.RESULT_READ_OWN) || access.role !== ROLES.STUDENT) {
    throw AppError.forbidden('Only authenticated students may access their personal result history.');
  }
  const instituteId = resultAccess.requireInstituteScope(access);
  const stuCtx = await resultAccess.resolveStudentContext(access, { requireStudentRole: true });

  const filter = {
    studentId: stuCtx.student._id,
    status: { $in: STUDENT_VISIBLE_RESULT_STATUSES },
  };
  if (query.sourceType) filter.sourceType = query.sourceType;
  if (query.subjectId) filter.subjectId = query.subjectId;
  if (query.academicSessionId) filter.academicSessionId = query.academicSessionId;

  const docs = await Result.find(filter)
    .byTenant(instituteId)
    .sort({ publishedAt: -1, updatedAt: -1 })
    .lean();

  const hydrated = await hydrateResultRows({ instituteId, docs });
  return {
    student: {
      _id: String(stuCtx.student._id),
      fullName: `${stuCtx.student.firstName || ''} ${stuCtx.student.lastName || ''}`.trim(),
      admissionNumber: stuCtx.student.admissionNumber || '',
    },
    items: hydrated.map(sanitizeResultForStudentOrParent).filter(Boolean),
  };
};

const listParentChildResults = async ({ access, studentId, query = {} }) => {
  if (!roleHasPermission(access.role, PERMISSIONS.RESULT_READ_OWN) || access.role !== ROLES.PARENT) {
    throw AppError.forbidden('Only authenticated parents may access linked child results.');
  }
  const instituteId = resultAccess.requireInstituteScope(access);
  const { student } = await resultAccess.verifyParentChildLink({ instituteId, access, studentId });

  const filter = {
    studentId: student._id,
    status: { $in: STUDENT_VISIBLE_RESULT_STATUSES },
  };
  if (query.sourceType) filter.sourceType = query.sourceType;
  if (query.subjectId) filter.subjectId = query.subjectId;
  if (query.academicSessionId) filter.academicSessionId = query.academicSessionId;

  const docs = await Result.find(filter)
    .byTenant(instituteId)
    .sort({ publishedAt: -1, updatedAt: -1 })
    .lean();

  const hydrated = await hydrateResultRows({ instituteId, docs });
  return {
    student: {
      _id: String(student._id),
      fullName: `${student.firstName || ''} ${student.lastName || ''}`.trim(),
      admissionNumber: student.admissionNumber || '',
    },
    items: hydrated.map(sanitizeResultForStudentOrParent).filter(Boolean),
  };
};

module.exports = {
  listStaffResults,
  getStaffResultSummary,
  getResultAuditHistory,
  getResultById,
  listStudentOwnResults,
  listParentChildResults,
  hydrateResultRows,
  sanitizeResultForStudentOrParent,
};
