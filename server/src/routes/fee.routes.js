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

// ── Student Fee Assignments & Ledger Queries ──────────────────────────────────
router.post('/assignments', requirePermission(PERMISSIONS.FEE_ASSIGN), ctrl.assignStudentFee);
router.post('/assignments/preview', requirePermission(PERMISSIONS.FEE_ASSIGN), ctrl.previewBulkAssignment);
router.post('/assignments/bulk', requirePermission(PERMISSIONS.FEE_ASSIGN), ctrl.bulkAssignFees);
router.get('/student-fees', requirePermission(PERMISSIONS.FEE_READ), ctrl.listStudentFees);
router.get('/student-fees/:id', requirePermission(PERMISSIONS.FEE_READ), ctrl.getStudentFeeById);
router.patch('/student-fees/:id', requirePermission(PERMISSIONS.FEE_ASSIGN), ctrl.updateStudentFeeMetadata);
router.post('/student-fees/:id/cancel', requirePermission(PERMISSIONS.FEE_ASSIGN), ctrl.cancelStudentFee);
router.get('/students/:studentId/summary', requirePermission(PERMISSIONS.FEE_READ), ctrl.getStudentFeeSummary);

// ── Installments ─────────────────────────────────────────────────────────────
router.get('/installments', requirePermission(PERMISSIONS.FEE_READ), ctrl.listInstallments);
router.get('/installments/overdue', requirePermission(PERMISSIONS.FEE_READ), ctrl.listOverdueInstallments);
router.get('/installments/upcoming', requirePermission(PERMISSIONS.FEE_READ), ctrl.listUpcomingInstallments);
router.put('/student-fees/:id/installments', requirePermission(PERMISSIONS.FEE_MANAGE_INSTALLMENTS), ctrl.replaceStudentFeeInstallments);
router.patch('/installments/:id/due-date', requirePermission(PERMISSIONS.FEE_MANAGE_INSTALLMENTS), ctrl.updateInstallmentDueDate);

// ── Concessions, Scholarships, Late Fees & Audit History ──────────────────────
router.get('/adjustments', requirePermission(PERMISSIONS.FEE_READ), ctrl.listAdjustments);
router.get('/student-fees/:id/adjustments', requirePermission(PERMISSIONS.FEE_READ), ctrl.listFeeAdjustmentHistory);
router.post('/student-fees/:id/concessions', requirePermission(PERMISSIONS.FEE_CONCESSION_REQUEST), ctrl.requestConcession);
router.post('/adjustments/:id/approve', requirePermission(PERMISSIONS.FEE_CONCESSION_APPROVE), ctrl.approveConcession);
router.post('/adjustments/:id/reject', requirePermission(PERMISSIONS.FEE_CONCESSION_APPROVE), ctrl.rejectConcession);
router.post('/installments/evaluate-late-fees', requirePermission(PERMISSIONS.FEE_LATE_FEE_MANAGE), ctrl.evaluateBatchLateFees);
router.post('/installments/:id/evaluate-late-fee', requirePermission(PERMISSIONS.FEE_LATE_FEE_MANAGE), ctrl.evaluateInstallmentLateFee);
router.post('/installments/:id/waive-late-fee', requirePermission(PERMISSIONS.FEE_LATE_FEE_MANAGE), ctrl.waiveInstallmentLateFee);

// ── Student & Parent Self-Service ─────────────────────────────────────────────
router.get('/me', requirePermission(PERMISSIONS.FEE_READ_OWN), ctrl.getMyFees);
router.get('/children/:studentId', requirePermission(PERMISSIONS.FEE_READ_OWN), ctrl.getChildFees);

module.exports = router;
