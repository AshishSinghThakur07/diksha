// server/src/routes/fee.routes.js
// Authenticated, tenant-isolated REST routes for Institute Fee Management (/api/fees, Module 36).

const express = require('express');
const { protect } = require('../middleware/auth.middleware');
const { resolveAccess, requirePermission } = require('../middleware/access.middleware');
const { PERMISSIONS } = require('../authorization/permissions');
const noStore = require('../middleware/noStore');
const ctrl = require('../controllers/fee.controller');

const router = express.Router();

router.use(noStore, protect, resolveAccess);

// ── Fee Structures ───────────────────────────────────────────────────────────
router.post('/structures', requirePermission(PERMISSIONS.FEE_STRUCTURE_MANAGE), ctrl.createFeeStructure);
router.get('/structures', requirePermission(PERMISSIONS.FEE_STRUCTURE_READ), ctrl.listFeeStructures);
router.get('/structures/:id', requirePermission(PERMISSIONS.FEE_STRUCTURE_READ), ctrl.getFeeStructureById);
router.patch('/structures/:id', requirePermission(PERMISSIONS.FEE_STRUCTURE_MANAGE), ctrl.updateFeeStructure);
router.post('/structures/:id/activate', requirePermission(PERMISSIONS.FEE_STRUCTURE_MANAGE), ctrl.activateFeeStructure);
router.post('/structures/:id/deactivate', requirePermission(PERMISSIONS.FEE_STRUCTURE_MANAGE), ctrl.deactivateFeeStructure);
router.post('/structures/:id/archive', requirePermission(PERMISSIONS.FEE_STRUCTURE_MANAGE), ctrl.archiveFeeStructure);

module.exports = router;
