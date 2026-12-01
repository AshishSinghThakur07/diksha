// server/src/routes/payment.routes.js
// Authenticated, tenant-isolated REST routes for Institute Payment Records (/api/payments, Module 37).

const express = require('express');
const { protect } = require('../middleware/auth.middleware');
const { resolveAccess, requirePermission } = require('../middleware/access.middleware');
const { PERMISSIONS } = require('../authorization/permissions');
const noStore = require('../middleware/noStore');
const ctrl = require('../controllers/payment.controller');

const router = express.Router();

router.use(noStore, protect, resolveAccess);

// ── Payment Recording, Search & Detail ────────────────────────────────────────
router.post('/', requirePermission(PERMISSIONS.PAYMENT_RECORD), ctrl.recordPayment);
router.get('/', requirePermission(PERMISSIONS.PAYMENT_READ), ctrl.listPayments);
router.get('/students/:studentId/history', requirePermission(PERMISSIONS.PAYMENT_READ), ctrl.getStudentPaymentHistory);
router.get('/:id', requirePermission(PERMISSIONS.PAYMENT_READ), ctrl.getPaymentById);

module.exports = router;
