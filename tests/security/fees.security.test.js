// tests/security/fees.security.test.js
// Module 36 Sprint 9 — Cross-Tenant IDOR, RBAC, Guardian Revocation, Mass Assignment, Fee Toggle & Module 37 Integration Boundary.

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
const Institute = src('models/Institute');
const Parent = src('models/Parent');
const Student = src('models/Student');
const StudentFee = src('models/StudentFee');
const StudentGuardian = src('models/StudentGuardian');
const User = src('models/User');
const integrationSvc = src('services/fees/feePaymentIntegration.service');
const { runOverdueLateFeeSweep } = src('jobs/feeLateFeeScheduler');

let http;
let w;
let sessionA;
let stuA1;
let parentProfile;
let guardianLink;
let structureId;
let studentFeeId;
let installmentIds;

describe('Module 36 Sprint 9 — Fee Security, Tenant Isolation & Module 37 Integration Boundary', () => {
  before(async () => {
    await db.connect();
    await db.syncIndexes(
      AcademicSession,
      FeeAdjustment,
      FeeInstallment,
      FeeStructure,
      Institute,
      Parent,
      Student,
      StudentFee,
      StudentGuardian,
      User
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
    stuA1 = await f.createStudent(w.A._id, w.a1._id, { admissionNumber: 'SEC-36-1' });
    await User.updateOne({ _id: w.studentA1._id }, { $set: { linkedStudentId: stuA1._id } });

    parentProfile = await f.createParent(w.A._id, { firstName: 'Suresh', lastName: 'Menon', phone: '9876540011' });
    guardianLink = await f.createGuardianLink(w.A._id, stuA1._id, parentProfile._id, { relationshipType: 'FATHER', isPrimary: true });
    await http.post(`/api/parents/${parentProfile._id}/account-link`, {
      as: w.ownerA,
      body: { userId: String(w.parentA1._id) },
    });

    const pastDue = new Date(Date.now() - 10 * 24 * 60 * 60 * 1000).toISOString();
    const sRes = await http.post('/api/fees/structures', {
      as: w.ownerA,
      body: {
        academicSessionId: String(sessionA._id),
        name: 'Security Audited Fee',
        structureCode: 'SEC-30K',
        components: [{ componentType: 'tuition', label: 'Tuition Fee', amountMinor: 30000 }],
        installmentConfig: {
          enabled: true,
          installmentsCount: 2,
          intervalDays: 30,
          firstDueDate: pastDue,
          lateFeePolicy: { enabled: true, feeType: 'fixed', amountMinor: 1500, graceDays: 2 },
        },
        status: 'active',
      },
    });
    structureId = sRes.body.data._id;

    const aRes = await http.post('/api/fees/assignments', {
      as: w.ownerA,
      body: { feeStructureId: structureId, studentId: String(stuA1._id) },
    });
    studentFeeId = aRes.body.data._id;
    installmentIds = aRes.body.data.installments.map((i) => i._id);
  });

  it('blocks cross-tenant IDOR, guardian unlinking, mass-assignment spoofing, and disabled-fees institutes', async () => {
    // Institute B owner sees 404 across every Institute A fee resource
    assert.equal((await http.get(`/api/fees/structures/${structureId}`, { as: w.ownerB })).status, 404);
    assert.equal((await http.get(`/api/fees/student-fees/${studentFeeId}`, { as: w.ownerB })).status, 404);
    assert.equal((await http.get(`/api/fees/students/${stuA1._id}/summary`, { as: w.ownerB })).status, 404);

    // Tutor & SuperAdmin denied on every fee path (403)
    for (const actor of [w.tutorA1, w.superAdmin]) {
      assert.equal((await http.get('/api/fees/structures', { as: actor })).status, 403);
      assert.equal((await http.get('/api/fees/student-fees', { as: actor })).status, 403);
      assert.equal((await http.get('/api/fees/installments', { as: actor })).status, 403);
      assert.equal((await http.get('/api/fees/adjustments', { as: actor })).status, 403);
      assert.equal((await http.get('/api/fees/me', { as: actor })).status, 403);
    }

    // Mass-assignment protection rejects raw payableAmountMinor / paidAmountMinor fields -> 400
    const spoofFee = await http.post('/api/fees/assignments', {
      as: w.ownerA,
      body: {
        feeStructureId: structureId,
        studentId: String(stuA1._id),
        payableAmountMinor: 1,
      },
    });
    assert.equal(spoofFee.status, 400);

    const spoofPatch = await http.patch(`/api/fees/student-fees/${studentFeeId}`, {
      as: w.ownerA,
      body: { paidAmountMinor: 30000 },
    });
    assert.equal(spoofPatch.status, 400);

    // Parent unlink immediately revokes child fee portal visibility (404)
    assert.equal((await http.get(`/api/fees/children/${stuA1._id}`, { as: w.parentA1 })).status, 200);
    await http.post(`/api/students/${stuA1._id}/guardians/${guardianLink._id}/unlink`, {
      as: w.ownerA,
      body: {},
    });
    assert.equal((await http.get(`/api/fees/children/${stuA1._id}`, { as: w.parentA1 })).status, 404);

    // Disabling Institute.settings.feesEnabled cleanly enforces 403
    await Institute.updateOne({ _id: w.A._id }, { $set: { 'settings.feesEnabled': false } });
    assert.equal((await http.get('/api/fees/structures', { as: w.ownerA })).status, 403);
    assert.equal((await http.get('/api/fees/me', { as: w.studentA1 })).status, 403);
  });

  it('maintains reconciliation invariants across scheduler late fees and Module 37 payment allocation / reversal boundaries', async () => {
    // Scheduler marks overdue + applies 1500 late fee deterministically once
    const sweep1 = await runOverdueLateFeeSweep();
    assert.equal(sweep1.lateFeesApplied, 1);
    const sweep2 = await runOverdueLateFeeSweep();
    assert.equal(sweep2.lateFeesApplied, 0);

    // Total payable = 30000 + 1500 = 31500 (inst1 = 15000+1500 = 16500, inst2 = 15000)
    // Module 37 over-allocation rejected cleanly (409)
    await assert.rejects(
      () =>
        integrationSvc.applyVerifiedPaymentAllocationsToFee({
          instituteId: w.A._id,
          studentFeeId,
          allocations: [{ installmentId: installmentIds[0], amountMinor: 20000 }],
        }),
      (err) => err.statusCode === 409
    );

    // Partial payment of 10000 against installment 1 -> studentFee paid=10000, outstanding=21500
    const partialFee = await integrationSvc.applyVerifiedPaymentAllocationsToFee({
      instituteId: w.A._id,
      studentFeeId,
      allocations: [{ installmentId: installmentIds[0], amountMinor: 10000 }],
      actorUserId: w.ownerA._id,
    });
    assert.equal(partialFee.paidAmountMinor, 10000);
    assert.equal(partialFee.outstandingAmountMinor, 21500);

    // Remaining payment settles installment 1 & 2 completely -> status = 'paid'
    const settledFee = await integrationSvc.applyVerifiedPaymentAllocationsToFee({
      instituteId: w.A._id,
      studentFeeId,
      allocations: [
        { installmentId: installmentIds[0], amountMinor: 6500 },
        { installmentId: installmentIds[1], amountMinor: 15000 },
      ],
      actorUserId: w.ownerA._id,
    });
    assert.equal(settledFee.paidAmountMinor, 31500);
    assert.equal(settledFee.outstandingAmountMinor, 0);
    assert.equal(settledFee.status, 'paid');

    const reconAfterPay = await integrationSvc.getFeeReconciliationState({
      instituteId: w.A._id,
      studentFeeId,
    });
    assert.equal(reconAfterPay.isConsistent, true);

    // Payment reversal of 15000 on installment 2 restores pending/partially_paid balance cleanly
    const reversedFee = await integrationSvc.reversePaymentAllocationsFromFee({
      instituteId: w.A._id,
      studentFeeId,
      allocations: [{ installmentId: installmentIds[1], amountMinor: 15000 }],
      actorUserId: w.ownerA._id,
    });
    assert.equal(reversedFee.paidAmountMinor, 16500);
    assert.equal(reversedFee.outstandingAmountMinor, 15000);
    assert.equal(reversedFee.status, 'partially_paid');

    const reconAfterRev = await integrationSvc.getFeeReconciliationState({
      instituteId: w.A._id,
      studentFeeId,
    });
    assert.equal(reconAfterRev.isConsistent, true);
  });
});
