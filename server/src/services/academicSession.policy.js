// server/src/services/academicSession.policy.js
// Shared guards for every academic session operation: load a session within the caller's tenant (and, for
// a branch-scoped session, branch) scope, turn an authorization decision into the right HTTP error, map
// database write errors. Mirrors server/src/services/student.policy.js and branch.policy.js.

const AcademicSession = require('../models/AcademicSession');
const AppError = require('../utils/AppError');
const { decide, REASONS } = require('../authorization/accessContext');
const { loadScopedBranch } = require('./branch.policy');
const { parse, objectIdSchema } = require('../validators/academicSession.validator');

/**
 * Mongo filter fragment restricting a SESSION query to what the caller may see. An institute-wide session
 * (branchId: null) is visible to everyone who can see the institute at all; a branch-scoped session is
 * visible only to institute-wide roles or to a caller with a grant on that specific branch.
 */
const sessionScopeFilter = (access) => {
  if (access.isInstituteWide) return {};
  return { $or: [{ branchId: null }, { branchId: { $in: [...access.branchGrants.keys()] } }] };
};

/**
 * Load a session the caller is allowed to know about, together with its branch (null for an
 * institute-wide session). Outside the caller's institute OR branch scope ⇒ 404 — never a 403, so ids
 * cannot be probed. A malformed id is a 400.
 */
const loadScopedSession = async (access, id) => {
  parse(objectIdSchema, id);
  const session = await AcademicSession.findOne({ $and: [{ _id: id }, sessionScopeFilter(access)] })
    .byTenant(access.instituteId)
    .lean();
  if (!session) throw AppError.notFound('Academic session not found.');
  const branch = session.branchId ? await loadScopedBranch(access, String(session.branchId)) : null;
  return { session, branch };
};

/**
 * Throw the right error if `permission` is not allowed (optionally ON a branch — only for a branch-scoped
 * session; an institute-wide session passes `branch = null` and only the role-level check applies).
 * An out-of-scope target is "not found", exactly like a missing one.
 */
const assertAllowed = (access, permission, branch = null) => {
  const decision = decide(access, permission, branch);
  if (decision.allowed) return;

  switch (decision.reason) {
    case REASONS.OUT_OF_SCOPE:
      throw AppError.notFound('Academic session not found.');
    case REASONS.BRANCH_SUSPENDED:
      throw AppError.forbidden("This session's branch is suspended. Only institute administrators can change it.", { code: 'BRANCH_SUSPENDED' });
    case REASONS.BRANCH_ARCHIVED:
      throw AppError.forbidden("This session's branch is archived, so it is read-only.", { code: 'BRANCH_ARCHIVED' });
    default:
      throw AppError.forbidden();
  }
};

/** Archived records are read-only. */
const assertNotArchived = (session) => {
  if (session.archivedAt) throw AppError.conflict('This academic session is archived and read-only.', { code: 'SESSION_ARCHIVED' });
};

/**
 * Translate MongoDB duplicate-key errors into safe 409s (no index names, ids or values leak).
 * Returns the original error for anything else.
 */
const mapWriteError = (err) => {
  if (err && err.code === 11000) {
    const pattern = err.keyPattern || {};
    if (pattern.sessionCode !== undefined) {
      return AppError.conflict('A session with this code already exists in your institute.', {
        code: 'DUPLICATE_SESSION_CODE',
        errors: { sessionCode: 'This session code is already in use.' },
      });
    }
    if (pattern.isCurrent !== undefined) {
      return AppError.conflict('Another current-session switch is in progress. Please try again.', { code: 'CURRENT_SESSION_CONFLICT' });
    }
  }
  return err;
};

const isSessionCodeConflict = (err) => !!err && err.code === 11000 && !!err.keyPattern && err.keyPattern.sessionCode !== undefined;
const isCurrentConflict = (err) => !!err && err.code === 11000 && !!err.keyPattern && err.keyPattern.isCurrent !== undefined;

module.exports = {
  sessionScopeFilter,
  loadScopedSession,
  assertAllowed,
  assertNotArchived,
  mapWriteError,
  isSessionCodeConflict,
  isCurrentConflict,
};
