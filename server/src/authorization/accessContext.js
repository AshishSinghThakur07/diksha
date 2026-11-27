// server/src/authorization/accessContext.js
// AccessContext — who is calling, in which institute, with which branch scope.
//
// Built ON THE SERVER from the authenticated user, the institute and active Membership rows.
// Nothing in a request body, query string or header (except the SUPER_ADMIN institute target,
// see middleware/access.middleware.js) feeds into it.
//
//   { userId, instituteId, role, isPlatformAdmin, isInstituteWide, branchGrants: Map<branchId, role> }
//
// `decide()` is the single authorization decision point. It is deny-by-default and pure
// (no database access) so it is trivially unit-testable.

const Membership = require('../models/Membership');
const { BRANCH_STATUS } = require('../models/Branch');
const { ROLES, toCanonicalRole } = require('./roles');
const { PERMISSIONS, roleHasPermission, BRANCH_PERMISSIONS } = require('./permissions');

// Permissions that modify a branch's own data (or data that belongs to a branch, such as its students). Subject to the branch status gate:
// a suspended branch is writable only by institute-wide roles, an archived branch by nobody.
const WRITE_PERMISSIONS = new Set([
  PERMISSIONS.BRANCH_UPDATE,
  PERMISSIONS.BRANCH_MANAGE_SETTINGS,
  PERMISSIONS.BRANCH_MANAGE_MEMBERS,
  PERMISSIONS.STUDENT_CREATE,
  PERMISSIONS.STUDENT_UPDATE,
  PERMISSIONS.STUDENT_MANAGE_STATUS,
  PERMISSIONS.STUDENT_ARCHIVE,
  PERMISSIONS.SESSION_CREATE,
  PERMISSIONS.SESSION_UPDATE,
  PERMISSIONS.SESSION_MANAGE_STATUS,
  PERMISSIONS.SESSION_SET_CURRENT,
  PERMISSIONS.SESSION_ARCHIVE,
  PERMISSIONS.PARENT_MANAGE_RELATIONSHIPS,
  PERMISSIONS.TUTOR_MANAGE_BRANCHES,
  PERMISSIONS.BATCH_CREATE,
  PERMISSIONS.BATCH_UPDATE,
  PERMISSIONS.BATCH_ARCHIVE,
  PERMISSIONS.BATCH_MANAGE_STUDENTS,
  PERMISSIONS.BATCH_MANAGE_TUTORS,
  PERMISSIONS.ATTENDANCE_CREATE,
  PERMISSIONS.ATTENDANCE_UPDATE,
  PERMISSIONS.ATTENDANCE_DELETE,
  PERMISSIONS.ANNOUNCEMENT_CREATE,
  PERMISSIONS.ANNOUNCEMENT_UPDATE,
  PERMISSIONS.ANNOUNCEMENT_PUBLISH,
  PERMISSIONS.ANNOUNCEMENT_ARCHIVE,
  PERMISSIONS.ANNOUNCEMENT_DELETE,
  PERMISSIONS.COMMUNITY_MANAGE,
  PERMISSIONS.COMMUNITY_POST,
  PERMISSIONS.COMMUNITY_COMMENT,
  PERMISSIONS.COMMUNITY_REACT,
  PERMISSIONS.COMMUNITY_PIN,
  PERMISSIONS.COMMUNITY_MODERATE,
  PERMISSIONS.COMMUNITY_REPORT,
  PERMISSIONS.FILE_UPLOAD,
  PERMISSIONS.FILE_MANAGE,
  PERMISSIONS.FILE_DELETE,
  PERMISSIONS.STUDY_MATERIAL_CREATE,
  PERMISSIONS.STUDY_MATERIAL_UPDATE,
  PERMISSIONS.STUDY_MATERIAL_PUBLISH,
  PERMISSIONS.STUDY_MATERIAL_ARCHIVE,
  PERMISSIONS.STUDY_MATERIAL_DELETE,
  PERMISSIONS.STUDY_MATERIAL_MANAGE_CATEGORIES,
  PERMISSIONS.ASSIGNMENT_CREATE,
  PERMISSIONS.ASSIGNMENT_UPDATE,
  PERMISSIONS.ASSIGNMENT_PUBLISH,
  PERMISSIONS.ASSIGNMENT_CLOSE,
  PERMISSIONS.ASSIGNMENT_ARCHIVE,
  PERMISSIONS.ASSIGNMENT_DELETE,
  PERMISSIONS.ASSIGNMENT_SUBMIT,
  PERMISSIONS.ASSIGNMENT_EVALUATE,
  PERMISSIONS.NOTIFICATION_MANAGE,
  PERMISSIONS.NOTIFICATION_SEND,
  PERMISSIONS.QUESTION_CREATE,
  PERMISSIONS.QUESTION_UPDATE,
  PERMISSIONS.QUESTION_ARCHIVE,
  PERMISSIONS.QUESTION_IMPORT,
  PERMISSIONS.QUESTION_BANK_CREATE,
  PERMISSIONS.QUESTION_BANK_UPDATE,
  PERMISSIONS.QUESTION_BANK_ARCHIVE,
  PERMISSIONS.QUESTION_BANK_MANAGE_ITEMS,
]);

