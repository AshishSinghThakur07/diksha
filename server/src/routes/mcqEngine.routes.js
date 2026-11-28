// server/src/routes/mcqEngine.routes.js
// Authenticated, tenant-isolated REST routes for the reusable MCQ Engine (/api/mcq-engine, Module 27).

const express = require('express');
const { protect } = require('../middleware/auth.middleware');
const { resolveAccess, requirePermission } = require('../middleware/access.middleware');
const { PERMISSIONS } = require('../authorization/permissions');
const noStore = require('../middleware/noStore');
const ctrl = require('../controllers/mcqEngine.controller');

const router = express.Router();

router.use(noStore, protect, resolveAccess, requirePermission(PERMISSIONS.QUESTION_READ));

router.get('/policies', ctrl.getPolicies);
router.post('/delivery-preview', ctrl.deliveryPreview);
router.post('/validate-response', ctrl.validateResponse);
router.post('/evaluate-preview', ctrl.evaluatePreview);

module.exports = router;
