// server/src/routes/batchAnalytics.routes.js
// Authenticated, tenant-isolated REST routes for Batch Analytics (/api/batch-analytics, Module 35).

const express = require('express');
const { protect } = require('../middleware/auth.middleware');
const { resolveAccess, requirePermission } = require('../middleware/access.middleware');
const { PERMISSIONS } = require('../authorization/permissions');
const noStore = require('../middleware/noStore');
const ctrl = require('../controllers/batchAnalytics.controller');

const router = express.Router();

router.use(noStore, protect, resolveAccess);

// Super Admin anonymized global aggregate summary (never exposes student/institute PII)
router.get('/platform', requirePermission(PERMISSIONS.BATCH_ANALYTICS_PLATFORM), ctrl.getPlatformSummary);

// Staff scoped batch selector directory & granular batch analytics endpoints
router.get('/', requirePermission(PERMISSIONS.BATCH_ANALYTICS_READ), ctrl.getBatches);
router.get('/:batchId/dashboard', requirePermission(PERMISSIONS.BATCH_ANALYTICS_READ), ctrl.getBatchDashboard);
router.get('/:batchId/overview', requirePermission(PERMISSIONS.BATCH_ANALYTICS_READ), ctrl.getBatchOverview);
router.get('/:batchId/academic', requirePermission(PERMISSIONS.BATCH_ANALYTICS_READ), ctrl.getBatchAcademic);
router.get('/:batchId/attendance', requirePermission(PERMISSIONS.BATCH_ANALYTICS_READ), ctrl.getBatchAttendance);
router.get('/:batchId/students', requirePermission(PERMISSIONS.BATCH_ANALYTICS_READ), ctrl.getBatchStudentComparison);
router.get('/:batchId/export', requirePermission(PERMISSIONS.BATCH_ANALYTICS_EXPORT), ctrl.exportBatchReport);

module.exports = router;
