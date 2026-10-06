// server/src/services/branch.policy.js
// Shared guards for every branch operation: load a branch within the caller's scope,
// turn an authorization decision into the right HTTP error, map database write errors.

const Branch = require('../models/Branch');
const AppError = require('../utils/AppError');
const { decide, branchScopeFilter, REASONS } = require('../authorization/accessContext');
const { parse, objectIdSchema } = require('../validators/branch.validator');

/**
 * Load a branch the caller is allowed to know about.
 * Outside the caller's institute OR branch scope ⇒ 404 — never a 403, so ids cannot be probed.
 */
const loadScopedBranch = async (access, id) => {
  parse(objectIdSchema, id); // malformed id ⇒ 400
  const branch = await Branch.findOne({ $and: [{ _id: id }, branchScopeFilter(access)] })
    .byTenant(access.instituteId)
    .lean();
  if (!branch) throw AppError.notFound('Branch not found.');
  return branch;
};

/** Throw the right error if `permission` is not allowed (optionally on a specific branch). */
const assertAllowed = (access, permission, branch = null) => {
  const decision = decide(access, permission, branch);
  if (decision.allowed) return;

  switch (decision.reason) {
    case REASONS.OUT_OF_SCOPE:
      throw AppError.notFound('Branch not found.');
    case REASONS.BRANCH_SUSPENDED:
      throw AppError.forbidden('This branch is suspended. Only institute administrators can change it.', {
        code: 'BRANCH_SUSPENDED',
      });
    case REASONS.BRANCH_ARCHIVED:
      throw AppError.forbidden('This branch is archived and read-only. Restore it to make changes.', {
        code: 'BRANCH_ARCHIVED',
      });
    default:
      throw AppError.forbidden();
  }
};

/**
 * Translate MongoDB duplicate-key errors into field-level 409s (no index names, ids or values leak).
 * Returns the original error for anything else.
 */
const mapWriteError = (err) => {
  if (err && err.code === 11000) {
    const pattern = err.keyPattern || {};
    if (pattern.code !== undefined) {
      return AppError.conflict('This branch code is already used in your institute.', {
        errors: { code: 'This branch code is already in use.' },
      });
    }
    if (pattern.slug !== undefined) {
      return AppError.conflict('This slug is already used in your institute.', {
        errors: { slug: 'This slug is already in use.' },
      });
    }
    if (pattern.instituteId !== undefined) {
      // partial unique index on isHeadOffice
      return AppError.conflict('This institute already has a head office branch.', { code: 'HEAD_OFFICE_EXISTS' });
    }
  }
  return err;
};

const isHeadOfficeConflict = (err) =>
  !!err && err.code === 11000 && err.keyPattern && err.keyPattern.instituteId !== undefined &&
  err.keyPattern.code === undefined && err.keyPattern.slug === undefined;

module.exports = { loadScopedBranch, assertAllowed, mapWriteError, isHeadOfficeConflict };
