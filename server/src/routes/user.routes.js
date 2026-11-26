// server/src/routes/user.routes.js
// Institute User Management REST API — mounted at /api/users

const express = require('express');
const { protect } = require('../middleware/auth.middleware');
const { resolveAccess, requirePermission } = require('../middleware/access.middleware');
const { PERMISSIONS } = require('../authorization/permissions');
const noStore = require('../middleware/noStore');
const controller = require('../controllers/user.controller');

const router = express.Router();

router.use(noStore, protect, resolveAccess);

router.get('/',     requirePermission(PERMISSIONS.USER_READ),          controller.list);
router.post('/',    requirePermission(PERMISSIONS.USER_CREATE),        controller.create);
router.get('/:userId',         requirePermission(PERMISSIONS.USER_READ),          controller.get);
router.patch('/:userId',       requirePermission(PERMISSIONS.USER_UPDATE),        controller.update);
router.post('/:userId/status', requirePermission(PERMISSIONS.USER_MANAGE_STATUS), controller.changeStatus);

module.exports = router;
