// server/src/routes/studyMaterial.routes.js
// Authenticated, tenant-isolated REST routes for Study Material Management (/api/study-materials, Module 22).

const express = require('express');
const { protect } = require('../middleware/auth.middleware');
const { resolveAccess, requirePermission } = require('../middleware/access.middleware');
const { PERMISSIONS } = require('../authorization/permissions');
const noStore = require('../middleware/noStore');
const ctrl = require('../controllers/studyMaterial.controller');

const router = express.Router();

router.use(noStore, protect, resolveAccess);

// Named & scoped collection endpoints (MUST precede /:id)
router.get('/meta', requirePermission(PERMISSIONS.STUDY_MATERIAL_READ), ctrl.getMetadata);
router.patch('/categories', requirePermission(PERMISSIONS.STUDY_MATERIAL_MANAGE_CATEGORIES), ctrl.updateCategories);
router.get('/my-library', requirePermission(PERMISSIONS.STUDY_MATERIAL_READ), ctrl.getMyLibrary);
router.get('/my-uploads', requirePermission(PERMISSIONS.STUDY_MATERIAL_CREATE), ctrl.getMyUploads);
router.get('/subjects/:subjectId', requirePermission(PERMISSIONS.STUDY_MATERIAL_READ), ctrl.getBySubject);
router.get('/batches/:batchId', requirePermission(PERMISSIONS.STUDY_MATERIAL_READ), ctrl.getByBatch);

// CRUD, publication lifecycle & authorized resource delivery
router.post('/', requirePermission(PERMISSIONS.STUDY_MATERIAL_CREATE), ctrl.createMaterial);
router.get('/', requirePermission(PERMISSIONS.STUDY_MATERIAL_READ), ctrl.listMaterials);
router.get('/:id', requirePermission(PERMISSIONS.STUDY_MATERIAL_READ), ctrl.getMaterialById);
router.patch('/:id', requirePermission(PERMISSIONS.STUDY_MATERIAL_UPDATE), ctrl.updateMaterial);
router.delete('/:id', requirePermission(PERMISSIONS.STUDY_MATERIAL_DELETE), ctrl.deleteMaterial);
router.post('/:id/publish', requirePermission(PERMISSIONS.STUDY_MATERIAL_PUBLISH), ctrl.publishMaterial);
router.post('/:id/unpublish', requirePermission(PERMISSIONS.STUDY_MATERIAL_PUBLISH), ctrl.unpublishMaterial);
router.post('/:id/archive', requirePermission(PERMISSIONS.STUDY_MATERIAL_ARCHIVE), ctrl.archiveMaterial);
router.post('/:id/restore', requirePermission(PERMISSIONS.STUDY_MATERIAL_UPDATE), ctrl.restoreMaterial);
router.get('/:id/access', requirePermission(PERMISSIONS.STUDY_MATERIAL_READ), ctrl.getResourceAccess);

module.exports = router;
