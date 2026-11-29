// tests/api/fees.installments.test.js
// Module 36 Sprint 5 — Installment Schedule Replacement, Overdue & Upcoming Queries & Due Date Sync.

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
const Student = src('models/Student');
const StudentFee = src('models/StudentFee');

let http;
let w;
let sessionA;
let stuA1;
let studentFeeId;

describe('Module 36 Sprint 5 — Installment Management APIs', () => {
  before(async () => {
    await db.connect();
    await db.syncIndexes(AcademicSession, FeeInstallment, FeeStructure, Student, StudentFee);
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
    stuA1 = await f.createStudent(w.A._id, w.a1._id, { admissionNumber: 'INS-01' });

    const sRes = await http.post('/api/fees/structures', {
      as: w.ownerA,
      body: {
        academicSessionId: String(sessionA._id),
        name: 'Base 20K Structure',
        structureCode: 'BASE-20K',
        components: [{ componentType: 'tuition', label: 'Tuition', amountMinor: 20000 }],
        status: 'active',
      },
    });
    const assignRes = await http.post('/api/fees/assignments', {
      as: w.ownerA,
      body: { feeStructureId: sRes.body.data._id, studentId: String(stuA1._id) },
    });
    studentFeeId = assignRes.body.data._id;
  });

  it('replaces schedule validating totals, surfaces overdue & upcoming installments, and syncs due date changes', async () => {
    const yesterday = new Date(Date.now() - 2 * 24 * 60 * 60 * 1000).toISOString();
    const inFiveDays = new Date(Date.now() + 5 * 24 * 60 * 60 * 1000).toISOString();
    const inSixtyDays = new Date(Date.now() + 60 * 24 * 60 * 60 * 1000).toISOString();

    // Total mismatch rejected (400)
    const badRes = await http.put(`/api/fees/student-fees/${studentFeeId}/installments`, {
      as: w.ownerA,
      body: {
        installments: [
          { label: 'Term 1', amountMinor: 10000, dueDate: yesterday },
          { label: 'Term 2', amountMinor: 5000, dueDate: inFiveDays },
        ],
      },
    });
    assert.equal(badRes.status, 400);

    // Valid custom 3-part schedule totaling 20000
    const putRes = await http.put(`/api/fees/student-fees/${studentFeeId}/installments`, {
      as: w.ownerA,
      body: {
        installments: [
          { label: 'Overdue Tranche', amountMinor: 8000, dueDate: yesterday },
          { label: 'Upcoming Tranche', amountMinor: 7000, dueDate: inFiveDays },
          { label: 'Far Future Tranche', amountMinor: 5000, dueDate: inSixtyDays },
        ],
      },
    });
    assert.equal(putRes.status, 200);
    assert.equal(putRes.body.data.installments.length, 3);
    assert.equal(putRes.body.data.installments[0].status, 'overdue');

    // Overdue query shows 1
    const overdueRes = await http.get('/api/fees/installments/overdue', { as: w.adminA1 });
    assert.equal(overdueRes.status, 200);
    assert.equal(overdueRes.body.data.items.length, 1);
    assert.equal(overdueRes.body.data.items[0].amountMinor, 8000);

    // Upcoming within 15 days shows 1 (excludes Far Future 60d)
    const upcomingRes = await http.get('/api/fees/installments/upcoming?days=15', { as: w.adminA1 });
    assert.equal(upcomingRes.status, 200);
    assert.equal(upcomingRes.body.data.items.length, 1);
    assert.equal(upcomingRes.body.data.items[0].amountMinor, 7000);

    // Parent Fee status transitioned automatically to overdue because an installment is overdue
    const feeDetail = await http.get(`/api/fees/student-fees/${studentFeeId}`, { as: w.ownerA });
    assert.equal(feeDetail.body.data.status, 'overdue');

    // Moving the overdue dueDate to inFiveDays heals overdue status back to pending!
    const instId = overdueRes.body.data.items[0]._id;
    const moveRes = await http.patch(`/api/fees/installments/${instId}/due-date`, {
      as: w.ownerA,
      body: { dueDate: inFiveDays },
    });
    assert.equal(moveRes.status, 200);
    assert.equal(moveRes.body.data.status, 'pending');

    const feeAfterHeal = await http.get(`/api/fees/student-fees/${studentFeeId}`, { as: w.ownerA });
    assert.equal(feeAfterHeal.body.data.status, 'pending');
  });
});
