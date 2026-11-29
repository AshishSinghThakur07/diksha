// server/src/routes/studentAnalytics.routes.js
// Authenticated, tenant-isolated REST routes for Student Performance Analytics (/api/student-analytics, Module 34).

const express = require('express');
const { protect } = require('../middleware/auth.middleware');
const { resolveAccess, requirePermission } = require('../middleware/access.middleware');
const { PERMISSIONS } = require('../authorization/permissions');
const noStore = require('../middleware/noStore');
const ctrl = require('../controllers/studentAnalytics.controller');

const router = express.Router();

router.use(noStore, protect, resolveAccess);

// Student & Parent scoped analytics
router.get('/me', requirePermission(PERMISSIONS.STUDENT_ANALYTICS_READ_OWN), ctrl.getMyDashboard);
router.get('/children/:studentId', requirePermission(PERMISSIONS.STUDENT_ANALYTICS_READ_OWN), ctrl.getChildDashboard);

// Staff (Owner, Branch Admin, Tutor) scoped student directory & analytics
router.get('/students', requirePermission(PERMISSIONS.STUDENT_ANALYTICS_READ), ctrl.getStaffStudentList);
router.get('/students/:studentId', requirePermission(PERMISSIONS.STUDENT_ANALYTICS_READ), ctrl.getStaffStudentDashboard);

module.exports = router;
