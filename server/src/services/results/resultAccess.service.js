// server/src/services/results/resultAccess.service.js
// Centralized tenant scope, branch/batch/tutor ownership & verified student/parent access for Module 33 Results.

const Batch = require('../../models/Batch');
const Parent = require('../../models/Parent');
const Student = require('../../models/Student');
const StudentGuardian = require('../../models/StudentGuardian');
const { RESULT_STATUSES, STUDENT_VISIBLE_RESULT_STATUSES } = require('../../models/Result');
const { ROLES } = require('../../authorization/roles');
const AppError = require('../../utils/AppError');
const attemptAccess = require('../assessmentAttemptAccess.service');

const STAFF_ROLES = attemptAccess.STAFF_ROLES;

const assertStaffCanManageResult = ({ access, ctx, result, targetBranchId = undefined, targetBatchId = undefined }) => {
  if (!STAFF_ROLES.has(access.role)) {
    throw AppError.forbidden('Only authorized faculty and administrators may manage academic results.');
  }
  if (access.role === ROLES.INSTITUTE_ADMIN) return true;

  const branchId = targetBranchId !== undefined ? targetBranchId : result?.branchId;
  const batchId = targetBatchId !== undefined ? targetBatchId : result?.batchId;

  if (access.role === ROLES.BRANCH_ADMIN) {
    if (branchId && !ctx.branchGrants.has(String(branchId))) {
      throw AppError.notFound('Result record not found.');
    }
    if (!branchId && result && String(result.createdBy) !== ctx.userIdStr) {
      throw AppError.notFound('Result record not found.');
    }
    return true;
  }

  if (access.role === ROLES.TUTOR) {
    if (branchId && ctx.tutorBranchIds.size > 0 && !ctx.tutorBranchIds.has(String(branchId))) {
      throw AppError.forbidden('You can only manage results within your assigned branches.');
    }
    if (batchId && !ctx.assignedBatchIds.has(String(batchId))) {
      if (!result || String(result.createdBy) !== ctx.userIdStr) {
        throw AppError.notFound('Result record not found.');
      }
    }
    if (result && !batchId && String(result.createdBy) !== ctx.userIdStr) {
      throw AppError.notFound('Result record not found.');
    }
    return true;
  }

  throw AppError.forbidden('Unauthorized result access.');
};

const assertStaffCanAccessSource = ({ access, ctx, sourceDoc }) => {
  if (!STAFF_ROLES.has(access.role)) {
    throw AppError.forbidden('Only authorized faculty and administrators may consolidate results.');
  }
  if (access.role === ROLES.INSTITUTE_ADMIN) return true;

  if (access.role === ROLES.BRANCH_ADMIN) {
    if (sourceDoc.branchId && !ctx.branchGrants.has(String(sourceDoc.branchId))) {
      throw AppError.notFound('Academic source not found.');
    }
    return true;
  }

  if (access.role === ROLES.TUTOR) {
    if (sourceDoc.branchId && ctx.tutorBranchIds.size > 0 && !ctx.tutorBranchIds.has(String(sourceDoc.branchId))) {
      throw AppError.forbidden('Source belongs to a branch outside your assignments.');
    }
    const isCreator = String(sourceDoc.createdBy) === ctx.userIdStr;
    const inBatch = (sourceDoc.batchIds || []).some((b) => ctx.assignedBatchIds.has(String(b)));
    if (!isCreator && !inBatch) {
      throw AppError.notFound('Academic source not found.');
    }
    return true;
  }

  throw AppError.forbidden('Unauthorized access.');
};

const verifyParentChildLink = async ({ instituteId, access, studentId }) => {
  if (access.role !== ROLES.PARENT) {
    throw AppError.forbidden('Parent role required.');
  }
  const parent = await Parent.findOne({ linkedUserId: access.userId, archivedAt: null })
    .byTenant(instituteId)
    .select('_id status')
    .lean();
  if (!parent || parent.status === 'archived') {
    throw AppError.forbidden('Linked parent profile is not active.', { code: 'PARENT_NOT_LINKED' });
  }

  const guardian = await StudentGuardian.findOne({
    parentId: parent._id,
    studentId,
    status: 'active',
  })
    .byTenant(instituteId)
    .select('_id studentId')
    .lean();
  if (!guardian) {
    throw AppError.notFound('Student results not found.');
  }

  const student = await Student.findOne({ _id: studentId, archivedAt: null })
    .byTenant(instituteId)
    .select('_id branchId firstName lastName admissionNumber rollNumber')
    .lean();
  if (!student) {
    throw AppError.notFound('Student results not found.');
  }

  return { parent, student };
};

const resolveStudentBatchMap = async ({ instituteId, studentIds = [], preferredBatchIds = [] }) => {
  const uniqueStu = [...new Set(studentIds.map(String))];
  const map = new Map();
  if (uniqueStu.length === 0) return map;

  const query = {
    archivedAt: null,
    'students.studentId': { $in: uniqueStu },
  };
  if (Array.isArray(preferredBatchIds) && preferredBatchIds.length > 0) {
    query._id = { $in: preferredBatchIds };
  }

  const batches = await Batch.find(query)
    .byTenant(instituteId)
    .select('_id branchId academicSessionId courseId students.studentId')
    .lean();

  for (const b of batches) {
    for (const s of b.students || []) {
      const k = String(s.studentId);
      if (!map.has(k)) {
        map.set(k, {
          batchId: b._id,
          branchId: b.branchId || null,
          academicSessionId: b.academicSessionId || null,
          courseId: b.courseId || null,
        });
      }
    }
  }
  return map;
};

const isResultVisibleToStudentOrParent = (result) =>
  Boolean(result && STUDENT_VISIBLE_RESULT_STATUSES.includes(result.status));

const buildStaffScopeFilter = ({ access, ctx }) => {
  if (access.role === ROLES.INSTITUTE_ADMIN) return {};
  if (access.role === ROLES.BRANCH_ADMIN) {
    const branchList = [...ctx.branchGrants];
    return {
      $or: [
        { branchId: { $in: branchList } },
        { branchId: null, createdBy: access.userId },
      ],
    };
  }
  if (access.role === ROLES.TUTOR) {
    const batchList = [...ctx.assignedBatchIds];
    return {
      $or: [
        { batchId: { $in: batchList } },
        { createdBy: access.userId },
      ],
    };
  }
  return { _id: null };
};

const PROTECTED_IMMUTABLE_STATUSES = new Set([
  RESULT_STATUSES.FINALIZED,
  RESULT_STATUSES.PUBLISHED,
  RESULT_STATUSES.CORRECTED,
  RESULT_STATUSES.ARCHIVED,
]);

module.exports = {
  STAFF_ROLES,
  PROTECTED_IMMUTABLE_STATUSES,
  requireInstituteScope: attemptAccess.requireInstituteScope,
  resolveAttemptViewerContext: attemptAccess.resolveAttemptViewerContext,
  resolveStudentContext: attemptAccess.resolveStudentContext,
  assertStaffCanManageResult,
  assertStaffCanAccessSource,
  verifyParentChildLink,
  resolveStudentBatchMap,
  isResultVisibleToStudentOrParent,
  buildStaffScopeFilter,
};
