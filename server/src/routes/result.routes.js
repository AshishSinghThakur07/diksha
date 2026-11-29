// server/src/routes/result.routes.js
// Authenticated, tenant-isolated REST routes for Result Management System (/api/results, Module 33).

const express = require('express');
const { protect } = require('../middleware/auth.middleware');
const { resolveAccess, requirePermission } = require('../middleware/access.middleware');
const { PERMISSIONS } = require('../authorization/permissions');
const noStore = require('../middleware/noStore');
const ctrl = require('../controllers/result.controller');

const router = express.Router();

router.use(noStore, protect, resolveAccess);

// Student & Parent read-only portals (strictly published/corrected)
router.get('/my', requirePermission(PERMISSIONS.RESULT_READ_OWN), ctrl.getMyResults);
router.get('/children/:studentId', requirePermission(PERMISSIONS.RESULT_READ_OWN), ctrl.getChildResults);

// Staff register, summary & export
router.get('/', requirePermission(PERMISSIONS.RESULT_READ), ctrl.listResults);
router.get('/summary', requirePermission(PERMISSIONS.RESULT_READ), ctrl.getSummary);
router.get('/export', requirePermission(PERMISSIONS.RESULT_EXPORT), ctrl.exportResults);

// Consolidation triggers
router.post('/consolidate/assessment/:assessmentId', requirePermission(PERMISSIONS.RESULT_CREATE), ctrl.consolidateAssessment);
router.post('/consolidate/quiz/:quizId', requirePermission(PERMISSIONS.RESULT_CREATE), ctrl.consolidateQuiz);
router.post('/consolidate/term', requirePermission(PERMISSIONS.RESULT_CREATE), ctrl.consolidateTerm);

// Batch transitions
router.post('/bulk-transition', requirePermission(PERMISSIONS.RESULT_READ), ctrl.bulkTransition);

// Single record inspection, audit history & lifecycle actions
router.get('/:resultId', ctrl.getResultById);
router.get('/:resultId/audit-history', requirePermission(PERMISSIONS.RESULT_READ), ctrl.getAuditHistory);
router.post('/:resultId/review', requirePermission(PERMISSIONS.RESULT_CREATE), ctrl.submitForReview);
router.post('/:resultId/return-draft', requirePermission(PERMISSIONS.RESULT_CREATE), ctrl.returnToDraft);
router.post('/:resultId/finalize', requirePermission(PERMISSIONS.RESULT_FINALIZE), ctrl.finalizeResult);
router.post('/:resultId/publish', requirePermission(PERMISSIONS.RESULT_PUBLISH), ctrl.publishResult);
router.post('/:resultId/unpublish', requirePermission(PERMISSIONS.RESULT_PUBLISH), ctrl.unpublishResult);
router.post('/:resultId/correct', requirePermission(PERMISSIONS.RESULT_CORRECT), ctrl.correctResult);
router.post('/:resultId/archive', requirePermission(PERMISSIONS.RESULT_ARCHIVE), ctrl.archiveResult);

module.exports = router;
