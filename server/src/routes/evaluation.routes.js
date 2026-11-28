// server/src/routes/evaluation.routes.js
// Authenticated, tenant-isolated REST routes for Assessment Evaluation Engine (/api/evaluations, Module 31).

const express = require('express');
const { protect } = require('../middleware/auth.middleware');
const { resolveAccess, requirePermission, requireAnyPermission } = require('../middleware/access.middleware');
const { PERMISSIONS } = require('../authorization/permissions');
const noStore = require('../middleware/noStore');
const ctrl = require('../controllers/evaluation.controller');

const router = express.Router();
const canReadEvaluation = requireAnyPermission([PERMISSIONS.EVALUATION_READ_OWN, PERMISSIONS.EVALUATION_READ]);
const canViewManualQueue = requireAnyPermission([PERMISSIONS.EVALUATION_GRADE, PERMISSIONS.EVALUATION_READ]);

router.use(noStore, protect, resolveAccess);

router.get('/manual-queue', canViewManualQueue, ctrl.listManualQueue);
router.get('/assessments/:assessmentId/summary', requirePermission(PERMISSIONS.EVALUATION_READ), ctrl.listAssessmentEvaluations);

router.post('/attempts/:attemptId/evaluate', requirePermission(PERMISSIONS.EVALUATION_GRADE), ctrl.triggerEvaluation);
router.get('/attempts/:attemptId', canReadEvaluation, ctrl.getAttemptEvaluation);
router.get('/attempts/:attemptId/questions', canReadEvaluation, ctrl.getAttemptQuestionEvaluations);
router.get('/attempts/:attemptId/questions/:questionId/history', requirePermission(PERMISSIONS.EVALUATION_READ), ctrl.getQuestionHistory);
router.put('/attempts/:attemptId/questions/:questionId/manual', requirePermission(PERMISSIONS.EVALUATION_GRADE), ctrl.gradeManualQuestion);
router.post('/attempts/:attemptId/finalize', requirePermission(PERMISSIONS.EVALUATION_FINALIZE), ctrl.finalizeEvaluation);
router.post('/attempts/:attemptId/re-evaluate', requirePermission(PERMISSIONS.EVALUATION_RE_EVALUATE), ctrl.reEvaluateAttempt);

module.exports = router;
