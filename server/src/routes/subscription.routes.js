// server/src/routes/subscription.routes.js
// The caller's institute subscription — mounted at /api/subscription (singular: one institute at a time).
//   • institute admins act on THEIR institute (taken from the session);
//   • a SUPER_ADMIN acts on the institute named in X-Institute-Id (ignored for every other role).
//
// Nothing here accepts a status, price, currency, entitlement, limit or institute id in the body.

const express = require('express');
const { protect } = require('../middleware/auth.middleware');
const { resolveAccess, requirePermission } = require('../middleware/access.middleware');
const { PERMISSIONS } = require('../authorization/permissions');
const controller = require('../controllers/subscription.controller');

const router = express.Router();
router.use(protect, resolveAccess);

router.get('/',       requirePermission(PERMISSIONS.SUBSCRIPTION_READ), controller.get);
router.get('/events', requirePermission(PERMISSIONS.SUBSCRIPTION_READ), controller.events);
// What the plan allows + usage: visible to EVERY role of the institute, and free of billing data
router.get('/entitlements', requirePermission(PERMISSIONS.ENTITLEMENT_READ), controller.entitlements);

// Institute self-service
router.post('/trial',               requirePermission(PERMISSIONS.SUBSCRIPTION_START_TRIAL), controller.trial);
router.post('/cancel',              requirePermission(PERMISSIONS.SUBSCRIPTION_CANCEL),      controller.cancel);
router.post('/revoke-cancellation', requirePermission(PERMISSIONS.SUBSCRIPTION_CANCEL),      controller.revokeCancellation);
router.post('/plan-change-request', requirePermission(PERMISSIONS.SUBSCRIPTION_REQUEST_CHANGE), controller.requestPlanChange);

// Platform only (until the payment module exists these are the only ways to move a subscription onto/within a paid plan)
router.post('/assign',   requirePermission(PERMISSIONS.SUBSCRIPTION_MANAGE), controller.assign);
router.post('/activate', requirePermission(PERMISSIONS.SUBSCRIPTION_MANAGE), controller.activate);
router.post('/pause',    requirePermission(PERMISSIONS.SUBSCRIPTION_MANAGE), controller.pause);
router.post('/past-due', requirePermission(PERMISSIONS.SUBSCRIPTION_MANAGE), controller.pastDue);
router.post('/renew',    requirePermission(PERMISSIONS.SUBSCRIPTION_MANAGE), controller.renew);
router.post('/expire',   requirePermission(PERMISSIONS.SUBSCRIPTION_MANAGE), controller.expire);
router.post('/change-plan', requirePermission(PERMISSIONS.SUBSCRIPTION_MANAGE), controller.changePlan);

module.exports = router;
