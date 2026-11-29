// tests/api/fees.integration.test.js
// Module 36 Sprint 10 — End-to-End Multi-Student Lifecycle, Snapshot Isolation & Ledger Reconciliation.

const { describe, it, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const db = require('../helpers/db');
const api = require('../helpers/api');
const { build } = require('../helpers/world');
const f = require('../helpers/factories');
const { src } = require('../helpers/server');

const AcademicSession = src('models/AcademicSession');
const Batch = src('models/Batch');
const FeeAdjustment = src('models/FeeAdjustment');
const FeeInstallment = src('models/FeeInstallment');
const FeeStructure = src('models/FeeStructure');
const Student = src('models/Student');
const StudentFee = src('models/StudentFee');
const integrationSvc = src('services/fees/feePaymentIntegration.service');

let http;
let w;
let sessionA;
let students;
let batchA1;

describe('Module 36 Sprint 10 — End-to-End Fee Lifecycle & Reconciliation Integration', () => {
  before(async () => {
    await db.connect();
    await db.syncIndexes(AcademicSession, Batch, FeeAdjustment, FeeInstallment, FeeStructure, Student, StudentFee);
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

    students = await Promise.all([
      f.createStudent(w.A._id, w.a1._id, { admissionNumber: 'INT-01' }),
      f.createStudent(w.A._id, w.a1._id, { admissionNumber: 'INT-02' }),
      f.createStudent(w.A._id, w.a1._id, { admissionNumber: 'INT-03' }),
    ]);

    batchA1 = await Batch.create({
      instituteId: w.A._id,
      branchId: w.a1._id,
      name: 'Foundation Cohort',
      batchCode: 'FND-36',
      students: students.map((s) => ({ studentId: s._id })),
      status: 'active',
    });
  });

  it('reconciles cohort balances across bulk assign, structure versioning, concession approval, late fees, waivers & Module 37 boundary', async () => {
    const pastDue = new Date(Date.now() - 8 * 24 * 60 * 60 * 1000).toISOString();
    const sRes = await http.post('/api/fees/structures', {
      as: w.ownerA,
      body: {
        academicSessionId: String(sessionA._id),
        name: 'Comprehensive Coaching Plan',
        structureCode: 'CMP-100K',
        components: [
          { componentType: 'admission', label: 'Admission', amountMinor: 10000 },
          { componentType: 'tuition', label: 'Tuition', amountMinor: 90000 },
          { componentType: 'transport', label: 'Bus', amountMinor: 20000, isOptional: true },
        ],
        installmentConfig: {
          enabled: true,
          installmentsCount: 3,
          intervalDays: 30,
          firstDueDate: pastDue,
          lateFeePolicy: { enabled: true, feeType: 'fixed', amountMinor: 3000, graceDays: 2 },
        },
        status: 'active',
      },
    });
    const structureId = sRes.body.data._id;

    // 1. Bulk preview & assign mandatory 100000 minor across 3 students -> 300000 cohort total
    const preview = await http.post('/api/fees/assignments/preview', {
      as: w.ownerA,
      body: { feeStructureId: structureId, batchId: String(batchA1._id) },
    });
    assert.equal(preview.body.data.eligibleCount, 3);
    assert.equal(preview.body.data.totalNewObligationMinor, 300000);

    const assigned = await http.post('/api/fees/assignments/bulk', {
      as: w.ownerA,
      body: { feeStructureId: structureId, batchId: String(batchA1._id) },
    });
    assert.equal(assigned.body.data.assignedCount, 3);

    // 2. Edit FeeStructure to 150000 -> existing 3 obligations stay pinned at 100000
    await http.patch(`/api/fees/structures/${structureId}`, {
      as: w.ownerA,
      body: { components: [{ componentType: 'tuition', label: 'Updated Tuition', amountMinor: 150000 }] },
    });

    const feeIds = assigned.body.data.assignedStudentFeeIds;
    // 3. Apply 20% concession (20000) to student 0
    const reqC = await http.post(`/api/fees/student-fees/${feeIds[0]}/concessions`, {
      as: w.adminA1,
      body: { adjustmentType: 'concession_percentage', percentage: 20, reason: 'Entrance rank discount' },
    });
    await http.post(`/api/fees/adjustments/${reqC.body.data._id}/approve`, { as: w.ownerA, body: {} });

    // 4. Trigger batch late fees -> applies 3000 to installment #1 of all 3 fees (9000 total penalty)
    const lateBatch = await http.post('/api/fees/installments/evaluate-late-fees', { as: w.ownerA, body: {} });
    assert.equal(lateBatch.body.data.appliedCount, 3);
    assert.equal(lateBatch.body.data.totalPenaltyMinor, 9000);

    // 5. Waive 1000 penalty on fee 1 installment #1
    const fee1Detail = await http.get(`/api/fees/student-fees/${feeIds[1]}`, { as: w.ownerA });
    await http.post(`/api/fees/installments/${fee1Detail.body.data.installments[0]._id}/waive-late-fee`, {
      as: w.ownerA,
      body: { amountMinor: 1000, reason: 'Partial goodwill waiver' },
    });

    // 6. Simulate Module 37 full installment payment on fee 2 installment #1
    const fee2Detail = await http.get(`/api/fees/student-fees/${feeIds[2]}`, { as: w.ownerA });
    const inst2First = fee2Detail.body.data.installments[0];
    await integrationSvc.applyVerifiedPaymentAllocationsToFee({
      instituteId: w.A._id,
      studentFeeId: feeIds[2],
      allocations: [{ installmentId: inst2First._id, amountMinor: inst2First.outstandingAmountMinor }],
      actorUserId: w.ownerA._id,
    });

    // Independent cohort balance check:
    // fee0: 100000 - 20000 + 3000 - 0 paid = 83000
    // fee1: 100000 - 0 + 2000 - 0 paid = 102000
    // fee2: 100000 - 0 + 3000 - 36334 paid (inst1 = 33334 + 3000 penalty) = 66666
    const allFees = await http.get('/api/fees/student-fees', { as: w.ownerA });
    const byId = Object.fromEntries(allFees.body.data.items.map((fDoc) => [String(fDoc._id), fDoc]));

    assert.equal(byId[feeIds[0]].outstandingAmountMinor, 83000);
    assert.equal(byId[feeIds[1]].outstandingAmountMinor, 102000);
    assert.equal(byId[feeIds[2]].outstandingAmountMinor, 66666);

    for (const fId of feeIds) {
      const recon = await integrationSvc.getFeeReconciliationState({ instituteId: w.A._id, studentFeeId: fId });
      assert.equal(recon.isConsistent, true, `Fee ${fId} failed reconciliation`);
    }
  });
});
