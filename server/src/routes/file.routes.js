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

// Named metadata & upload endpoints
router.get('/meta', requirePermission(PERMISSIONS.FILE_READ), ctrl.getMetadata);
router.post('/upload', requirePermission(PERMISSIONS.FILE_UPLOAD), fileUploadMiddleware, ctrl.uploadFile);
router.post('/upload-signature', requirePermission(PERMISSIONS.FILE_UPLOAD), ctrl.requestUploadSignature);
router.post('/complete-upload', requirePermission(PERMISSIONS.FILE_UPLOAD), ctrl.completeUpload);

module.exports = router;
