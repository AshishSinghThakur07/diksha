// Module 17 / Security Tests — RBAC, Multi-Tenant Isolation, Branch Scope & Status Gate, Tutor Ownership, Parent/Student Privacy & Mass Assignment.

const { test, before, after, beforeEach, describe } = require('node:test');
const assert = require('node:assert/strict');
const db = require('../helpers/db');
const api = require('../helpers/api');
const { build } = require('../helpers/world');
const {
  Branch,
  User,
  createStudent,
  createTutor,
  createTutorBranchAssignment,
  createParent,
  createGuardianLink,
} = require('../helpers/factories');
const { src } = require('../helpers/server');

const AttendanceSession = src('models/AttendanceSession');
const AttendanceEvent = src('models/AttendanceEvent');
const Batch = src('models/Batch');

let http;
let w;
let sec;

before(async () => {
  await db.connect();
  await db.syncIndexes(AttendanceSession, AttendanceEvent, Batch, Branch);
  http = await api.start();
});

after(async () => {
  await http.stop();
  await db.disconnect();
});

beforeEach(async () => {
  await db.clear();
  w = await build({ subscriptions: true });

  const sA1 = await createStudent(w.A._id, w.a1._id, { admissionNumber: 'SEC-A1' });
  const sA2 = await createStudent(w.A._id, w.a2._id, { admissionNumber: 'SEC-A2' });
  const sB1 = await createStudent(w.B._id, w.b1._id, { admissionNumber: 'SEC-B1' });

  await User.updateOne({ _id: w.studentA1._id }, { $set: { linkedStudentId: sA1._id } });
  const pA1 = await createParent(w.A._id, { linkedUserId: w.parentA1._id, firstName: 'Parent', lastName: 'A1' });
  await createGuardianLink(w.A._id, sA1._id, pA1._id, { relation: 'MOTHER', isPrimary: true });

  const tutorA1 = await createTutor(w.A._id, { linkedUserId: w.tutorA1._id });
  await createTutorBranchAssignment(w.A._id, tutorA1._id, w.a1._id, { status: 'active' });

  const batchA1 = await Batch.create({
    instituteId: w.A._id,
    branchId: w.a1._id,
    name: 'Branch A1 Batch',
    batchCode: 'BA1',
    students: [{ studentId: sA1._id }],
    tutors: [{ tutorId: tutorA1._id }],
    createdBy: w.ownerA._id,
  });

  const batchA2 = await Batch.create({
    instituteId: w.A._id,
    branchId: w.a2._id,
    name: 'Branch A2 Batch',
    batchCode: 'BA2',
    students: [{ studentId: sA2._id }],
    createdBy: w.ownerA._id,
  });

  const batchB1 = await Batch.create({
    instituteId: w.B._id,
    branchId: w.b1._id,
    name: 'Tenant B Batch',
    batchCode: 'BB1',
    students: [{ studentId: sB1._id }],
    createdBy: w.ownerB._id,
  });

  const sessA1 = await AttendanceSession.create({
    instituteId: w.A._id,
    branchId: w.a1._id,
    batchId: batchA1._id,
    attendanceDate: new Date('2026-10-12T00:00:00.000Z'),
    dateKey: '2026-10-12',
    records: [{ studentId: sA1._id, status: 'present' }],
    createdBy: w.ownerA._id,
  });

  const sessA2 = await AttendanceSession.create({
    instituteId: w.A._id,
    branchId: w.a2._id,
    batchId: batchA2._id,
    attendanceDate: new Date('2026-10-12T00:00:00.000Z'),
    dateKey: '2026-10-12',
    records: [{ studentId: sA2._id, status: 'absent' }],
    createdBy: w.ownerA._id,
  });

  const sessB1 = await AttendanceSession.create({
    instituteId: w.B._id,
    branchId: w.b1._id,
    batchId: batchB1._id,
    attendanceDate: new Date('2026-10-12T00:00:00.000Z'),
    dateKey: '2026-10-12',
    records: [{ studentId: sB1._id, status: 'present' }],
    createdBy: w.ownerB._id,
  });

  sec = { sA1, sA2, sB1, pA1, tutorA1, batchA1, batchA2, batchB1, sessA1, sessA2, sessB1 };
});

