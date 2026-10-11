// server/src/services/student.policy.js
// Shared guards for every student operation: load a student within the caller's tenant and branch scope, turn an authorization decision into the
// right HTTP error, map database write errors.

const Student = require('../models/Student');
const AppError = require('../utils/AppError');
const { decide, REASONS } = require('../authorization/accessContext');
const { loadScopedBranch } = require('./branch.policy');
const { parse, objectIdSchema } = require('../validators/student.validator');

/**
 * Mongo filter fragment restricting a STUDENT query to the branches the caller may see (the tenant is applied separately by `.byTenant`).
 * Institute-wide roles: every branch. Branch-scoped roles: only the branches they hold an active grant for — none ⇒ nothing matches.
 */
const studentScopeFilter = (access) => {
  if (access.isInstituteWide) return {};
  return { branchId: { $in: [...access.branchGrants.keys()] } };
};

/**
 * Load a student the caller is allowed to know about, together with its branch.
 * Outside the caller's institute OR branch scope ⇒ 404 — never a 403, so ids cannot be probed. A malformed id is a 400.
 */
const loadScopedStudent = async (access, id) => {
  parse(objectIdSchema, id);
  const student = await Student.findOne({ $and: [{ _id: id }, studentScopeFilter(access)] })
    .byTenant(access.instituteId)
    .lean();
  if (!student) throw AppError.notFound('Student not found.');
  const branch = await loadScopedBranch(access, String(student.branchId));
  return { student, branch };
};

/**
 * Throw the right error if `permission` is not allowed (optionally ON a branch, which also applies the branch status gate).
 * An out-of-scope target is "not found", exactly like a missing one.
 */
const assertAllowed = (access, permission, branch = null) => {
  const decision = decide(access, permission, branch);
  if (decision.allowed) return;

  switch (decision.reason) {
    case REASONS.OUT_OF_SCOPE:
      throw AppError.notFound('Student not found.');
    case REASONS.BRANCH_SUSPENDED:
      throw AppError.forbidden("This student's branch is suspended. Only institute administrators can change its students.", { code: 'BRANCH_SUSPENDED' });
    case REASONS.BRANCH_ARCHIVED:
      throw AppError.forbidden("This student's branch is archived, so its students are read-only.", { code: 'BRANCH_ARCHIVED' });
    default:
      throw AppError.forbidden();
  }
};

/** Archived records are read-only. */
const assertNotArchived = (student) => {
  if (student.archivedAt) throw AppError.conflict('This student record is archived and read-only.', { code: 'STUDENT_ARCHIVED' });
};

/**
 * Translate MongoDB duplicate-key errors into safe 409s (no index names, ids or values leak).
 * Returns the original error for anything else.
 */
const mapWriteError = (err) => {
  if (err && err.code === 11000) {
    const pattern = err.keyPattern || {};
    if (pattern.dedupeKey !== undefined) {
      return AppError.conflict(
        'A student with the same name and date of birth (or contact) is already admitted in your institute. Check the existing record, or add a middle name to tell them apart.',
        { code: 'DUPLICATE_STUDENT' }
      );
    }
    if (pattern.admissionNumber !== undefined) {
      return AppError.conflict('That admission number is already in use. Please try again.', { code: 'ADMISSION_NUMBER_TAKEN' });
    }
  }
  return err;
};

const isAdmissionNumberConflict = (err) => !!err && err.code === 11000 && !!err.keyPattern && err.keyPattern.admissionNumber !== undefined;

module.exports = { studentScopeFilter, loadScopedStudent, assertAllowed, assertNotArchived, mapWriteError, isAdmissionNumberConflict };
