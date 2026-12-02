// server/src/middleware/access.middleware.js
// Builds the AccessContext for role-aware routes and offers a coarse permission gate.
//
// Order:  protect  →  resolveAccess  →  requirePermission(…)?  →  controller  →  service (fine-grained)
//
// resolveAccess supersedes tenant.middleware.resolveTenant for these routes: it does the same job
// (institute from the AUTHENTICATED user, must be active) and additionally resolves branch scope.
// It also keeps `req.institute` / `req.instituteId` populated so existing helpers keep working.

const mongoose = require('mongoose');
const Institute = require('../models/Institute');
const { ROLES, toCanonicalRole } = require('../authorization/roles');
const { loadAccessContext } = require('../authorization/accessContext');
const { roleHasPermission } = require('../authorization/permissions');
const AppError = require('../utils/AppError');

const OBJECT_ID_SHAPE = /^[a-f\d]{24}$/i;

/**
 * SUPER_ADMIN only: act on another institute by naming it in the X-Institute-Id header.
 * For every other role the header is IGNORED — the institute always comes from the authenticated user.
 */
const resolveTargetInstituteId = (req, role) => {
  const own = String(req.user.instituteId);
  if (role !== ROLES.SUPER_ADMIN) return own;

  const header = req.headers['x-institute-id'];
  if (header === undefined) return own;
  if (typeof header !== 'string' || !OBJECT_ID_SHAPE.test(header)) {
    throw AppError.badRequest('X-Institute-Id must be a valid institute id.');
  }
  return header;
};

const resolveAccess = async (req, res, next) => {
  try {
    if (!req.user) throw new AppError(401, 'Authentication required. Please log in.');

    const role = toCanonicalRole(req.user.role);
    if (!role) throw AppError.forbidden('Your account has no role assigned. Please contact your administrator.');

    const instituteId = resolveTargetInstituteId(req, role);
    if (!mongoose.isValidObjectId(instituteId)) throw new AppError(401, 'No tenant context. Please log in.');

    const institute = String(req.authInstitute?._id) === String(instituteId)
      ? req.authInstitute : await Institute.findById(instituteId);
    if (!institute) {
      // Do not distinguish "unknown institute" from "not yours" for platform admins' typos vs. tenants
      throw AppError.notFound('Institute not found.');
    }
    // Tenants cannot operate while their institute is not active. Platform admins still can (support/recovery).
    if (role !== ROLES.SUPER_ADMIN && !institute.isActive()) {
      throw AppError.forbidden('Your institute account is inactive or suspended. Please contact support.');
    }

    req.access = await loadAccessContext(req.user, institute._id);
    req.institute = institute;
    req.instituteId = institute._id;
    next();
  } catch (error) {
    next(error);
  }
};

/**
 * Coarse gate: the caller's ROLE must hold the permission (resource-level checks happen in services).
 * Usage: router.post('/', requirePermission(PERMISSIONS.BRANCH_CREATE), create)
 */
const requirePermission = (permission) => (req, res, next) => {
  if (!req.access) return next(new AppError(401, 'Authentication required. Please log in.'));
  if (!roleHasPermission(req.access.role, permission)) {
    return next(AppError.forbidden());
  }
  return next();
};

const requireAnyPermission = (permissions = []) => (req, res, next) => {
  if (!req.access) return next(new AppError(401, 'Authentication required. Please log in.'));
  if (!permissions.some((permission) => roleHasPermission(req.access.role, permission))) {
    return next(AppError.forbidden());
  }
  return next();
};

module.exports = { resolveAccess, requirePermission, requireAnyPermission };
