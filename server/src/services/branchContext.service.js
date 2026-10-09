// server/src/services/branchContext.service.js
// Branch context for the app shell: what the caller can see, what they may do, and which branch is "current".
//
// "Current branch" is a hint (cookie) validated against the caller's real grants on EVERY read:
//   - it must be inside the caller's institute and branch scope,
//   - institute-wide roles may select any status; everyone else only an operational (active) branch.
// Anything else is silently ignored and the default is used. Future modules read it through
// resolveActiveBranch() - they must never read the cookie themselves.

const Branch = require('../models/Branch');
const { isOperational } = require('../models/Branch');
const AppError = require('../utils/AppError');
const { PERMISSIONS, permissionsForRole } = require('../authorization/permissions');
const { branchScopeFilter } = require('../authorization/accessContext');
const { toBranchDTO } = require('./branch.dto');
const { loadScopedBranch, assertAllowed } = require('./branch.policy');
const { parse, activeBranchSchema } = require('../validators/branch.validator');

const MAX_BRANCHES_IN_CONTEXT = 200;

const canSelect = (access, branch) => access.isInstituteWide || isOperational(branch);

const loadAccessibleBranches = (access) =>
  Branch.find(branchScopeFilter(access))
    .byTenant(access.instituteId)
    .sort({ isHeadOffice: -1, name: 1, _id: 1 })
    .limit(MAX_BRANCHES_IN_CONTEXT)
    .lean();

/**
 * Decide the current branch id from an UNTRUSTED hint.
 * Institute-wide roles default to "all branches" (null); branch-scoped roles default to their first
 * operational branch (head office first).
 */
const pickActiveBranchId = (access, branches, hint) => {
  if (hint) {
    const hinted = branches.find((b) => String(b._id) === hint);
    if (hinted && canSelect(access, hinted)) return String(hinted._id);
  }
  if (access.isInstituteWide) return null;
  const first = branches.find((b) => isOperational(b));
  return first ? String(first._id) : null;
};

/** For other modules: the validated current branch of this request, or null. */
const resolveActiveBranch = async (access, hint) => {
  const branches = await loadAccessibleBranches(access);
  const id = pickActiveBranchId(access, branches, hint);
  return id ? branches.find((b) => String(b._id) === id) : null;
};

const getBranchContext = async (access, { institute, hint }) => {
  assertAllowed(access, PERMISSIONS.BRANCH_READ);
  const branches = await loadAccessibleBranches(access);
  return {
    role: access.role,
    permissions: permissionsForRole(access.role), // role-level; per-branch permissions are on each branch
    institute: institute ? { id: String(institute._id), name: institute.name, slug: institute.slug } : null,
    branches: branches.map((b) => toBranchDTO(b, access)),
    activeBranchId: pickActiveBranchId(access, branches, hint),
  };
};

/**
 * Select the current branch. branchId null clears the selection ("all branches" / default).
 * @returns {Promise<string|null>} the id to remember (null = clear)
 */
const selectActiveBranch = async (access, body) => {
  assertAllowed(access, PERMISSIONS.BRANCH_READ);
  const { branchId } = parse(activeBranchSchema, body);
  if (branchId === null) return null;

  const branch = await loadScopedBranch(access, branchId); // outside scope => 404
  if (!canSelect(access, branch)) {
    throw AppError.forbidden('This branch is not operational, so it cannot be selected.', {
      code: 'BRANCH_NOT_OPERATIONAL',
    });
  }
  return String(branch._id);
};

module.exports = { getBranchContext, selectActiveBranch, resolveActiveBranch };
