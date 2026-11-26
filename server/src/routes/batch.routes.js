// server/src/routes/batch.routes.js
// Batch REST API — mounted at /api/batches
//
//   noStore          every response (errors included) is `Cache-Control: no-store`: a batch roster names real
//                    students, so no browser, proxy or service worker keeps a copy
//   protect          authentication (JWT)
//   resolveAccess    institute + branch scope from the AUTHENTICATED user (never from the request)
//   requirePermission  coarse role gate; the service makes the fine-grained, per-batch decision (tenant, branch scope, branch status)
//
// There is deliberately no DELETE: a batch is archived, never removed.

const express = require('express');
const { protect } = require('../middleware/auth.middleware');
const { resolveAccess, requirePermission } = require('../middleware/access.middleware');
const { PERMISSIONS } = require('../authorization/permissions');
const noStore = require('../middleware/noStore');
const controller = require('../controllers/batch.controller');

const router = express.Router();

// (app.js already applies noStore before body parsing; repeated here so the router is safe on its own, e.g. when mounted in a test)
router.use(noStore, protect, resolveAccess);

router.get('/',  requirePermission(PERMISSIONS.BATCH_READ),   controller.list);
router.post('/', requirePermission(PERMISSIONS.BATCH_CREATE), controller.create);

router.get('/:batchId',   requirePermission(PERMISSIONS.BATCH_READ),   controller.get);
router.patch('/:batchId', requirePermission(PERMISSIONS.BATCH_UPDATE), controller.update);

router.post('/:batchId/archive', requirePermission(PERMISSIONS.BATCH_ARCHIVE), controller.archive);

// Roster management — the service re-checks the batch's branch and validates against Module 09 / the tutor contract
router.post('/:batchId/students',               requirePermission(PERMISSIONS.BATCH_MANAGE_STUDENTS), controller.enrollStudent);
router.delete('/:batchId/students/:studentId',  requirePermission(PERMISSIONS.BATCH_MANAGE_STUDENTS), controller.removeStudent);
router.post('/:batchId/tutors',                 requirePermission(PERMISSIONS.BATCH_MANAGE_TUTORS),   controller.assignTutor);
router.delete('/:batchId/tutors/:tutorId',      requirePermission(PERMISSIONS.BATCH_MANAGE_TUTORS),   controller.removeTutor);

module.exports = router;
