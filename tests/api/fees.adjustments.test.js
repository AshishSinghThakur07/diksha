// tests/api/fees.adjustments.test.js
// Module 36 Sprint 6 — Concessions, Maker-Checker Approvals, Idempotent Late Fees & Penalty Waivers.

const { describe, it, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const db = require('../helpers/db');
const api = require('../helpers/api');
const { build } = require('../helpers/world');
const f = require('../helpers/factories');
const { src } = require('../helpers/server');

const AcademicSession = src('models/AcademicSession');
const FeeAdjustment = src('models/FeeAdjustment');
const FeeInstallment = src('models/FeeInstallment');
const FeeStructure = src('models/FeeStructure');
const Student = src('models/Student');
const StudentFee = src('models/StudentFee');

let http;
let w;
let sessionA;
let stuA1;
let studentFeeId;
let firstInstallmentId;

describe('Module 36 Sprint 6 — Concessions, Late Fees & Waivers', () => {
  before(async () => {
    await db.connect();
    await db.syncIndexes(AcademicSession, FeeAdjustment, FeeInstallment, FeeStructure, Student, StudentFee);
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
    stuA1 = await f.createStudent(w.A._id, w.a1._id, { admissionNumber: 'ADJ-01' });

    const tenDaysAgo = new Date(Date.now() - 10 * 24 * 60 * 60 * 1000).toISOString();
    const sRes = await http.post('/api/fees/structures', {
      as: w.ownerA,
      body: {
        academicSessionId: String(sessionA._id),
        name: 'Concession & Penalty Fee',
        structureCode: 'ADJ-40K',
        components: [{ componentType: 'tuition', label: 'Tuition Fee', amountMinor: 40000 }],
        installmentConfig: {
          enabled: true,
          installmentsCount: 2,
          intervalDays: 40,
          firstDueDate: tenDaysAgo,
          lateFeePolicy: { enabled: true, feeType: 'fixed', amountMinor: 2500, graceDays: 3 },
        },
        status: 'active',
      },
    });

    const assignRes = await http.post('/api/fees/assignments', {
      as: w.ownerA,
      body: { feeStructureId: sRes.body.data._id, studentId: String(stuA1._id) },
    });
    studentFeeId = assignRes.body.data._id;
    firstInstallmentId = assignRes.body.data.installments[0]._id;
  });

  it('enforces maker-checker concession approvals, preserves originalAmountMinor, and blocks over-discounting', async () => {
    // Concession exceeding 40000 rejected (400)
    const tooHigh = await http.post(`/api/fees/student-fees/${studentFeeId}/concessions`, {
      as: w.adminA1,
      body: { adjustmentType: 'concession_fixed', amountMinor: 45000, reason: 'Excess request' },
    });
    assert.equal(tooHigh.status, 400);

    // Branch Admin requests 25% merit scholarship -> 10000 minor pending
    const reqRes = await http.post(`/api/fees/student-fees/${studentFeeId}/concessions`, {
      as: w.adminA1,
      body: { adjustmentType: 'concession_percentage', percentage: 25, reason: 'Merit Top 5%' },
    });
    assert.equal(reqRes.status, 201);
    const adjId = reqRes.body.data._id;
    assert.equal(reqRes.body.data.approvalStatus, 'pending');
    assert.equal(reqRes.body.data.amountMinor, 10000);

    // Branch Admin CANNOT self-approve (403)
    const selfApprove = await http.post(`/api/fees/adjustments/${adjId}/approve`, {
      as: w.adminA1,
      body: {},
    });
    assert.equal(selfApprove.status, 403);

    // Owner approves concurrently -> one succeeds (200), one conflicts (409), concession applied ONCE!
    const [r1, r2] = await Promise.all([
      http.post(`/api/fees/adjustments/${adjId}/approve`, { as: w.ownerA, body: {} }),
      http.post(`/api/fees/adjustments/${adjId}/approve`, { as: w.ownerA, body: {} }),
    ]);
    const statuses = [r1.status, r2.status].sort();
    assert.deepEqual(statuses, [200, 409]);

    const afterFee = await http.get(`/api/fees/student-fees/${studentFeeId}`, { as: w.ownerA });
    assert.equal(afterFee.body.data.originalAmountMinor, 40000);
    assert.equal(afterFee.body.data.concessionAmountMinor, 10000);
    assert.equal(afterFee.body.data.payableAmountMinor, 30000);
    assert.equal(afterFee.body.data.installments[0].amountMinor, 20000);
    assert.equal(afterFee.body.data.installments[1].amountMinor, 10000);

    // Request another fixed discount & test rejection keeps balance untouched
    const req2 = await http.post(`/api/fees/student-fees/${studentFeeId}/concessions`, {
      as: w.adminA1,
      body: { adjustmentType: 'discount', amountMinor: 5000, reason: 'Extra request' },
    });
    const rejRes = await http.post(`/api/fees/adjustments/${req2.body.data._id}/reject`, {
      as: w.ownerA,
      body: { reason: 'Not eligible under dual scheme' },
    });
    assert.equal(rejRes.status, 200);
    assert.equal(rejRes.body.data.approvalStatus, 'rejected');

    const feeVerify = await http.get(`/api/fees/student-fees/${studentFeeId}`, { as: w.ownerA });
    assert.equal(feeVerify.body.data.concessionAmountMinor, 10000);
  });

  it('applies late fees deterministically & idempotently and supports partial/full waivers', async () => {
    // Evaluate late fee concurrently 3 times -> penalty 2500 applied EXACTLY ONCE!
    const [e1, e2, e3] = await Promise.all([
      http.post(`/api/fees/installments/${firstInstallmentId}/evaluate-late-fee`, { as: w.adminA1, body: {} }),
      http.post(`/api/fees/installments/${firstInstallmentId}/evaluate-late-fee`, { as: w.adminA1, body: {} }),
      http.post('/api/fees/installments/evaluate-late-fees', { as: w.ownerA, body: {} }),
    ]);

    const appliedFlags = [e1.body.data.applied, e2.body.data.applied, e3.body.data.appliedCount > 0];
    assert.equal(appliedFlags.filter(Boolean).length, 1);

    const afterLate = await http.get(`/api/fees/student-fees/${studentFeeId}`, { as: w.ownerA });
    assert.equal(afterLate.body.data.penaltyAmountMinor, 2500);
    assert.equal(afterLate.body.data.payableAmountMinor, 42500);
    assert.equal(afterLate.body.data.status, 'overdue');

    // Waiving more than 2500 rejected (400)
    const overWaive = await http.post(`/api/fees/installments/${firstInstallmentId}/waive-late-fee`, {
      as: w.ownerA,
      body: { amountMinor: 3000, reason: 'Too much waiver' },
    });
    assert.equal(overWaive.status, 400);

    // Partial waiver 1000 leaves net penalty 1500
    const waiveRes = await http.post(`/api/fees/installments/${firstInstallmentId}/waive-late-fee`, {
      as: w.adminA1,
      body: { amountMinor: 1000, reason: 'Medical delay hardship relief' },
    });
    assert.equal(waiveRes.status, 200);
    assert.equal(waiveRes.body.data.studentFee.waivedPenaltyMinor, 1000);
    assert.equal(waiveRes.body.data.studentFee.payableAmountMinor, 41500);

    const historyRes = await http.get(`/api/fees/student-fees/${studentFeeId}/adjustments`, { as: w.ownerA });
    assert.equal(historyRes.status, 200);
    assert.equal(historyRes.body.data.items.length, 2); // 1 late_fee + 1 late_fee_waiver
  });
});
