// server/src/routes/assessmentAttempt.routes.js
// Authenticated, tenant-isolated REST routes for Assessment Attempts (/api/assessment-attempts, Module 30).

const express = require('express');
const { protect } = require('../middleware/auth.middleware');
const { resolveAccess, requirePermission, requireAnyPermission } = require('../middleware/access.middleware');
const { PERMISSIONS } = require('../authorization/permissions');
const noStore = require('../middleware/noStore');
const ctrl = require('../controllers/assessmentAttempt.controller');

const router = express.Router();
const canReadAttempt = requireAnyPermission([
  PERMISSIONS.ASSESSMENT_ATTEMPT_READ_OWN,
  PERMISSIONS.ASSESSMENT_ATTEMPT_READ,
]);

router.use(noStore, protect, resolveAccess);

router.get('/available', requirePermission(PERMISSIONS.ASSESSMENT_ATTEMPT_READ_OWN), ctrl.listAvailable);
router.get('/assessments/:assessmentId/instructions', requirePermission(PERMISSIONS.ASSESSMENT_ATTEMPT_READ_OWN), ctrl.getInstructions);
router.get('/assessments/:assessmentId/attempts', requirePermission(PERMISSIONS.ASSESSMENT_ATTEMPT_READ), ctrl.listAssessmentAttempts);
router.post('/assessments/:assessmentId/start', requirePermission(PERMISSIONS.ASSESSMENT_ATTEMPT_START), ctrl.startAttempt);

router.get('/:attemptId', canReadAttempt, ctrl.getAttempt);
router.get('/:attemptId/resume', requirePermission(PERMISSIONS.ASSESSMENT_ATTEMPT_SAVE), ctrl.resumeAttempt);
router.get('/:attemptId/responses', canReadAttempt, ctrl.getResponseState);
router.put('/:attemptId/responses/:questionId', requirePermission(PERMISSIONS.ASSESSMENT_ATTEMPT_SAVE), ctrl.saveResponse);
router.post('/:attemptId/responses/batch', requirePermission(PERMISSIONS.ASSESSMENT_ATTEMPT_SAVE), ctrl.batchSaveResponses);
router.post('/:attemptId/questions/:questionId/review', requirePermission(PERMISSIONS.ASSESSMENT_ATTEMPT_SAVE), ctrl.markQuestionForReview);
router.post('/:attemptId/submit', requirePermission(PERMISSIONS.ASSESSMENT_ATTEMPT_SUBMIT), ctrl.submitAttempt);
router.get('/:attemptId/status', canReadAttempt, ctrl.getAttemptStatus);
router.get('/:attemptId/timer', canReadAttempt, ctrl.getAttemptTimer);
router.post('/:attemptId/invalidate', requirePermission(PERMISSIONS.ASSESSMENT_ATTEMPT_MANAGE), ctrl.invalidateAttempt);

module.exports = router;
