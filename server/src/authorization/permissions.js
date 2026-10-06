// server/src/authorization/permissions.js
// Permission catalogue and role → permission matrix.
//
// Naming: resource.action. Only permissions that are actually enforced exist.
// `branch.delete` is deliberately absent: branches are archived, never hard-deleted.
//
// This is a flat role → permission map, intentionally small. A future full RBAC module can replace
// the internals of ROLE_PERMISSIONS without changing any call site (`can()`, `requirePermission()`).

const { ROLES } = require('./roles');

const PERMISSIONS = Object.freeze({
  BRANCH_CREATE:          'branch.create',
  BRANCH_READ:            'branch.read',
  BRANCH_UPDATE:          'branch.update',
  BRANCH_MANAGE_SETTINGS: 'branch.manage_settings',
  BRANCH_ACTIVATE:        'branch.activate',
  BRANCH_SUSPEND:         'branch.suspend',
  BRANCH_ARCHIVE:         'branch.archive',
  BRANCH_READ_MEMBERS:    'branch.read_members',
  BRANCH_MANAGE_MEMBERS:  'branch.manage_members',
});

const ALL_PERMISSIONS = Object.freeze(Object.values(PERMISSIONS));

const READ_ONLY = Object.freeze([PERMISSIONS.BRANCH_READ]);

const ROLE_PERMISSIONS = Object.freeze({
  [ROLES.SUPER_ADMIN]:     new Set(ALL_PERMISSIONS),
  [ROLES.INSTITUTE_ADMIN]: new Set(ALL_PERMISSIONS),
  [ROLES.BRANCH_ADMIN]:    new Set([
    PERMISSIONS.BRANCH_READ,
    PERMISSIONS.BRANCH_UPDATE,
    PERMISSIONS.BRANCH_MANAGE_SETTINGS,
    PERMISSIONS.BRANCH_READ_MEMBERS,
  ]),
  // Future branch-scoped roles: only the ability to see their own branch (least privilege).
  [ROLES.TUTOR]:   new Set(READ_ONLY),
  [ROLES.STUDENT]: new Set(READ_ONLY),
  [ROLES.PARENT]:  new Set(READ_ONLY),
});

/** Does this role hold the permission at all (ignoring which branch)? Unknown role → false. */
const roleHasPermission = (role, permission) => {
  if (typeof role !== 'string' || !Object.hasOwn(ROLE_PERMISSIONS, role)) return false;
  return ROLE_PERMISSIONS[role].has(permission);
};

/** Permissions a role holds, as a stable array (for the client to gate UI — never a boundary). */
const permissionsForRole = (role) => {
  if (typeof role !== 'string' || !Object.hasOwn(ROLE_PERMISSIONS, role)) return [];
  return ALL_PERMISSIONS.filter((p) => ROLE_PERMISSIONS[role].has(p));
};

module.exports = { PERMISSIONS, ALL_PERMISSIONS, ROLE_PERMISSIONS, roleHasPermission, permissionsForRole };
