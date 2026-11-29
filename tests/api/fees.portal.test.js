// tests/api/fees.portal.test.js
// Module 36 Sprint 8 — Student & Linked Guardian Fee Portal Access & Isolation Tests.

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
const Parent = src('models/Parent');
const Student = src('models/Student');
const StudentFee = src('models/StudentFee');
const StudentGuardian = src('models/StudentGuardian');
const User = src('models/User');

let http;
let w;
let sessionA;
let childStu;
let peerStu;

describe('Module 36 Sprint 8 — Student & Parent Self-Service Fee Dashboards', () => {
  before(async () => {
    await db.connect();
    await db.syncIndexes(
      AcademicSession,
      FeeAdjustment,
      FeeInstallment,
      FeeStructure,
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

    childStu = await f.createStudent(w.A._id, w.a1._id, { firstName: 'Kabir', lastName: 'Nair', admissionNumber: 'PRT-01' });
    peerStu = await f.createStudent(w.A._id, w.a1._id, { firstName: 'Riya', lastName: 'Sen', admissionNumber: 'PRT-02' });

    await User.updateOne({ _id: w.studentA1._id }, { $set: { linkedStudentId: childStu._id } });
    const parentProfile = await f.createParent(w.A._id, { firstName: 'Arvind', lastName: 'Nair', phone: '9876511122' });
    await f.createGuardianLink(w.A._id, childStu._id, parentProfile._id, { relationshipType: 'FATHER', isPrimary: true });
    await http.post(`/api/parents/${parentProfile._id}/account-link`, {
      as: w.ownerA,
      body: { userId: String(w.parentA1._id) },
    });

    const pastDue = new Date(Date.now() - 3 * 24 * 60 * 60 * 1000).toISOString();
    const sRes = await http.post('/api/fees/structures', {
      as: w.ownerA,
      body: {
        academicSessionId: String(sessionA._id),
        name: 'Annual Program Fee',
        structureCode: 'PRT-25K',
        components: [{ componentType: 'tuition', label: 'Tuition Fee', amountMinor: 25000 }],
        installmentConfig: {
          enabled: true,
          installmentsCount: 2,
          intervalDays: 45,
          firstDueDate: pastDue,
        },
        status: 'active',
      },
    });

    await http.post('/api/fees/assignments', {
      as: w.ownerA,
      body: { feeStructureId: sRes.body.data._id, studentId: String(childStu._id), notes: 'INTERNAL ADMIN NOTE' },
    });
    await http.post('/api/fees/assignments', {
      as: w.ownerA,
      body: { feeStructureId: sRes.body.data._id, studentId: String(peerStu._id) },
    });
  });

  it('serves student own fee summary cleanly and denies admin endpoints', async () => {
    const me = await http.get('/api/fees/me', { as: w.studentA1 });
    assert.equal(me.status, 200);
    assert.equal(me.body.data.viewerTier, 'student');
    assert.equal(me.body.data.totals.originalAmountMinor, 25000);
    assert.equal(me.body.data.totals.outstandingAmountMinor, 25000);
    assert.equal(me.body.data.overdueInstallments.length, 1);
    assert.equal(me.body.data.upcomingInstallments.length, 1);
    assert.equal(me.body.data.fees[0].notes, undefined);

    assert.equal((await http.get('/api/fees/student-fees', { as: w.studentA1 })).status, 403);
    assert.equal((await http.get(`/api/fees/students/${peerStu._id}/summary`, { as: w.studentA1 })).status, 403);
    assert.equal((await http.get(`/api/fees/children/${childStu._id}`, { as: w.studentA1 })).status, 403);
  });

  it('serves parent only linked child fees and blocks unlinked peer students with 404', async () => {
    const childRes = await http.get(`/api/fees/children/${childStu._id}`, { as: w.parentA1 });
    assert.equal(childRes.status, 200);
    assert.equal(childRes.body.data.viewerTier, 'parent');
    assert.equal(childRes.body.data.totals.payableAmountMinor, 25000);
    assert.equal(childRes.body.data.fees[0].notes, undefined);

    const peerRes = await http.get(`/api/fees/children/${peerStu._id}`, { as: w.parentA1 });
    assert.equal(peerRes.status, 404);
    assert.equal((await http.get('/api/fees/me', { as: w.parentA1 })).status, 403);
  });
});
