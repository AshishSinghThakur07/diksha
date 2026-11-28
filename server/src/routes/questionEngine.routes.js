// server/src/routes/questionEngine.routes.js
// Authenticated, tenant-isolated REST routes for the Unified Question Engine (/api/question-engine, Module 28).

const express = require('express');
const { protect } = require('../middleware/auth.middleware');
const { resolveAccess, requirePermission } = require('../middleware/access.middleware');
const { PERMISSIONS } = require('../authorization/permissions');
const noStore = require('../middleware/noStore');
const ctrl = require('../controllers/questionEngine.controller');

const router = express.Router();

router.use(noStore, protect, resolveAccess);

router.get('/metadata', requirePermission(PERMISSIONS.QUESTION_READ), ctrl.getMetadata);
router.post('/delivery', requirePermission(PERMISSIONS.QUESTION_READ), ctrl.deliverQuestions);
router.post('/validate', requirePermission(PERMISSIONS.QUESTION_READ), ctrl.validateResponse);
router.post('/evaluate', requirePermission(PERMISSIONS.QUESTION_READ), ctrl.evaluateResponses);
router.post('/manual-grade-preview', requirePermission(PERMISSIONS.QUESTION_UPDATE), ctrl.manualGradePreview);

module.exports = router;
