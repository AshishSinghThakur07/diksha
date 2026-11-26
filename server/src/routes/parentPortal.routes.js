// server/src/routes/parentPortal.routes.js
// Parent Portal REST API — mounted BEFORE /api/parents at /api/parents/me

const express = require('express');
const { protect } = require('../middleware/auth.middleware');
const { resolveAccess, requirePermission } = require('../middleware/access.middleware');
const { PERMISSIONS } = require('../authorization/permissions');
const noStore = require('../middleware/noStore');
const controller = require('../controllers/parentPortal.controller');

const router = express.Router();

router.use(noStore, protect, resolveAccess);

router.get('/', requirePermission(PERMISSIONS.PARENT_PORTAL_READ), controller.getMe);
router.patch('/', requirePermission(PERMISSIONS.PARENT_PORTAL_UPDATE_PROFILE), controller.updateMe);
router.get('/children', requirePermission(PERMISSIONS.PARENT_PORTAL_READ), controller.listChildren);
router.get('/children/:studentId', requirePermission(PERMISSIONS.PARENT_PORTAL_READ), controller.getChildDetails);

module.exports = router;
