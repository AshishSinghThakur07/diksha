// server/src/routes/plan.routes.js
// Plan catalogue and platform plan management — mounted at /api/plans.
//
//   reading  (plan.read):    institute admins see only plans on offer; platform admins see everything
//   writing  (plan.manage):  SUPER_ADMIN only. There is no DELETE: plans are archived, never removed.

const express = require('express');
const { protect } = require('../middleware/auth.middleware');
const { resolveAccess, requirePermission } = require('../middleware/access.middleware');
const { PERMISSIONS } = require('../authorization/permissions');
const controller = require('../controllers/plan.controller');

const router = express.Router();

router.use(protect, resolveAccess);

// Static path first so it is never captured by /:planId
router.get('/catalog', requirePermission(PERMISSIONS.PLAN_READ), controller.catalog);

router.get('/',  requirePermission(PERMISSIONS.PLAN_READ),   controller.list);
router.post('/', requirePermission(PERMISSIONS.PLAN_MANAGE), controller.create);

router.get('/:planId',   requirePermission(PERMISSIONS.PLAN_READ),   controller.get);
router.patch('/:planId', requirePermission(PERMISSIONS.PLAN_MANAGE), controller.update);

router.put('/:planId/entitlements', requirePermission(PERMISSIONS.PLAN_MANAGE), controller.setEntitlements);

router.post('/:planId/activate',   requirePermission(PERMISSIONS.PLAN_MANAGE), controller.activate);
router.post('/:planId/deactivate', requirePermission(PERMISSIONS.PLAN_MANAGE), controller.deactivate);
router.post('/:planId/archive',    requirePermission(PERMISSIONS.PLAN_MANAGE), controller.archive);

module.exports = router;
