// server/src/services/tutor.policy.js
// Shared guards for every tutor operation: load a tutor within the caller's tenant (and, for branch-scoped roles, branch-assignment) scope,
// turn an authorization decision into the right HTTP error, map database write errors.
//
// Unlike Student (one immutable branchId, so scope is a simple field match), a tutor may be assigned to SEVERAL branches at once, so a
// branch-scoped caller's visible set is resolved by querying TutorBranchAssignment — "every tutor with at least one assignment to a branch I am
// granted." This is necessarily async (it is a database query), unlike branchScopeFilter / studentScopeFilter.

const Tutor = require('../models/Tutor');
const TutorBranchAssignment = require('../models/TutorBranchAssignment');
const AppError = require('../utils/AppError');
const { decide, REASONS } = require('../authorization/accessContext');
const { parse, objectIdSchema } = require('../validators/tutor.validator');

/**
 * The ids of tutors visible to this caller through branch assignment. Institute-wide roles need no filter at all (null means "no restriction").
 * A branch-scoped caller with no grants sees none.
 * @returns {Promise<string[]|null>} null = unrestricted
 */
const visibleTutorIds = async (access) => {
  if (access.isInstituteWide) return null;
  const branchIds = [...access.branchGrants.keys()];
  if (branchIds.length === 0) return [];
  const ids = await TutorBranchAssignment.distinct('tutorId', { branchId: { $in: branchIds } }).byTenant(access.instituteId);
  return ids.map(String);
};

/**
 * Mongo filter fragment restricting a TUTOR query to the tutors the caller may see (the tenant is applied separately by `.byTenant`).
 */
const tutorScopeFilter = async (access) => {
  const ids = await visibleTutorIds(access);
  return ids === null ? {} : { _id: { $in: ids } };
};

/**
 * Load a tutor the caller is allowed to know about.
 * Outside the caller's institute OR branch-assignment scope ⇒ 404 — never a 403, so ids cannot be probed. A malformed id is a 400.
 */
const loadScopedTutor = async (access, id) => {
  parse(objectIdSchema, id);
  const filter = await tutorScopeFilter(access);
  const tutor = await Tutor.findOne({ $and: [{ _id: id }, filter] }).byTenant(access.instituteId).lean();
  if (!tutor) throw AppError.notFound('Tutor not found.');
  return tutor;
};

/**
 * Throw the right error if `permission` is not allowed (optionally ON a branch, which also applies the branch status gate — used only by
 * branch-association operations; see docs/modules/module-11/AUTHORIZATION.md §3).
 * An out-of-scope target is "not found", exactly like a missing one.
 */
const assertAllowed = (access, permission, branch = null) => {
  const decision = decide(access, permission, branch);
  if (decision.allowed) return;

  switch (decision.reason) {
    case REASONS.OUT_OF_SCOPE:
      throw AppError.notFound('Branch not found.');
    case REASONS.BRANCH_SUSPENDED:
      throw AppError.forbidden('This branch is suspended. Only institute administrators can manage its tutor assignments.', { code: 'BRANCH_SUSPENDED' });
    case REASONS.BRANCH_ARCHIVED:
      throw AppError.forbidden('This branch is archived and read-only.', { code: 'BRANCH_ARCHIVED' });
    default:
      throw AppError.forbidden();
  }
};

/** Archived records are read-only. */
const assertNotArchived = (tutor) => {
  if (tutor.archivedAt) throw AppError.conflict('This tutor record is archived and read-only.', { code: 'TUTOR_ARCHIVED' });
};

/**
 * Translate MongoDB duplicate-key errors into safe 409s (no index names, ids or values leak).
 * Returns the original error for anything else.
 */
const mapWriteError = (err) => {
  if (err && err.code === 11000) {
    const pattern = err.keyPattern || {};
    if (pattern.tutorCode !== undefined) {
      return AppError.conflict('That tutor code is already in use. Please try again.', { code: 'TUTOR_CODE_TAKEN' });
    }
    if (pattern.linkedUserId !== undefined) {
      return AppError.conflict('That user account is already linked to another tutor record.', { code: 'ACCOUNT_ALREADY_LINKED' });
    }
  }
  return err;
};

const isTutorCodeConflict = (err) => !!err && err.code === 11000 && !!err.keyPattern && err.keyPattern.tutorCode !== undefined;

module.exports = { visibleTutorIds, tutorScopeFilter, loadScopedTutor, assertAllowed, assertNotArchived, mapWriteError, isTutorCodeConflict };
