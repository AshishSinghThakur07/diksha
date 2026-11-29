// tests/unit/payment.model.test.js
// Unit tests for Module 37 Sprint 2: Payment, Allocation, Refund, Correction, AuditLog, ReceiptCounter & RBAC.

const { describe, test } = require('node:test');
const assert = require('node:assert/strict');
const { src, serverRequire } = require('../helpers/server');

const mongoose = serverRequire('mongoose');
const Payment = src('models/Payment');
const PaymentAllocation = src('models/PaymentAllocation');
const PaymentRefund = src('models/PaymentRefund');
const PaymentCorrection = src('models/PaymentCorrection');
const PaymentAuditLog = src('models/PaymentAuditLog');
const PaymentReceiptCounter = src('models/PaymentReceiptCounter');
const { ROLES } = src('authorization/roles');
const {
  PERMISSIONS,
  PAYMENT,
  PAYMENT_PERMISSIONS,
  roleHasPermission,
} = src('authorization/permissions');

const oid = () => new mongoose.Types.ObjectId();

describe('Module 37 Sprint 2 — Payment Models, Indexes & RBAC', () => {
  test('all 6 payment models enforce tenantScope and declare required unique & query indexes', async () => {
    for (const Model of [Payment, PaymentAllocation, PaymentRefund, PaymentCorrection, PaymentAuditLog, PaymentReceiptCounter]) {
      assert.equal(typeof Model.schema.query.byTenant, 'function');
      await assert.rejects(() => Model.find({}), /tenant|instituteId/i);
    }

    const pIdx = Payment.schema.indexes();
    assert.ok(pIdx.some(([f, o]) => o?.unique && f.instituteId && f.receiptNumber));
    assert.ok(pIdx.some(([f, o]) => o?.unique && f.instituteId && f.idempotencyKey));

    const aIdx = PaymentAllocation.schema.indexes();
    assert.ok(aIdx.some(([f, o]) => o?.unique && f.instituteId && f.paymentId && f.installmentId));

    const rIdx = PaymentRefund.schema.indexes();
    assert.ok(rIdx.some(([f, o]) => o?.unique && f.instituteId && f.idempotencyKey));

    const cIdx = PaymentReceiptCounter.schema.indexes();
    assert.ok(cIdx.some(([f, o]) => o?.unique && f.instituteId && f.periodKey));

    // Fractional amountMinor rejected synchronously
    const badPayment = new Payment({
      instituteId: oid(),
      studentId: oid(),
      studentFeeId: oid(),
      receiptNumber: 'RCP-202611-000001',
      receiptPeriodKey: '202611',
      amountMinor: 105.5,
      paymentMethod: 'cash',
      receivedAt: new Date(),
      collectedBy: oid(),
      createdBy: oid(),
    });
    const err = badPayment.validateSync();
    assert.ok(err);
    assert.ok(err.errors.amountMinor);
  });

  test('PAYMENT RBAC blocks Tutor & SuperAdmin completely, separates approvals/reversals to Owner, and restricts Student/Parent', () => {
    assert.equal(PAYMENT_PERMISSIONS.length, 12);

    for (const perm of PAYMENT_PERMISSIONS) {
      assert.equal(roleHasPermission(ROLES.TUTOR, perm), false, `Tutor must not hold ${perm}`);
      assert.equal(roleHasPermission(ROLES.SUPER_ADMIN, perm), false, `SuperAdmin must not hold ${perm}`);
    }

    assert.equal(roleHasPermission(ROLES.INSTITUTE_ADMIN, PERMISSIONS.PAYMENT_REVERSE), true);
    assert.equal(roleHasPermission(ROLES.INSTITUTE_ADMIN, PERMISSIONS.PAYMENT_REFUND_APPROVE), true);
    assert.equal(roleHasPermission(ROLES.BRANCH_ADMIN, PERMISSIONS.PAYMENT_REVERSE), false);
    assert.equal(roleHasPermission(ROLES.BRANCH_ADMIN, PERMISSIONS.PAYMENT_REFUND_APPROVE), false);
    assert.equal(roleHasPermission(ROLES.BRANCH_ADMIN, PERMISSIONS.PAYMENT_RECORD), true);
    assert.equal(roleHasPermission(ROLES.BRANCH_ADMIN, PERMISSIONS.PAYMENT_VERIFY), true);

    assert.equal(roleHasPermission(ROLES.STUDENT, PAYMENT.PAYMENT_READ_OWN), true);
    assert.equal(roleHasPermission(ROLES.PARENT, PAYMENT.PAYMENT_READ_OWN), true);
    assert.equal(roleHasPermission(ROLES.STUDENT, PAYMENT.PAYMENT_RECORD), false);
    assert.equal(roleHasPermission(ROLES.PARENT, PAYMENT.PAYMENT_READ), false);
  });
});
