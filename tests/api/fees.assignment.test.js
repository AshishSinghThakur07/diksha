// tests/api/fees.assignment.test.js
// Module 36 Sprint 4 — Student Fee Assignment, Bulk Preview, Duplicate Guard & Frozen Snapshots.

const { describe, it, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const db = require('../helpers/db');
const api = require('../helpers/api');
const { build } = require('../helpers/world');
const f = require('../helpers/factories');
const { src } = require('../helpers/server');

const AcademicSession = src('models/AcademicSession');
const Batch = src('models/Batch');
const FeeInstallment = src('models/FeeInstallment');
const FeeStructure = src('models/FeeStructure');
const Student = src('models/Student');
const StudentFee = src('models/StudentFee');

let http;
let w;
let sessionA;
let stuA1;
let stuA2;
let stuBranchA2;
let batchA1;
let activeStructure;
let draftStructure;

describe('Module 36 Sprint 4 — Student Fee Assignment APIs', () => {
  before(async () => {
    await db.connect();
    await db.syncIndexes(AcademicSession, Batch, FeeInstallment, FeeStructure, Student, StudentFee);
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

    stuA1 = await f.createStudent(w.A._id, w.a1._id, { admissionNumber: 'FEE-A1' });
    stuA2 = await f.createStudent(w.A._id, w.a1._id, { admissionNumber: 'FEE-A2' });
    stuBranchA2 = await f.createStudent(w.A._id, w.a2._id, { admissionNumber: 'FEE-B2' });

    batchA1 = await Batch.create({
      instituteId: w.A._id,
      branchId: w.a1._id,
      name: 'NEET Alpha 2026',
      batchCode: 'N-36-A1',
      students: [{ studentId: stuA1._id }, { studentId: stuA2._id }],
      status: 'active',
    });

    const createActive = await http.post('/api/fees/structures', {
      as: w.ownerA,
      body: {
        academicSessionId: String(sessionA._id),
        name: 'Standard Cohort Fee',
        structureCode: 'STD-10K',
        components: [
          { componentType: 'tuition', label: 'Tuition Fee', amountMinor: 10000, isOptional: false },
          { componentType: 'laboratory', label: 'Lab Access', amountMinor: 2000, isOptional: true },
        ],
        installmentConfig: {
          enabled: true,
          installmentsCount: 3,
          intervalDays: 30,
          firstDueDate: '2026-10-01T00:00:00.000Z',
        },
        status: 'active',
      },
    });
    activeStructure = createActive.body.data;

    const createDraft = await http.post('/api/fees/structures', {
      as: w.ownerA,
      body: {
        academicSessionId: String(sessionA._id),
        name: 'Draft Only Fee',
        structureCode: 'DRF-01',
        components: [{ componentType: 'tuition', label: 'Tuition', amountMinor: 5000 }],
      },
    });
    draftStructure = createDraft.body.data;
  });

  it('assigns single student fee with frozen snapshot, exact remainder installment split & duplicate protection', async () => {
    // Draft structure rejected (409)
    const draftErr = await http.post('/api/fees/assignments', {
      as: w.ownerA,
      body: { feeStructureId: draftStructure._id, studentId: String(stuA1._id) },
    });
    assert.equal(draftErr.status, 409);

    // Valid assignment excluding optional lab component -> 10000 split into [3334, 3333, 3333]
    const assignRes = await http.post('/api/fees/assignments', {
      as: w.ownerA,
      body: {
        feeStructureId: activeStructure._id,
        studentId: String(stuA1._id),
        batchId: String(batchA1._id),
        includeOptionalComponents: false,
      },
    });
    assert.equal(assignRes.status, 201);
    const fee = assignRes.body.data;
    assert.equal(fee.originalAmountMinor, 10000);
    assert.equal(fee.payableAmountMinor, 10000);
    assert.equal(fee.outstandingAmountMinor, 10000);
    assert.equal(fee.installments.length, 3);
    assert.deepEqual(
      fee.installments.map((i) => i.amountMinor),
      [3334, 3333, 3333]
    );

    // Duplicate assignment returns 409
    const dupRes = await http.post('/api/fees/assignments', {
      as: w.ownerA,
      body: { feeStructureId: activeStructure._id, studentId: String(stuA1._id) },
    });
    assert.equal(dupRes.status, 409);

    // Editing FeeStructure later bumps version=2 & amount=99000, but stuA1 frozen ledger stays 10000!
    await http.patch(`/api/fees/structures/${activeStructure._id}`, {
      as: w.ownerA,
      body: {
        components: [{ componentType: 'tuition', label: 'Tuition Fee', amountMinor: 99000, isOptional: false }],
      },
    });

    const summaryRes = await http.get(`/api/fees/students/${stuA1._id}/summary`, { as: w.ownerA });
    assert.equal(summaryRes.status, 200);
    assert.equal(summaryRes.body.data.totals.originalAmountMinor, 10000);
    assert.equal(summaryRes.body.data.fees[0].feeSnapshot.version, 1);

    // Custom installment mismatch blocked cleanly (400)
    const badCustom = await http.post('/api/fees/assignments', {
      as: w.ownerA,
      body: {
        feeStructureId: activeStructure._id,
        studentId: String(stuA2._id),
        customInstallments: [
          { label: 'Part 1', amountMinor: 50000, dueDate: '2026-10-01T00:00:00.000Z' },
        ],
      },
    });
    assert.equal(badCustom.status, 400);
  });

  it('previews and executes bulk cohort assignment idempotently while enforcing branch isolation', async () => {
    // Pre-assign stuA1 first
    await http.post('/api/fees/assignments', {
      as: w.adminA1,
      body: { feeStructureId: activeStructure._id, studentId: String(stuA1._id) },
    });

    // Branch admin cannot assign to branch a2 student -> 404
    const crossBranch = await http.post('/api/fees/assignments', {
      as: w.adminA1,
      body: { feeStructureId: activeStructure._id, studentId: String(stuBranchA2._id) },
    });
    assert.equal(crossBranch.status, 404);

    // Bulk preview over batchA1 shows 1 eligible (stuA2) and 1 skipped (stuA1)
    const prev = await http.post('/api/fees/assignments/preview', {
      as: w.adminA1,
      body: {
        feeStructureId: activeStructure._id,
        batchId: String(batchA1._id),
        includeOptionalComponents: true,
      },
    });
    assert.equal(prev.status, 200);
    assert.equal(prev.body.data.eligibleCount, 1);
    assert.equal(prev.body.data.skippedCount, 1);
    assert.equal(prev.body.data.perStudentAmountMinor, 12000);

    // Bulk assign assigns stuA2 cleanly and skips stuA1
    const bulkRes = await http.post('/api/fees/assignments/bulk', {
      as: w.adminA1,
      body: {
        feeStructureId: activeStructure._id,
        batchId: String(batchA1._id),
        includeOptionalComponents: true,
      },
    });
    assert.equal(bulkRes.status, 201);
    assert.equal(bulkRes.body.data.assignedCount, 1);
    assert.equal(bulkRes.body.data.skippedCount, 1);

    // Re-running bulk assigns 0 cleanly
    const repeatBulk = await http.post('/api/fees/assignments/bulk', {
      as: w.adminA1,
      body: { feeStructureId: activeStructure._id, batchId: String(batchA1._id) },
    });
    assert.equal(repeatBulk.status, 201);
    assert.equal(repeatBulk.body.data.assignedCount, 0);
    assert.equal(repeatBulk.body.data.skippedCount, 2);

    // Cancel unpaid fee cleanly
    const feeId = bulkRes.body.data.assignedStudentFeeIds[0];
    const cancelRes = await http.post(`/api/fees/student-fees/${feeId}/cancel`, {
      as: w.adminA1,
      body: { reason: 'Student withdrew before term start' },
    });
    assert.equal(cancelRes.status, 200);
    assert.equal(cancelRes.body.data.status, 'cancelled');
  });
});
