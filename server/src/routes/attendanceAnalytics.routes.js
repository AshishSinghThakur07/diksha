// server/src/routes/attendanceAnalytics.routes.js
// Attendance Analytics & Insights REST API — mounted at /api/attendance-analytics (Module 18).

const express = require('express');
const { protect } = require('../middleware/auth.middleware');
const { resolveAccess, requirePermission } = require('../middleware/access.middleware');
const { PERMISSIONS } = require('../authorization/permissions');
const noStore = require('../middleware/noStore');
const controller = require('../controllers/attendanceAnalytics.controller');

const router = express.Router();

router.use(noStore, protect, resolveAccess);

// Named self-service portal endpoints MUST be declared before parameterized :id routes
router.get('/student/me',      requirePermission(PERMISSIONS.ATTENDANCE_READ_OWN), controller.getMyStudent);
router.get('/parent/children', requirePermission(PERMISSIONS.ATTENDANCE_READ_OWN), controller.getMyParentChildren);
router.get('/teachers/me',     requirePermission(PERMISSIONS.ATTENDANCE_READ_OWN), controller.getMyTeacher);

// Aggregated institute, branch, batch, teacher, subject, trend & insight endpoints
router.get('/overview',       requirePermission(PERMISSIONS.ATTENDANCE_VIEW_ANALYTICS), controller.getOverview);
router.get('/daily',          requirePermission(PERMISSIONS.ATTENDANCE_VIEW_ANALYTICS), controller.getDaily);
router.get('/weekly',         requirePermission(PERMISSIONS.ATTENDANCE_VIEW_ANALYTICS), controller.getWeekly);
router.get('/monthly',        requirePermission(PERMISSIONS.ATTENDANCE_VIEW_ANALYTICS), controller.getMonthly);
router.get('/batches',        requirePermission(PERMISSIONS.ATTENDANCE_VIEW_ANALYTICS), controller.getBatches);
router.get('/subjects',       requirePermission(PERMISSIONS.ATTENDANCE_VIEW_ANALYTICS), controller.getSubjects);
router.get('/low-attendance', requirePermission(PERMISSIONS.ATTENDANCE_VIEW_ANALYTICS), controller.getLowAttendance);
router.get('/trends',         requirePermission(PERMISSIONS.ATTENDANCE_VIEW_ANALYTICS), controller.getTrends);
router.get('/insights',       requirePermission(PERMISSIONS.ATTENDANCE_VIEW_ANALYTICS), controller.getInsights);
router.get('/reports',        requirePermission(PERMISSIONS.ATTENDANCE_VIEW_ANALYTICS), controller.getReports);

router.get('/students/:studentId', requirePermission(PERMISSIONS.ATTENDANCE_VIEW_ANALYTICS), controller.getStudentById);
router.get('/teachers/:teacherId', requirePermission(PERMISSIONS.ATTENDANCE_VIEW_ANALYTICS), controller.getTeacherById);

module.exports = router;
