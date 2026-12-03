// server/src/middleware/auth.middleware.js
// JWT verification middleware — reads from HTTP-only cookie or Bearer header

const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');
const User = require('../models/User');
const Institute = require('../models/Institute');
const AppError = require('../utils/AppError');
const { ROLES, toCanonicalRole } = require('../authorization/roles');

const checkInstituteAccess = async (req, user) => {
  const platform = toCanonicalRole(user.role) === ROLES.SUPER_ADMIN;
  if (req.customDomain && (platform || !req.customDomain.ready ||
      req.customDomain.instituteId !== String(user.instituteId))) {
    throw AppError.forbidden('This account cannot sign in to this workspace.');
  }
  if (platform) return;
  const institute = await Institute.findById(user.instituteId);
  if (!institute) throw AppError.notFound('Institute not found.');
  if (!institute.isActive()) {
    throw AppError.forbidden('Your institute account is inactive or suspended. Please contact support.');
  }
  req.authInstitute = institute;
};

/**
 * Protect routes — requires valid JWT
 */
const requireSession = (allowLogout) => async (req, res, next) => {
  try {
    let token;

    // 1. Try HTTP-only cookie first (preferred for browser clients)
    if (req.cookies && req.cookies.token) {
      token = req.cookies.token;
    }
    // 2. Fallback: Authorization header Bearer token (for API clients)
    else if (req.headers.authorization && req.headers.authorization.startsWith('Bearer ')) {
      token = req.headers.authorization.split(' ')[1];
    }

    if (!token) {
      return res.status(401).json({
        success: false,
        message: 'Authentication required. Please log in.',
      });
    }

    // Verify token
    const decoded = jwt.verify(token, process.env.JWT_SECRET, { algorithms: ['HS256'] });

    // The subject must be a 24-hex ObjectId string. Anything else — above all an object such as { "$ne": null },
    // which Mongoose would read as a query operator and match the first user — is refused before the lookup.
    // (isValidObjectId alone also accepts numbers, so the typeof check is required.)
    if (typeof decoded.id !== 'string' || !mongoose.isValidObjectId(decoded.id)) {
      return res.status(401).json({ success: false, message: 'Invalid token.' });
    }

    // Attach user to request (without password)
    const user = await User.findById(decoded.id).select('-password');
    if (!user || !user.isActive) {
      return res.status(401).json({
        success: false,
        message: 'User not found or account is inactive.',
      });
    }

    if (!allowLogout) {
      await checkInstituteAccess(req, user);
      const cutoff = req.authInstitute?.sessionsRevokedAt;
      const issuedAt = decoded.issuedAtMs ?? decoded.iat * 1000;
      if (cutoff && (!Number.isFinite(issuedAt) || issuedAt <= cutoff.getTime())) {
        throw new AppError(401, 'This session was revoked. Please sign in again.', { code: 'SESSION_REVOKED' });
      }
      if (user.passwordChangedAt && (!Number.isFinite(issuedAt) || issuedAt < user.passwordChangedAt.getTime())) {
        throw new AppError(401, 'Your password changed. Please sign in again.', { code: 'SESSION_REVOKED' });
      }
    }
    req.user = user;
    next();
  } catch (error) {
    if (error.name === 'JsonWebTokenError' || error.name === 'NotBeforeError') {
      return res.status(401).json({ success: false, message: 'Invalid token.' });
    }
    if (error.name === 'TokenExpiredError') {
      return res.status(401).json({ success: false, message: 'Token has expired. Please log in again.' });
    }
    next(error);
  }
};
const protect = requireSession(false);
const protectLogout = requireSession(true);

/**
 * Authorize specific (canonical) roles — fails closed.
 * Usage: authorize(ROLES.INSTITUTE_ADMIN, ROLES.SUPER_ADMIN)
 *
 * Coarse role gate only. Resource-level decisions (which branch? which action?) belong to
 * authorization/permissions.js via middleware/access.middleware.js.
 * NOTE: this used to be a pass-through no-op; a route guarded by it was open to every user.
 */
const authorize = (...roles) => {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({ success: false, message: 'Not authenticated.' });
    }
    const role = toCanonicalRole(req.user.role);
    if (!role || !roles.includes(role)) {
      return res.status(403).json({
        success: false,
        message: 'You do not have permission to perform this action.',
      });
    }
    next();
  };
};

module.exports = { protect, protectLogout, authorize, checkInstituteAccess };
