// server/src/routes/assessment.routes.js
// Authenticated, tenant-isolated REST routes for Assessment Builder (/api/assessments, Module 29).

const express = require('express');
const { protect } = require('../middleware/auth.middleware');
const { resolveAccess, requirePermission } = require('../middleware/access.middleware');
const { PERMISSIONS } = require('../authorization/permissions');
const noStore = require('../middleware/noStore');
const ctrl = require('../controllers/assessment.controller');

const router = express.Router();

router.use(noStore, protect, resolveAccess);

router.get('/meta', requirePermission(PERMISSIONS.ASSESSMENT_READ), ctrl.getMetadata);
router.get('/summary', requirePermission(PERMISSIONS.ASSESSMENT_READ), ctrl.getSummary);
router.post('/', requirePermission(PERMISSIONS.ASSESSMENT_CREATE), ctrl.createAssessment);
router.get('/', requirePermission(PERMISSIONS.ASSESSMENT_READ), ctrl.listAssessments);
router.get('/:id', requirePermission(PERMISSIONS.ASSESSMENT_READ), ctrl.getAssessmentById);
router.patch('/:id', requirePermission(PERMISSIONS.ASSESSMENT_UPDATE), ctrl.updateAssessment);

router.post('/:id/questions', requirePermission(PERMISSIONS.ASSESSMENT_UPDATE), ctrl.addQuestions);
router.patch('/:id/questions/reorder', requirePermission(PERMISSIONS.ASSESSMENT_UPDATE), ctrl.reorderQuestions);
router.patch('/:id/questions/:questionId', requirePermission(PERMISSIONS.ASSESSMENT_UPDATE), ctrl.updateAssessmentQuestion);
router.delete('/:id/questions/:questionId', requirePermission(PERMISSIONS.ASSESSMENT_UPDATE), ctrl.removeQuestion);

router.post('/:id/sample-pool', requirePermission(PERMISSIONS.ASSESSMENT_UPDATE), ctrl.sampleRandomPool);
router.post('/:id/validate-config', requirePermission(PERMISSIONS.ASSESSMENT_READ), ctrl.validateConfiguration);
router.post('/:id/revision', requirePermission(PERMISSIONS.ASSESSMENT_CREATE), ctrl.createRevision);
router.post('/:id/publish', requirePermission(PERMISSIONS.ASSESSMENT_PUBLISH), ctrl.publishAssessment);
router.post('/:id/unpublish', requirePermission(PERMISSIONS.ASSESSMENT_PUBLISH), ctrl.unpublishAssessment);
router.post('/:id/close', requirePermission(PERMISSIONS.ASSESSMENT_CLOSE), ctrl.closeAssessment);
router.post('/:id/archive', requirePermission(PERMISSIONS.ASSESSMENT_ARCHIVE), ctrl.archiveAssessment);
router.get('/:id/preview', requirePermission(PERMISSIONS.ASSESSMENT_READ), ctrl.previewAssessment);

module.exports = router;