describe('Module 17 — Security & Authorization Matrix', () => {
  test('1. Unauthenticated / bad JWT calls are 401 with Cache-Control: no-store across every endpoint', async () => {
    const endpoints = [
      ['get', '/api/attendance/teacher/me'],
      ['get', '/api/attendance/student/me'],
      ['get', '/api/attendance/parent/children'],
      ['get', '/api/attendance/analytics'],
      ['get', '/api/attendance/reports'],
      ['get', '/api/attendance/sessions'],
      ['get', `/api/attendance/sessions/${sec.sessA1._id}`],
      ['post', '/api/attendance/sessions'],
      ['patch', `/api/attendance/sessions/${sec.sessA1._id}`],
      ['delete', `/api/attendance/sessions/${sec.sessA1._id}`],
      ['post', `/api/attendance/sessions/${sec.sessA1._id}/records`],
    ];
    for (const [method, path] of endpoints) {
      const body = ['post', 'patch'].includes(method) ? {} : undefined;
      const anon = await http[method](path, { body });
      assert.equal(anon.status, 401, `anon ${method} ${path}`);
      assert.equal(anon.headers.get('cache-control'), 'no-store');
      const forged = await http[method](path, { body, cookies: { token: 'bad.jwt' } });
      assert.equal(forged.status, 401, `bad token ${method} ${path}`);
    }
  });

  test('2. SuperAdmin, Students, and Parents cannot access staff write/analytics/report endpoints (403)', async () => {
    for (const actor of ['superAdmin', 'studentA1', 'parentA1']) {
      assert.equal((await http.get('/api/attendance/sessions', { as: w[actor] })).status, 403, `${actor} list`);
      assert.equal((await http.get('/api/attendance/analytics', { as: w[actor] })).status, 403, `${actor} analytics`);
      assert.equal((await http.get('/api/attendance/reports', { as: w[actor] })).status, 403, `${actor} reports`);
      assert.equal(
        (await http.post('/api/attendance/sessions', { as: w[actor], body: { batchId: String(sec.batchA1._id), attendanceDate: '2026-10-14' } })).status,
        403,
        `${actor} create`
      );
      assert.equal(
        (await http.post(`/api/attendance/sessions/${sec.sessA1._id}/records`, { as: w[actor], body: { records: [{ studentId: String(sec.sA1._id), status: 'absent' }] } })).status,
        403,
        `${actor} bulk mark`
      );
      assert.equal((await http.delete(`/api/attendance/sessions/${sec.sessA1._id}`, { as: w[actor] })).status, 403, `${actor} delete`);
    }
  });

  test('3. Cross-tenant and cross-branch reads/writes return 404 and client-supplied ?instituteId is ignored', async () => {
    // Institute A cannot probe Institute B session or batch or student
    assert.equal((await http.get(`/api/attendance/sessions/${sec.sessB1._id}`, { as: w.ownerA })).status, 404);
    assert.equal((await http.get(`/api/attendance/batch/${sec.batchB1._id}`, { as: w.ownerA })).status, 404);
    assert.equal((await http.get(`/api/attendance/student/${sec.sB1._id}`, { as: w.ownerA })).status, 404);
    assert.equal((await http.patch(`/api/attendance/sessions/${sec.sessB1._id}`, { as: w.ownerA, body: { notes: 'x' } })).status, 404);

    // Forged ?instituteId=B still lists only Institute A data
    const listA = await http.get(`/api/attendance/sessions?instituteId=${w.B._id}`, { as: w.ownerA });
    assert.equal(listA.status, 200);
    assert.ok(listA.body.data.sessions.every((s) => s.instituteId === String(w.A._id)));

    // Branch admin A1 cannot see/modify Branch A2 session or student (404)
    assert.equal((await http.get(`/api/attendance/sessions/${sec.sessA2._id}`, { as: w.adminA1 })).status, 404);
    assert.equal((await http.get(`/api/attendance/batch/${sec.batchA2._id}`, { as: w.adminA1 })).status, 404);
    assert.equal((await http.get(`/api/attendance/student/${sec.sA2._id}`, { as: w.adminA1 })).status, 404);

    // Tutor cannot delete attendance session (403); Branch admin cannot delete foreign branch session (404)
    assert.equal((await http.delete(`/api/attendance/sessions/${sec.sessA1._id}`, { as: w.tutorA1 })).status, 403);
    assert.equal((await http.delete(`/api/attendance/sessions/${sec.sessA2._id}`, { as: w.adminA1 })).status, 404);
  });

  test('4. Branch status gate enforces suspended/archived blocks on attendance writes', async () => {
    await Branch.updateOne({ _id: w.a1._id }, { $set: { status: 'suspended' } }).byTenant(w.A._id);

    // Suspended branch blocks branch admin & tutor writes (403 BRANCH_SUSPENDED)
    const adminSuspended = await http.post(`/api/attendance/sessions/${sec.sessA1._id}/records`, {
      as: w.adminA1,
      body: { records: [{ studentId: String(sec.sA1._id), status: 'absent' }] },
    });
    assert.equal(adminSuspended.status, 403);
    assert.equal(adminSuspended.body.code, 'BRANCH_SUSPENDED');

    const tutorSuspended = await http.post(`/api/attendance/sessions/${sec.sessA1._id}/records`, {
      as: w.tutorA1,
      body: { records: [{ studentId: String(sec.sA1._id), status: 'absent' }] },
    });
    assert.equal(tutorSuspended.status, 403);
    assert.equal(tutorSuspended.body.code, 'BRANCH_SUSPENDED');

    // Institute admin can still write on suspended branch
    const ownerSuspended = await http.post(`/api/attendance/sessions/${sec.sessA1._id}/records`, {
      as: w.ownerA,
      body: { records: [{ studentId: String(sec.sA1._id), status: 'late' }] },
    });
    assert.equal(ownerSuspended.status, 200);

    // Archived branch blocks everyone including institute admin (403 BRANCH_ARCHIVED)
    await Branch.updateOne({ _id: w.a1._id }, { $set: { status: 'archived' } }).byTenant(w.A._id);
    const ownerArchived = await http.post(`/api/attendance/sessions/${sec.sessA1._id}/records`, {
      as: w.ownerA,
      body: { records: [{ studentId: String(sec.sA1._id), status: 'present' }] },
    });
    assert.equal(ownerArchived.status, 403);
    assert.equal(ownerArchived.body.code, 'BRANCH_ARCHIVED');
  });

  test('5. Tutor scope boundary blocks access to unassigned batches & students; Parent/Student privacy blocks sibling probing', async () => {
    // Unassigned batch & same-branch student on a1 -> 403 TUTOR_NOT_ASSIGNED_TO_BATCH; cross-branch sA2 -> 404
    const sA1Unassigned = await createStudent(w.A._id, w.a1._id, { admissionNumber: 'SEC-A1-UNASSIGNED' });
    const otherBatchA1 = await Batch.create({
      instituteId: w.A._id,
      branchId: w.a1._id,
      name: 'Unassigned A1',
      batchCode: 'UN-A1',
      students: [{ studentId: sA1Unassigned._id }],
      createdBy: w.ownerA._id,
    });
    const tutorDenied = await http.post('/api/attendance/sessions', {
      as: w.tutorA1,
      body: { batchId: String(otherBatchA1._id), attendanceDate: '2026-10-14' },
    });
    assert.equal(tutorDenied.status, 403);
    assert.equal(tutorDenied.body.code, 'TUTOR_NOT_ASSIGNED_TO_BATCH');

    const tutorStudentDenied = await http.get(`/api/attendance/student/${sA1Unassigned._id}`, { as: w.tutorA1 });
    assert.equal(tutorStudentDenied.status, 403);
    assert.equal(tutorStudentDenied.body.code, 'TUTOR_NOT_ASSIGNED_TO_BATCH');

    const tutorCrossBranchDenied = await http.get(`/api/attendance/student/${sec.sA2._id}`, { as: w.tutorA1 });
    assert.equal(tutorCrossBranchDenied.status, 404);

    // Parent probing unlinked child sA2 or cross-tenant child sB1 -> 404
    assert.equal((await http.get(`/api/attendance/parent/children?studentId=${sec.sA2._id}`, { as: w.parentA1 })).status, 404);
    assert.equal((await http.get(`/api/attendance/parent/children?studentId=${sec.sB1._id}`, { as: w.parentA1 })).status, 404);

    // Student passing another studentId in query only ever receives their own linked record (never sA2)
    const stuSelf = await http.get(`/api/attendance/student/me?studentId=${sec.sA2._id}`, { as: w.studentA1 });
    assert.equal(stuSelf.status, 200);
    assert.equal(stuSelf.body.data.student.id, String(sec.sA1._id));
    assert.ok(stuSelf.body.data.history.every((h) => h.sessionId === String(sec.sessA1._id)));
  });

  test('6. Mass-assignment keys are strictly rejected with 400 VALIDATION_ERROR', async () => {
    const res = await http.post('/api/attendance/sessions', {
      as: w.ownerA,
      body: {
        batchId: String(sec.batchA1._id),
        attendanceDate: '2026-10-15',
        instituteId: String(w.B._id),
        markedBy: String(w.ownerB._id),
      },
    });
    assert.equal(res.status, 400);
  });
});
