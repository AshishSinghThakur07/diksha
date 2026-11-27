// server/src/routes/submission.routes.js
// Authenticated, tenant-isolated REST routes for Assignment Submissions (/api/submissions, Module 24).

const express = require('express');
const { protect } = require('../middleware/auth.middleware');
const { resolveAccess, requirePermission } = require('../middleware/access.middleware');
const { PERMISSIONS } = require('../authorization/permissions');
const noStore = require('../middleware/noStore');
const subCtrl = require('../controllers/assignmentSubmission.controller');

const router = express.Router();

router.use(noStore, protect, resolveAccess);

router.get('/:id', requirePermission(PERMISSIONS.ASSIGNMENT_READ), subCtrl.getSubmissionById);
router.patch('/:id', requirePermission(PERMISSIONS.ASSIGNMENT_SUBMIT), subCtrl.resubmitAssignment);
router.post('/:id/evaluate', requirePermission(PERMISSIONS.ASSIGNMENT_EVALUATE), subCtrl.evaluateSubmission);
router.patch('/:id/evaluation', requirePermission(PERMISSIONS.ASSIGNMENT_EVALUATE), subCtrl.updateEvaluation);
router.post('/:id/request-resubmission', requirePermission(PERMISSIONS.ASSIGNMENT_EVALUATE), subCtrl.requestResubmission);

module.exports = router;
