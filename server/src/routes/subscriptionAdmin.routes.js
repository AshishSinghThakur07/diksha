// server/src/routes/subscriptionAdmin.routes.js
// Platform overview of every institute's subscription — mounted at /api/subscriptions (plural). SUPER_ADMIN only.

const express = require('express');
const { protect } = require('../middleware/auth.middleware');
const { resolveAccess, requirePermission } = require('../middleware/access.middleware');
const { PERMISSIONS } = require('../authorization/permissions');
const controller = require('../controllers/subscription.controller');

const router = express.Router();
router.use(protect, resolveAccess);

router.get('/', requirePermission(PERMISSIONS.SUBSCRIPTION_MANAGE), controller.listAll);

module.exports = router;
