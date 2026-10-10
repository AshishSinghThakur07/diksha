// server/src/middleware/instituteAccess.middleware.js
// Minimal access rules for /api/institutes, so that being logged in is not enough to read or change
// somebody else's institute. Roles are compared in the canonical vocabulary of authorization/roles.js
// (stored `owner` → INSTITUTE_ADMIN, `super_admin` → SUPER_ADMIN), so this agrees with the rest of the RBAC layer.
//
// Rules
//   • Platform administrator (SUPER_ADMIN): any institute, and the only role that may create or list
//     institutes, or change an institute's status / plan / limits.
//   • Everyone else: only the institute they belong to (req.user.instituteId). Anything else is a 404,
//     never a 403 — a 403 would confirm that the institute exists (ID enumeration).
//   • Changing or archiving the institute additionally requires the institute's owner (INSTITUTE_ADMIN).
//
// Must run AFTER auth.middleware.protect (req.user must exist).

const { ROLES, toCanonicalRole } = require('../authorization/roles');

const OBJECT_ID = /^[a-f\d]{24}$/i;

const isPlatformAdmin = (user) => toCanonicalRole(user?.role) === ROLES.SUPER_ADMIN;
const isInstituteOwner = (user) => toCanonicalRole(user?.role) === ROLES.INSTITUTE_ADMIN;

/** Create / list institutes: platform administrators only. */
const requirePlatformAdmin = (req, res, next) => {
  if (isPlatformAdmin(req.user)) return next();
  return res.status(403).json({
    success: false,
    message: 'Platform administrator access is required.',
  });
};

/** `:id` must be the caller's own institute (or the caller is a platform administrator). */
const requireOwnInstitute = (req, res, next) => {
  const { id } = req.params;
  if (!OBJECT_ID.test(id)) {
    return res.status(400).json({ success: false, message: `Invalid id: "${id}" is not a valid ID.` });
  }
  if (isPlatformAdmin(req.user)) return next();
  if (req.user?.instituteId && req.user.instituteId.toString() === id) return next();
  return res.status(404).json({ success: false, message: 'Institute not found.' });
};

/** Owner of the institute (already verified by requireOwnInstitute) or a platform administrator. */
const requireInstituteOwner = (req, res, next) => {
  if (isPlatformAdmin(req.user) || isInstituteOwner(req.user)) return next();
  return res.status(403).json({
    success: false,
    message: 'Only the institute owner can perform this action.',
  });
};

module.exports = {
  isPlatformAdmin,
  requirePlatformAdmin,
  requireOwnInstitute,
  requireInstituteOwner,
};