const OBJECT_ID_SHAPE = /^[a-f\d]{24}$/i;

const REASONS = Object.freeze({
  NO_PERMISSION:    'NO_PERMISSION',
  OUT_OF_SCOPE:     'OUT_OF_SCOPE',
  BRANCH_SUSPENDED: 'BRANCH_SUSPENDED',
  BRANCH_ARCHIVED:  'BRANCH_ARCHIVED',
});

/**
 * Pure constructor — no I/O.
 * @param {{ user: object, instituteId: string|object, memberships?: object[], isPlatformAdmin?: boolean }} input
 */
const buildAccessContext = ({ user, instituteId, memberships = [] }) => {
  const role = toCanonicalRole(user && user.role);
  const isPlatformAdmin = role === ROLES.SUPER_ADMIN;
  const isInstituteWide = isPlatformAdmin || role === ROLES.INSTITUTE_ADMIN;

  // Branch grants only come from ACTIVE memberships of THIS institute whose role matches the
  // user's own role. A stale or tampered membership with a different role grants nothing.
  const branchGrants = new Map();
  if (!isInstituteWide && role) {
    for (const m of memberships) {
      if (m.status !== 'active') continue;
      if (String(m.instituteId) !== String(instituteId)) continue;
      if (toCanonicalRole(m.role) !== role) continue;
      for (const branchId of m.branchIds || []) {
        if (OBJECT_ID_SHAPE.test(String(branchId))) branchGrants.set(String(branchId), role);
      }
    }
  }

  return Object.freeze({
    userId: String(user._id),
    instituteId: String(instituteId),
    role,
    isPlatformAdmin,
    isInstituteWide,
    branchGrants,
  });
};

/** Loads memberships and builds the context. */
const loadAccessContext = async (user, instituteId) => {
  const memberships = await Membership.find({ userId: user._id, status: 'active' })
    .byTenant(instituteId)
    .lean();
  return buildAccessContext({ user, instituteId, memberships });
};

/**
 * The authorization decision.
 * @param {object} access  AccessContext
 * @param {string} permission  one of PERMISSIONS
 * @param {{ _id: any, instituteId: any, status: string }|null} [branch]  the resource, when the action targets one
 * @returns {{ allowed: boolean, reason?: string }}
 */
const decide = (access, permission, branch = null) => {
  if (!access || !access.role || !roleHasPermission(access.role, permission)) {
    return { allowed: false, reason: REASONS.NO_PERMISSION };
  }

  if (branch) {
    // Tenant boundary — applies to everyone, platform admins included (they target one institute at a time)
    if (String(branch.instituteId) !== String(access.instituteId)) {
      return { allowed: false, reason: REASONS.OUT_OF_SCOPE };
    }
    // Branch boundary — everyone except institute-wide roles needs an explicit grant
    if (!access.isInstituteWide && !access.branchGrants.has(String(branch._id))) {
      return { allowed: false, reason: REASONS.OUT_OF_SCOPE };
    }

    // Status gate for data-modifying actions
    if (WRITE_PERMISSIONS.has(permission)) {
      if (branch.status === BRANCH_STATUS.ARCHIVED) return { allowed: false, reason: REASONS.BRANCH_ARCHIVED };
      if (branch.status === BRANCH_STATUS.SUSPENDED && !access.isInstituteWide) {
        return { allowed: false, reason: REASONS.BRANCH_SUSPENDED };
      }
      if (branch.status !== BRANCH_STATUS.ACTIVE && branch.status !== BRANCH_STATUS.SUSPENDED) {
        return { allowed: false, reason: REASONS.NO_PERMISSION }; // unknown status → deny
      }
    }
  }

  return { allowed: true };
};

const can = (access, permission, branch = null) => decide(access, permission, branch).allowed;

/**
 * Every permission the caller currently holds ON THIS BRANCH (drives UI affordances).
 * branch.create is not about a specific branch, so it is never listed here (see permissionsForRole).
 */
const permissionsOn = (access, branch) =>
  BRANCH_PERMISSIONS.filter((p) => p !== PERMISSIONS.BRANCH_CREATE && can(access, p, branch));

/**
 * Mongo filter fragment restricting a branch query to what the caller may see.
 * The tenant itself is applied separately by `.byTenant(access.instituteId)`.
 */
const branchScopeFilter = (access) => {
  if (access.isInstituteWide) return {};
  return { _id: { $in: [...access.branchGrants.keys()] } };
};

/**
 * Mongo filter fragment restricting a BATCH query to the branches the caller may see (the tenant is applied
 * separately by `.byTenant`). Same shape as the student scope filter — a batch belongs to exactly one branch.
 */
const batchScopeFilter = (access) => {
  if (access.isInstituteWide) return {};
  return { branchId: { $in: [...access.branchGrants.keys()] } };
};

module.exports = {
  REASONS,
  buildAccessContext,
  loadAccessContext,
  decide,
  can,
  permissionsOn,
  branchScopeFilter,
  batchScopeFilter,
};
