// server/src/routes/attendance.routes.js
// Attendance Management REST API — mounted at /api/attendance.

const express = require('express');
const { protect } = require('../middleware/auth.middleware');
const { resolveAccess, requirePermission } = require('../middleware/access.middleware');
const { PERMISSIONS } = require('../authorization/permissions');
const noStore = require('../middleware/noStore');
const controller = require('../controllers/attendance.controller');

const router = express.Router();

router.use(noStore, protect, resolveAccess);

// Named & role-scoped endpoints MUST appear before parameterised /sessions/:id routes
router.get('/teacher/me',      requirePermission(PERMISSIONS.ATTENDANCE_READ_OWN),       controller.getMyTeacher);
router.get('/student/me',      requirePermission(PERMISSIONS.ATTENDANCE_READ_OWN),       controller.getMyStudent);
router.get('/parent/children', requirePermission(PERMISSIONS.ATTENDANCE_READ_OWN),       controller.getMyParentChildren);
router.get('/analytics',       requirePermission(PERMISSIONS.ATTENDANCE_VIEW_ANALYTICS), controller.getAnalytics);
router.get('/reports',         requirePermission(PERMISSIONS.ATTENDANCE_READ),           controller.getReports);
router.get('/batch/:batchId',     requirePermission(PERMISSIONS.ATTENDANCE_READ),        controller.getByBatch);
router.get('/student/:studentId', requirePermission(PERMISSIONS.ATTENDANCE_READ),        controller.getByStudent);

router.post('/sessions',     requirePermission(PERMISSIONS.ATTENDANCE_CREATE), controller.createSession);
router.get('/sessions',      requirePermission(PERMISSIONS.ATTENDANCE_READ),   controller.listSessions);
router.get('/sessions/:id',  requirePermission(PERMISSIONS.ATTENDANCE_READ),   controller.getSession);
router.patch('/sessions/:id', requirePermission(PERMISSIONS.ATTENDANCE_UPDATE), controller.updateSession);
router.delete('/sessions/:id', requirePermission(PERMISSIONS.ATTENDANCE_DELETE), controller.deleteSession);

router.post('/sessions/:id/records',             requirePermission(PERMISSIONS.ATTENDANCE_UPDATE), controller.bulkMark);
router.patch('/sessions/:id/records/:recordId',  requirePermission(PERMISSIONS.ATTENDANCE_UPDATE), controller.updateRecord);

module.exports = router;
