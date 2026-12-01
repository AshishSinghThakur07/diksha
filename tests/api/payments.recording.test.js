// tests/api/payments.recording.test.js
// Module 37 Sprint 3 — Manual Payment Recording, Idempotency Replay, FIFO/Manual Allocations & Filtering.

const { describe, it, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const db = require('../helpers/db');
const api = require('../helpers/api');
const { build } = require('../helpers/world');
const f = require('../helpers/factories');
const { src } = require('../helpers/server');

const AcademicSession = src('models/AcademicSession');
const FeeInstallment = src('models/FeeInstallment');
const FeeStructure = src('models/FeeStructure');
const Payment = src('models/Payment');
const PaymentAllocation = src('models/PaymentAllocation');
const PaymentAuditLog = src('models/PaymentAuditLog');
const PaymentReceiptCounter = src('models/PaymentReceiptCounter');
const Student = src('models/Student');
const StudentFee = src('models/StudentFee');

let http;
let w;
let sessionA;
let stuA1;
let stuA2;
let fee1;
let fee2;

describe('Module 37 Sprint 3 — Manual Payment Recording, Validation & Search', () => {
  before(async () => {
    await db.connect();
    await db.syncIndexes(
      AcademicSession,
      FeeInstallment,
      FeeStructure,
      Payment,
      PaymentAllocation,
      PaymentAuditLog,
      PaymentReceiptCounter,
      Student,
      StudentFee
    );
    http = await api.start();
  });

  after(async () => {
    await http.stop();
    await db.disconnect();
  });

  beforeEach(async () => {
    await db.clear();
    w = await build({ subscriptions: true });
    sessionA = await f.createAcademicSession(w.A._id, { status: 'active', isCurrent: true });
    stuA1 = await f.createStudent(w.A._id, w.a1._id, { firstName: 'Rohan', admissionNumber: 'PAY-01' });
    stuA2 = await f.createStudent(w.A._id, w.a1._id, { firstName: 'Neha', admissionNumber: 'PAY-02' });

    const sRes = await http.post('/api/fees/structures', {
      as: w.ownerA,
      body: {
        academicSessionId: String(sessionA._id),
        name: 'Course Fee 2-Part',
        structureCode: 'PAY-30K',
        components: [{ componentType: 'tuition', label: 'Tuition', amountMinor: 30000 }],
        installmentConfig: { enabled: true, installmentsCount: 2, intervalDays: 30 },
        status: 'active',
      },
    });

    const a1 = await http.post('/api/fees/assignments', {
      as: w.ownerA,
      body: { feeStructureId: sRes.body.data._id, studentId: String(stuA1._id) },
    });
    fee1 = a1.body.data;

    const a2 = await http.post('/api/fees/assignments', {
      as: w.ownerA,
      body: { feeStructureId: sRes.body.data._id, studentId: String(stuA2._id) },
    });
    fee2 = a2.body.data;
  });

  it('records cash payments immediately across installments FIFO with idempotency replay and overpayment guard', async () => {
    // 20000 cash -> confirms immediately, covers installment #1 (15000) + 5000 of installment #2!
    const payRes = await http.post('/api/payments', {
      as: w.ownerA,
      body: {
        studentId: String(stuA1._id),
        studentFeeId: fee1._id,
        amountMinor: 20000,
        paymentMethod: 'cash',
        remarks: 'Counter receipt part payment',
        idempotencyKey: 'idem-cash-1',
      },
    });
    assert.equal(payRes.status, 201);
    assert.equal(payRes.body.data.status, 'confirmed');
    assert.match(payRes.body.data.receiptNumber, /^RCP-\d{6}-000001$/);
    assert.equal(payRes.body.data.allocations.length, 2);
    assert.equal(payRes.body.data.allocations[0].amountMinor, 15000);
    assert.equal(payRes.body.data.allocations[1].amountMinor, 5000);
    assert.equal(payRes.body.data.studentFeeId.paidAmountMinor, 20000);
    assert.equal(payRes.body.data.studentFeeId.outstandingAmountMinor, 10000);
    assert.equal(payRes.body.data.studentFeeId.status, 'partially_paid');

    // Duplicate retry with same idempotencyKey returns existing receipt safely (200 replay, not double-charged)
    const replay = await http.post('/api/payments', {
      as: w.ownerA,
      body: {
        studentId: String(stuA1._id),
        studentFeeId: fee1._id,
        amountMinor: 20000,
        paymentMethod: 'cash',
        idempotencyKey: 'idem-cash-1',
      },
    });
    assert.equal(replay.status, 200);
    assert.equal(replay.body.data.idempotentReplay, true);
    assert.equal(replay.body.data.receiptNumber, payRes.body.data.receiptNumber);

    // Attempting overpayment > remaining 10000 rejected (409)
    const overpay = await http.post('/api/payments', {
      as: w.ownerA,
      body: {
        studentId: String(stuA1._id),
        studentFeeId: fee1._id,
        amountMinor: 12000,
        paymentMethod: 'cash',
      },
    });
    assert.equal(overpay.status, 409);

    // Assigning fee2 payment against stuA1 (cross-student mismatch) rejected (400)
    const crossStu = await http.post('/api/payments', {
      as: w.ownerA,
      body: {
        studentId: String(stuA1._id),
        studentFeeId: fee2._id,
        amountMinor: 5000,
        paymentMethod: 'cash',
      },
    });
    assert.equal(crossStu.status, 400);
  });

  it('requires reference for bank/cheque/UPI, places them in pending_verification without crediting balance early, and supports filters', async () => {
    // Bank transfer missing referenceNumber rejected (400)
    const missingRef = await http.post('/api/payments', {
      as: w.adminA1,
      body: {
        studentId: String(stuA2._id),
        studentFeeId: fee2._id,
        amountMinor: 15000,
        paymentMethod: 'bank_transfer',
      },
    });
    assert.equal(missingRef.status, 400);

    // Valid bank transfer -> status = 'pending_verification', studentFee outstanding STILL 30000!
    const bankRes = await http.post('/api/payments', {
      as: w.adminA1,
      body: {
        studentId: String(stuA2._id),
        studentFeeId: fee2._id,
        amountMinor: 15000,
        paymentMethod: 'bank_transfer',
        referenceNumber: 'UTR-9988776655',
      },
    });
    assert.equal(bankRes.status, 201);
    assert.equal(bankRes.body.data.status, 'pending_verification');
    assert.equal(bankRes.body.data.studentFeeId.paidAmountMinor, 0);
    assert.equal(bankRes.body.data.studentFeeId.outstandingAmountMinor, 30000);

    const searchByRef = await http.get('/api/payments?search=998877&paymentMethod=bank_transfer', { as: w.adminA1 });
    assert.equal(searchByRef.status, 200);
    assert.equal(searchByRef.body.data.items.length, 1);
    assert.equal(searchByRef.body.data.items[0].referenceNumber, 'UTR-9988776655');
  });
});
