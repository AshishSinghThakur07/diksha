// server/src/routes/assessmentAttempt.routes.js
// Authenticated, tenant-isolated REST routes for Assessment Attempts (/api/assessment-attempts, Module 30).

const express = require('express');
const { protect } = require('../middleware/auth.middleware');
const { resolveAccess, requirePermission } = require('../middleware/access.middleware');
const { PERMISSIONS } = require('../authorization/permissions');
const noStore = require('../middleware/noStore');
const ctrl = require('../controllers/assessmentAttempt.controller');

const router = express.Router();

router.use(noStore, protect, resolveAccess);

router.get('/available', requirePermission(PERMISSIONS.ASSESSMENT_ATTEMPT_READ_OWN), ctrl.listAvailable);
router.get('/assessments/:assessmentId/instructions', requirePermission(PERMISSIONS.ASSESSMENT_ATTEMPT_READ_OWN), ctrl.getInstructions);
router.post('/assessments/:assessmentId/start', requirePermission(PERMISSIONS.ASSESSMENT_ATTEMPT_START), ctrl.startAttempt);

module.exports = router;
