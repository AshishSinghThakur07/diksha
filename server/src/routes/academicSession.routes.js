// server/src/routes/academicSession.routes.js
// Academic Session REST API — mounted at /api/academic-sessions
//
//   protect          authentication (JWT)
//   resolveAccess    institute + branch scope from the AUTHENTICATED user (never from the request)
//   requirePermission  coarse role gate; the service makes the fine-grained, per-session decision (tenant, branch scope, branch status)
//
// There is deliberately no DELETE: a session is archived, never removed (historical integrity).

const express = require('express');
const { protect } = require('../middleware/auth.middleware');
const { resolveAccess, requirePermission } = require('../middleware/access.middleware');
const { PERMISSIONS } = require('../authorization/permissions');
const controller = require('../controllers/academicSession.controller');

const router = express.Router();

router.use(protect, resolveAccess);

router.get('/',  requirePermission(PERMISSIONS.SESSION_READ),   controller.list);
router.post('/', requirePermission(PERMISSIONS.SESSION_CREATE), controller.create);

router.get('/:sessionId',   requirePermission(PERMISSIONS.SESSION_READ),   controller.get);
router.patch('/:sessionId', requirePermission(PERMISSIONS.SESSION_UPDATE), controller.update);

// Lifecycle — the service re-checks per session's branch (when branch-scoped) and validates the transition
router.post('/:sessionId/status',  requirePermission(PERMISSIONS.SESSION_MANAGE_STATUS), controller.changeStatus);
router.post('/:sessionId/current', requirePermission(PERMISSIONS.SESSION_SET_CURRENT),   controller.setCurrent);
router.post('/:sessionId/archive', requirePermission(PERMISSIONS.SESSION_ARCHIVE),       controller.archive);

module.exports = router;
