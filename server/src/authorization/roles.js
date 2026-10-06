// server/src/authorization/roles.js
// Canonical role vocabulary for authorization.
//
// The platform historically used two vocabularies: `User.role` (owner/admin/teacher/…) and the
// uppercase RBAC roles used by `Membership` and the docs. Authorization code ONLY speaks the
// canonical (uppercase) vocabulary; legacy values are translated here, in one place.
//
// Unknown / missing roles translate to null, which holds no permissions (deny by default).

const ROLES = Object.freeze({
  SUPER_ADMIN:     'SUPER_ADMIN',
  INSTITUTE_ADMIN: 'INSTITUTE_ADMIN',
  BRANCH_ADMIN:    'BRANCH_ADMIN',
  TUTOR:           'TUTOR',
  STUDENT:         'STUDENT',
  PARENT:          'PARENT',
});

// Legacy `User.role` → canonical role.
//   owner  → INSTITUTE_ADMIN : the institute owner/manager
//   admin  → BRANCH_ADMIN    : least privilege; gains branch access only through a Membership
const LEGACY_ROLE_MAP = Object.freeze({
  super_admin: ROLES.SUPER_ADMIN,
  owner:       ROLES.INSTITUTE_ADMIN,
  admin:       ROLES.BRANCH_ADMIN,
  teacher:     ROLES.TUTOR,
  student:     ROLES.STUDENT,
  parent:      ROLES.PARENT,
});

const CANONICAL_ROLES = new Set(Object.values(ROLES));

/**
 * Translate a stored role (legacy lower-case or canonical upper-case) to a canonical role.
 * @param {unknown} role
 * @returns {string|null}
 */
const toCanonicalRole = (role) => {
  if (typeof role !== 'string') return null;
  if (Object.hasOwn(LEGACY_ROLE_MAP, role)) return LEGACY_ROLE_MAP[role];
  return CANONICAL_ROLES.has(role) ? role : null;
};

module.exports = { ROLES, LEGACY_ROLE_MAP, toCanonicalRole };
