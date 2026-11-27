// server/src/routes/assignment.routes.js
// Authenticated, tenant-isolated REST routes for Assignment Management (/api/assignments, Module 24).

const express = require('express');
const { protect } = require('../middleware/auth.middleware');
const { resolveAccess, requirePermission } = require('../middleware/access.middleware');
const { PERMISSIONS } = require('../authorization/permissions');
const noStore = require('../middleware/noStore');
const ctrl = require('../controllers/assignment.controller');
const subCtrl = require('../controllers/assignmentSubmission.controller');

const router = express.Router();

router.use(noStore, protect, resolveAccess);

// Metadata & role-scoped collection views (MUST precede /:id)
router.get('/meta', requirePermission(PERMISSIONS.ASSIGNMENT_READ), ctrl.getMetadata);
router.get('/student/my', requirePermission(PERMISSIONS.ASSIGNMENT_READ), ctrl.getStudentAssignments);
router.get('/parent/my-students', requirePermission(PERMISSIONS.ASSIGNMENT_READ), ctrl.getParentStudentAssignments);

// CRUD & lifecycle transitions
router.post('/', requirePermission(PERMISSIONS.ASSIGNMENT_CREATE), ctrl.createAssignment);
router.get('/', requirePermission(PERMISSIONS.ASSIGNMENT_READ), ctrl.listAssignments);
router.get('/:id', requirePermission(PERMISSIONS.ASSIGNMENT_READ), ctrl.getAssignmentById);
router.patch('/:id', requirePermission(PERMISSIONS.ASSIGNMENT_UPDATE), ctrl.updateAssignment);
router.delete('/:id', requirePermission(PERMISSIONS.ASSIGNMENT_DELETE), ctrl.deleteAssignment);
router.post('/:id/publish', requirePermission(PERMISSIONS.ASSIGNMENT_PUBLISH), ctrl.publishAssignment);
router.post('/:id/close', requirePermission(PERMISSIONS.ASSIGNMENT_CLOSE), ctrl.closeAssignment);
router.post('/:id/archive', requirePermission(PERMISSIONS.ASSIGNMENT_ARCHIVE), ctrl.archiveAssignment);

// Student submissions, attempt history & teacher submission roster
router.post('/:id/submissions', requirePermission(PERMISSIONS.ASSIGNMENT_SUBMIT), subCtrl.submitAssignment);
router.get('/:id/submission', requirePermission(PERMISSIONS.ASSIGNMENT_READ), subCtrl.getMySubmission);
router.get('/:id/submissions/history', requirePermission(PERMISSIONS.ASSIGNMENT_READ), subCtrl.getMySubmissionHistory);
router.get('/:id/submissions', requirePermission(PERMISSIONS.ASSIGNMENT_EVALUATE), subCtrl.listAssignmentSubmissions);

module.exports = router;
