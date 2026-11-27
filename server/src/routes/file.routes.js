// server/src/routes/file.routes.js
// Authenticated, tenant-isolated REST routes for centralized File Management & Storage (/api/files, Module 21).

const express = require('express');
const { protect } = require('../middleware/auth.middleware');
const { resolveAccess } = require('../middleware/access.middleware');
const noStore = require('../middleware/noStore');
const { fileUploadMiddleware } = require('../middleware/fileUpload.middleware');
const ctrl = require('../controllers/file.controller');

const router = express.Router();

router.use(noStore, protect, resolveAccess);

// Named metadata & upload endpoints
router.get('/meta', ctrl.getMetadata);
router.post('/upload', fileUploadMiddleware, ctrl.uploadFile);
router.post('/upload-signature', ctrl.requestUploadSignature);
router.post('/complete-upload', ctrl.completeUpload);

module.exports = router;
