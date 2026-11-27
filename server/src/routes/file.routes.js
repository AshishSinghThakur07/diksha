// server/src/routes/file.routes.js
// Authenticated, tenant-isolated REST routes for centralized File Management & Storage (/api/files, Module 21).

const express = require('express');
const { protect } = require('../middleware/auth.middleware');
const { resolveAccess, requirePermission } = require('../middleware/access.middleware');
const { PERMISSIONS } = require('../authorization/permissions');
const noStore = require('../middleware/noStore');
const { fileUploadMiddleware } = require('../middleware/fileUpload.middleware');
const ctrl = require('../controllers/file.controller');

const router = express.Router();

router.use(noStore, protect, resolveAccess);

// Named metadata, usage, audit & upload endpoints (MUST precede /:id parameterized routes)
router.get('/meta', requirePermission(PERMISSIONS.FILE_READ), ctrl.getMetadata);
router.get('/usage', requirePermission(PERMISSIONS.FILE_VIEW_USAGE), ctrl.getStorageUsage);
router.post('/usage/reconcile', requirePermission(PERMISSIONS.FILE_MANAGE), ctrl.reconcileStorageUsage);
router.get('/orphans', requirePermission(PERMISSIONS.FILE_MANAGE), ctrl.detectOrphans);
router.post('/orphans/cleanup', requirePermission(PERMISSIONS.FILE_MANAGE), ctrl.cleanupOrphans);
router.post('/upload', requirePermission(PERMISSIONS.FILE_UPLOAD), fileUploadMiddleware, ctrl.uploadFile);
router.post('/upload-signature', requirePermission(PERMISSIONS.FILE_UPLOAD), ctrl.requestUploadSignature);
router.post('/complete-upload', requirePermission(PERMISSIONS.FILE_UPLOAD), ctrl.completeUpload);

// File listing, detail inspection, authenticated delivery & lifecycle management endpoints
router.get('/', requirePermission(PERMISSIONS.FILE_READ), ctrl.listFiles);
router.get('/:id', requirePermission(PERMISSIONS.FILE_READ), ctrl.getFileById);
router.get('/:id/access', requirePermission(PERMISSIONS.FILE_READ), ctrl.getFileAccess);
router.get('/:id/preview', requirePermission(PERMISSIONS.FILE_READ), ctrl.previewFile);
router.get('/:id/download', requirePermission(PERMISSIONS.FILE_READ), ctrl.downloadFile);
router.post('/:id/replace', requirePermission(PERMISSIONS.FILE_UPLOAD), fileUploadMiddleware, ctrl.replaceFile);
router.post('/:id/restore', requirePermission(PERMISSIONS.FILE_MANAGE), ctrl.restoreFile);
router.delete('/:id/permanent', requirePermission(PERMISSIONS.FILE_MANAGE), ctrl.permanentDeleteFile);
router.delete('/:id', requirePermission(PERMISSIONS.FILE_DELETE), ctrl.softDeleteFile);

module.exports = router;
