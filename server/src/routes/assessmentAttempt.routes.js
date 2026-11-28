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
router.get('/assessments/:assessmentId/attempts', requirePermission(PERMISSIONS.ASSESSMENT_ATTEMPT_READ), ctrl.listAssessmentAttempts);
router.post('/assessments/:assessmentId/start', requirePermission(PERMISSIONS.ASSESSMENT_ATTEMPT_START), ctrl.startAttempt);

router.get('/:attemptId', requirePermission(PERMISSIONS.ASSESSMENT_ATTEMPT_READ_OWN), ctrl.getAttempt);
router.get('/:attemptId/resume', requirePermission(PERMISSIONS.ASSESSMENT_ATTEMPT_SAVE), ctrl.resumeAttempt);
router.get('/:attemptId/responses', requirePermission(PERMISSIONS.ASSESSMENT_ATTEMPT_READ_OWN), ctrl.getResponseState);
router.get('/:attemptId/status', requirePermission(PERMISSIONS.ASSESSMENT_ATTEMPT_READ_OWN), ctrl.getAttemptStatus);
router.post('/:attemptId/invalidate', requirePermission(PERMISSIONS.ASSESSMENT_ATTEMPT_MANAGE), ctrl.invalidateAttempt);

module.exports = router;
