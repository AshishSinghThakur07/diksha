// server/src/routes/student.routes.js
// Student REST API — mounted at /api/students
//
//   noStore          every response (errors included) is `Cache-Control: no-store`: student records are personal data about minors, so no browser,
//                    proxy or service worker keeps a copy that could later be shown to someone else on a shared device
//   protect          authentication (JWT)
//   resolveAccess    institute + branch scope from the AUTHENTICATED user (never from the request)
//   requirePermission  coarse role gate; the service makes the fine-grained, per-student decision (tenant, branch scope, branch status)
//
// There is deliberately no DELETE: a student is withdrawn or archived, never removed.

const express = require('express');
const { protect } = require('../middleware/auth.middleware');
const { resolveAccess, requirePermission } = require('../middleware/access.middleware');
const { PERMISSIONS } = require('../authorization/permissions');
const noStore = require('../middleware/noStore');
const controller = require('../controllers/student.controller');

const router = express.Router();

// (app.js already applies noStore before body parsing; repeated here so the router is safe on its own, e.g. when mounted in a test)
router.use(noStore, protect, resolveAccess);

router.get('/',  requirePermission(PERMISSIONS.STUDENT_READ),   controller.list);
router.post('/', requirePermission(PERMISSIONS.STUDENT_CREATE), controller.create); // admission: permission → validate → scope → PLAN → number → insert → verify

router.get('/:studentId',   requirePermission(PERMISSIONS.STUDENT_READ),   controller.get);
router.patch('/:studentId', requirePermission(PERMISSIONS.STUDENT_UPDATE), controller.update);

// Lifecycle — the service re-checks per student's branch and validates the transition
router.post('/:studentId/status',  requirePermission(PERMISSIONS.STUDENT_MANAGE_STATUS), controller.changeStatus);
router.post('/:studentId/archive', requirePermission(PERMISSIONS.STUDENT_ARCHIVE),       controller.archive);

module.exports = router;
