// server/src/middleware/tenant.middleware.js
// Multi-tenant isolation middleware
// Attaches instituteId to req and enforces tenant context on all protected routes

const Institute = require('../models/Institute');

/**
 * resolveTenant
 * Resolves the institute from req.user.instituteId and attaches it to req.institute.
 * Must be used AFTER auth.middleware.protect (req.user must exist).
 *
 * Usage: router.use(protect, resolveTenant)
 */
const resolveTenant = async (req, res, next) => {
  try {
    if (!req.user || !req.user.instituteId) {
      return res.status(401).json({
        success: false,
        message: 'No tenant context. Please log in.',
      });
    }

    const institute = await Institute.findById(req.user.instituteId);

    if (!institute) {
      return res.status(404).json({
        success: false,
        message: 'Institute not found.',
      });
    }

    if (!institute.isActive()) {
      return res.status(403).json({
        success: false,
        message: 'Your institute account is inactive or suspended. Please contact support.',
      });
    }

    // Attach tenant context to request
    req.institute   = institute;
    req.instituteId = institute._id;

    next();
  } catch (error) {
    next(error);
  }
};

/**
 * requireTenantOwnership
 * Verifies that a document's instituteId matches the requesting user's instituteId.
 * Prevents cross-tenant data access via ObjectId manipulation.
 *
 * Usage:
 *   const isOwned = requireTenantOwnership(doc, req);
 *   if (!isOwned) return res.status(403).json({ ... });
 *
 * @param {Object} doc - Mongoose document with instituteId field
 * @param {Object} req - Express request with req.instituteId
 * @returns {boolean}
 */
const requireTenantOwnership = (doc, req) => {
  if (!doc || !doc.instituteId || !req.instituteId) return false;
  return doc.instituteId.toString() === req.instituteId.toString();
};

/**
 * assertTenantOwnership
 * Express middleware factory — throws 403 if document doesn't belong to the tenant.
 * Use inline in controllers:
 *   assertTenantOwnership(student, req, res, next)
 */
const assertTenantOwnership = (doc, req, res, next) => {
  if (!requireTenantOwnership(doc, req)) {
    return res.status(403).json({
      success: false,
      message: 'Access denied. You do not have permission to access this resource.',
    });
  }
  next();
};

/**
 * buildTenantQuery
 * Returns a base MongoDB query object scoped to the current tenant.
 * Always use this as the starting point for any DB query on tenant-owned data.
 *
 * Usage:
 *   const query = buildTenantQuery(req, { status: 'active' });
 *   const students = await User.find(query);
 *
 * @param {Object} req - Express request with req.instituteId
 * @param {Object} extra - Additional query conditions
 * @returns {Object} MongoDB query object
 */
const buildTenantQuery = (req, extra = {}) => {
  if (!req.instituteId) {
    throw new Error('buildTenantQuery called without tenant context (req.instituteId missing)');
  }
  return { instituteId: req.instituteId, ...extra };
};

module.exports = {
  resolveTenant,
  requireTenantOwnership,
  assertTenantOwnership,
  buildTenantQuery,
};
