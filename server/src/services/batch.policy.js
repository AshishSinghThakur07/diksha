// server/src/services/batch.policy.js
// Shared guards for every batch operation: load a batch within the caller's tenant and branch scope, turn an
// authorization decision into the right HTTP error, map database write errors.

const Batch = require('../models/Batch');
const AppError = require('../utils/AppError');
const { decide, batchScopeFilter, REASONS } = require('../authorization/accessContext');
const { loadScopedBranch } = require('./branch.policy');
const { parse, objectIdSchema } = require('../validators/batch.validator');

/**
 * Load a batch the caller is allowed to know about, together with its branch.
 * Outside the caller's institute OR branch scope ⇒ 404 — never a 403, so ids cannot be probed. A malformed id is a 400.
 */
const loadScopedBatch = async (access, id) => {
  parse(objectIdSchema, id);
  const batch = await Batch.findOne({ $and: [{ _id: id }, batchScopeFilter(access)] })
    .byTenant(access.instituteId)
    .lean();
  if (!batch) throw AppError.notFound('Batch not found.');
  const branch = await loadScopedBranch(access, String(batch.branchId));
  return { batch, branch };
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
      throw AppError.notFound('Batch not found.');
    case REASONS.BRANCH_SUSPENDED:
      throw AppError.forbidden("This batch's branch is suspended. Only institute administrators can change its batches.", { code: 'BRANCH_SUSPENDED' });
    case REASONS.BRANCH_ARCHIVED:
      throw AppError.forbidden("This batch's branch is archived, so its batches are read-only.", { code: 'BRANCH_ARCHIVED' });
    default:
      throw AppError.forbidden();
  }
};

/** Archived batches are read-only: no edits, no new students, no new tutors. */
const assertNotArchived = (batch) => {
  if (batch.archivedAt) throw AppError.conflict('This batch is archived and read-only.', { code: 'BATCH_ARCHIVED' });
};

/**
 * Translate MongoDB duplicate-key errors into safe 409s (no index names, ids or values leak).
 * Returns the original error for anything else.
 */
const mapWriteError = (err) => {
  if (err && err.code === 11000) {
    const pattern = err.keyPattern || {};
    if (pattern.batchCode !== undefined) {
      return AppError.conflict('That batch code is already in use in this branch.', { code: 'BATCH_CODE_TAKEN', errors: { batchCode: 'This batch code is already in use.' } });
    }
  }
  return err;
};

module.exports = { loadScopedBatch, assertAllowed, assertNotArchived, mapWriteError };
