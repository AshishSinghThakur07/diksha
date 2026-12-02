// server/src/services/fees/feeAccess.service.js
// Centralized Tenant, Institute Fee Settings, Branch Scope & Entity Reference Verification (Module 36).

const mongoose = require('mongoose');
const AcademicSession = require('../../models/AcademicSession');
const Batch = require('../../models/Batch');
const Branch = require('../../models/Branch');
const Course = require('../../models/Course');
const Institute = require('../../models/Institute');
const { PERMISSIONS, roleHasPermission } = require('../../authorization/permissions');
const { ROLES } = require('../../authorization/roles');
const AppError = require('../../utils/AppError');

const STAFF_FEE_ROLES = new Set([ROLES.INSTITUTE_ADMIN, ROLES.BRANCH_ADMIN]);

const toOid = (id) =>
  id instanceof mongoose.Types.ObjectId ? id : mongoose.Types.ObjectId.createFromHexString(String(id));

// Lock in the adapter's collection order before reading balances for a ledger mutation.
const withFeeLedgerLock = (work) => mongoose.connection.transactionForCollection('fee_installments', () =>
  mongoose.connection.transactionForCollection('student_fees', work));

const requireFeeInstituteContext = async (access, permission, { requireEnabled = true } = {}) => {
  if (!access || !access.instituteId || !access.role) {
    throw AppError.forbidden('Institute context is required for fee operations.');
  }
  if (permission && !roleHasPermission(access.role, permission)) {
    throw AppError.forbidden('You do not have permission to perform this fee action.');
  }
  const institute = await Institute.findById(access.instituteId)
    .select('_id name settings.feesEnabled settings.currency status')
    .lean();
  if (!institute) {
    throw AppError.notFound('Institute not found.');
  }
  if (requireEnabled && institute.settings?.feesEnabled === false) {
    throw AppError.forbidden('Fee management is currently disabled for this institute.');
  }
  return {
    instituteId: toOid(institute._id),
    currency: String(institute.settings?.currency || 'INR').toUpperCase(),
    institute,
  };
};

const assertStaffFeeRole = (access, permission) => {
  if (!access || !STAFF_FEE_ROLES.has(access.role) || !roleHasPermission(access.role, permission)) {
    throw AppError.forbidden('Only authorized fee administrators may access this endpoint.');
  }
};

const assertBranchWritable = (access, branchId) => {
  if (access.role === ROLES.INSTITUTE_ADMIN) return;
  if (access.role === ROLES.BRANCH_ADMIN) {
    if (!branchId || !access.branchGrants?.has(String(branchId))) {
      throw AppError.notFound('Target branch is not accessible for your role.');
    }
    return;
  }
  throw AppError.forbidden();
};

const assertBranchReadable = (access, branchId, { allowInstituteWideNull = true } = {}) => {
  if (access.role === ROLES.INSTITUTE_ADMIN) return;
  if (access.role === ROLES.BRANCH_ADMIN) {
    if (branchId === null || branchId === undefined) {
      if (allowInstituteWideNull) return;
      throw AppError.notFound('Resource not found.');
    }
    if (!access.branchGrants?.has(String(branchId))) {
      throw AppError.notFound('Resource not found.');
    }
    return;
  }
  throw AppError.forbidden();
};

const buildBranchReadFilter = (access, requestedBranchId = null, { includeInstituteWide = true } = {}) => {
  if (requestedBranchId) {
    const idStr = String(requestedBranchId);
    if (access.role === ROLES.BRANCH_ADMIN && !access.branchGrants?.has(idStr)) {
      return { _id: null };
    }
    return { branchId: toOid(idStr) };
  }
  if (access.role === ROLES.INSTITUTE_ADMIN) return {};
  if (access.role === ROLES.BRANCH_ADMIN) {
    const grantIds = [...(access.branchGrants?.keys() || [])].map(toOid);
    if (grantIds.length === 0) {
      return includeInstituteWide ? { branchId: null } : { _id: null };
    }
    return includeInstituteWide
      ? { $or: [{ branchId: { $in: grantIds } }, { branchId: null }] }
      : { branchId: { $in: grantIds } };
  }
  return { _id: null };
};

const validateFeeStructureReferences = async ({
  instituteId,
  access,
  branchId = null,
  academicSessionId,
  applicableCourseIds = [],
  applicableBatchIds = [],
}) => {
  if (branchId !== null && branchId !== undefined) {
    assertBranchWritable(access, branchId);
    const branch = await Branch.findOne({ _id: toOid(branchId), status: { $ne: 'archived' } })
      .byTenant(instituteId)
      .select('_id status')
      .lean();
    if (!branch) {
      throw AppError.badRequest('Selected branch does not exist or is archived.');
    }
  } else if (access.role === ROLES.BRANCH_ADMIN) {
    // Branch admins must bind created structures to one of their granted operational branches
    throw AppError.forbidden('Branch administrators must assign a granted branchId when managing fee structures.');
  }

  const session = await AcademicSession.findOne({ _id: toOid(academicSessionId), status: { $ne: 'archived' } })
    .byTenant(instituteId)
    .select('_id branchId name status')
    .lean();
  if (!session) {
    throw AppError.badRequest('Selected academic session is missing or archived.');
  }
  if (session.branchId && branchId && String(session.branchId) !== String(branchId)) {
    throw AppError.badRequest('Academic session belongs to a different branch than the fee structure.');
  }

  const uniqueCourseIds = [...new Set((applicableCourseIds || []).map(String))];
  if (uniqueCourseIds.length > 0) {
    const foundCourses = await Course.countDocuments({
      _id: { $in: uniqueCourseIds.map(toOid) },
      status: { $ne: 'archived' },
    }).byTenant(instituteId);
    if (foundCourses !== uniqueCourseIds.length) {
      throw AppError.badRequest('One or more selected courses do not exist in this institute.');
    }
  }

  const uniqueBatchIds = [...new Set((applicableBatchIds || []).map(String))];
  if (uniqueBatchIds.length > 0) {
    const batchQuery = {
      _id: { $in: uniqueBatchIds.map(toOid) },
      archivedAt: null,
    };
    if (branchId) batchQuery.branchId = toOid(branchId);
    const foundBatches = await Batch.countDocuments(batchQuery).byTenant(instituteId);
    if (foundBatches !== uniqueBatchIds.length) {
      throw AppError.badRequest('One or more selected batches are invalid or belong to a different branch.');
    }
  }
};

module.exports = {
  STAFF_FEE_ROLES,
  PERMISSIONS,
  toOid,
  withFeeLedgerLock,
  requireFeeInstituteContext,
  assertStaffFeeRole,
  assertBranchWritable,
  assertBranchReadable,
  buildBranchReadFilter,
  validateFeeStructureReferences,
};
