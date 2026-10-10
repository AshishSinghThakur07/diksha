// server/src/middleware/subscription.middleware.js
// Route-level feature gating. Chain AFTER resolveAccess and requirePermission:
//
//   router.post('/classes', requirePermission(PERMISSIONS.CLASS_CREATE), requireEntitlement('online_classes.enabled'), create);
//   router.post('/students', requirePermission(PERMISSIONS.STUDENT_CREATE), requireCapacity('students.max'), create);
//
// requireCapacity checks that ONE more fits; a service that creates several at once should call assertCapacity(access, key, n)
// itself. Neither trusts anything from the request: the institute is `req.access.instituteId`.

const AppError = require('../utils/AppError');
const { assertEntitlement, assertCapacity } = require('../subscription/gating');

const requireEntitlement = (key) => async (req, res, next) => {
  try {
    if (!req.access) throw new AppError(401, 'Authentication required. Please log in.');
    await assertEntitlement(req.access, key);
    next();
  } catch (error) {
    next(error);
  }
};

const requireCapacity = (key, requested = 1) => async (req, res, next) => {
  try {
    if (!req.access) throw new AppError(401, 'Authentication required. Please log in.');
    await assertCapacity(req.access, key, requested);
    next();
  } catch (error) {
    next(error);
  }
};

module.exports = { requireEntitlement, requireCapacity };
