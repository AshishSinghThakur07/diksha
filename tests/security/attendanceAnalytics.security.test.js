// Module 18 / Security Tests — RBAC, Multi-Tenant Isolation, Branch Boundaries, Tutor & Student/Parent Privacy Matrix.

const { test, before, after, beforeEach, describe } = require('node:test');
const assert = require('node:assert/strict');
const db = require('../helpers/db');
const api = require('../helpers/api');
const { build } = require('../helpers/world');
const {
  User,
  createStudent,
  createAcademicSession,
  createTutor,
  createTutorBranchAssignment,
  createParent,
  createGuardianLink,
} = require('../helpers/factories');
const { src } = require('../helpers/server');

const AttendanceSession = src('models/AttendanceSession');
const Batch = src('models/Batch');
const Subject = src('models/Subject');

let http;
let w;
let sec;

before(async () => {
  await db.connect();
  await db.syncIndexes(AttendanceSession, Batch, Subject);
  http = await api.start();
});

after(async () => {
  await http.stop();
  await db.disconnect();
});

beforeEach(async () => {
  await db.clear();
  w = await build({ subscriptions: true });

  const sA1 = await createStudent(w.A._id, w.a1._id, { admissionNumber: 'M18-SA1' });
  const sA1Other = await createStudent(w.A._id, w.a1._id, { admissionNumber: 'M18-SA1-U' });
  const sA2 = await createStudent(w.A._id, w.a2._id, { admissionNumber: 'M18-SA2' });
  const sB1 = await createStudent(w.B._id, w.b1._id, { admissionNumber: 'M18-SB1' });

  await User.updateOne({ _id: w.studentA1._id }, { $set: { linkedStudentId: sA1._id } });
  const pA1 = await createParent(w.A._id, { linkedUserId: w.parentA1._id });
  await createGuardianLink(w.A._id, sA1._id, pA1._id, { relation: 'FATHER', isPrimary: true });

  const tutor1 = await createTutor(w.A._id, { linkedUserId: w.tutorA1._id });
  const tutor2 = await createTutor(w.A._id, { firstName: 'Other', lastName: 'Tutor' });
  const tutorB = await createTutor(w.B._id, { linkedUserId: w.ownerB._id });
  await createTutorBranchAssignment(w.A._id, tutor1._id, w.a1._id);
  await createTutorBranchAssignment(w.A._id, tutor2._id, w.a1._id);
  await createTutorBranchAssignment(w.B._id, tutorB._id, w.b1._id);

  const acadB = await createAcademicSession(w.B._id, { name: 'B-Session', sessionCode: 'B-26', status: 'active' });
  const subB = await Subject.create({ instituteId: w.B._id, name: 'Bio B', subjectCode: 'BIOB', createdBy: w.ownerB._id });

  const batchA1 = await Batch.create({
    instituteId: w.A._id,
    branchId: w.a1._id,
    name: 'A1 Assigned',
    batchCode: 'A1-ASGN',
    students: [{ studentId: sA1._id }],
    tutors: [{ tutorId: tutor1._id }],
    createdBy: w.ownerA._id,
  });

  const batchA1Unassigned = await Batch.create({
    instituteId: w.A._id,
    branchId: w.a1._id,
    name: 'A1 Unassigned',
    batchCode: 'A1-UNASGN',
    students: [{ studentId: sA1Other._id }],
    tutors: [{ tutorId: tutor2._id }],
    createdBy: w.ownerA._id,
  });

  const batchA2 = await Batch.create({
    instituteId: w.A._id,
    branchId: w.a2._id,
    name: 'A2 Batch',
    batchCode: 'A2-B',
    students: [{ studentId: sA2._id }],
    createdBy: w.ownerA._id,
  });

  const batchB1 = await Batch.create({
    instituteId: w.B._id,
    branchId: w.b1._id,
    name: 'B1 Batch',
    batchCode: 'B1-B',
    students: [{ studentId: sB1._id }],
    createdBy: w.ownerB._id,
  });

  await AttendanceSession.create({
    instituteId: w.A._id,
    branchId: w.a1._id,
    batchId: batchA1._id,
    teacherId: tutor1._id,
    dateKey: '2026-10-10',
    sessionStatus: 'finalized',
    records: [{ studentId: sA1._id, status: 'present' }],
    createdBy: w.ownerA._id,
  });

  await AttendanceSession.create({
    instituteId: w.B._id,
    branchId: w.b1._id,
    batchId: batchB1._id,
    academicSessionId: acadB._id,
    subjectId: subB._id,
    teacherId: tutorB._id,
    dateKey: '2026-10-10',
    sessionStatus: 'finalized',
    records: [{ studentId: sB1._id, status: 'absent' }],
    createdBy: w.ownerB._id,
  });

  sec = { sA1, sA1Other, sA2, sB1, tutor1, tutor2, tutorB, acadB, subB, batchA1, batchA1Unassigned, batchA2, batchB1 };
});

describe('Module 18 — Attendance Analytics Security & Isolation Matrix', () => {
  test('1. Unauthenticated / bad JWT calls are rejected 401 with Cache-Control: no-store', async () => {
    const paths = [
      '/api/attendance-analytics/overview',
      '/api/attendance-analytics/daily',
      '/api/attendance-analytics/weekly',
      '/api/attendance-analytics/monthly',
      '/api/attendance-analytics/batches',
      '/api/attendance-analytics/subjects',
      '/api/attendance-analytics/low-attendance',
      '/api/attendance-analytics/trends',
      '/api/attendance-analytics/insights',
      '/api/attendance-analytics/reports',
      '/api/attendance-analytics/teachers/me',
      '/api/attendance-analytics/student/me',
      '/api/attendance-analytics/parent/children',
      `/api/attendance-analytics/students/${sec.sA1._id}`,
      `/api/attendance-analytics/teachers/${sec.tutor1._id}`,
    ];

    for (const p of paths) {
      const anon = await http.get(p);
      assert.equal(anon.status, 401, `anon ${p}`);
      assert.match(anon.headers.get('cache-control') || '', /no-store/i);

      const forged = await http.get(p, { cookies: { token: 'bad.jwt' } });
      assert.equal(forged.status, 401, `bad token ${p}`);
    }
  });

  test('2. SuperAdmin, Student, and Parent cannot access staff analytics or report endpoints (403)', async () => {
    const staffEndpoints = [
      '/api/attendance-analytics/overview',
      '/api/attendance-analytics/daily',
      '/api/attendance-analytics/weekly',
      '/api/attendance-analytics/monthly',
      '/api/attendance-analytics/batches',
      '/api/attendance-analytics/subjects',
      '/api/attendance-analytics/low-attendance',
      '/api/attendance-analytics/trends',
      '/api/attendance-analytics/insights',
      '/api/attendance-analytics/reports',
      `/api/attendance-analytics/students/${sec.sA1._id}`,
      `/api/attendance-analytics/teachers/${sec.tutor1._id}`,
    ];

    for (const actor of ['superAdmin', 'studentA1', 'parentA1']) {
      for (const ep of staffEndpoints) {
        assert.equal((await http.get(ep, { as: w[actor] })).status, 403, `${actor} -> ${ep}`);
      }
    }
  });

  test('3. Cross-tenant and cross-branch filter probing returns 404 and forged ?instituteId is ignored', async () => {
    // Institute A probing Institute B entities
    assert.equal((await http.get(`/api/attendance-analytics/overview?branchId=${w.b1._id}`, { as: w.ownerA })).status, 404);
    assert.equal((await http.get(`/api/attendance-analytics/overview?batchId=${sec.batchB1._id}`, { as: w.ownerA })).status, 404);
    assert.equal((await http.get(`/api/attendance-analytics/overview?academicSessionId=${sec.acadB._id}`, { as: w.ownerA })).status, 404);
    assert.equal((await http.get(`/api/attendance-analytics/overview?subjectId=${sec.subB._id}`, { as: w.ownerA })).status, 404);
    assert.equal((await http.get(`/api/attendance-analytics/students/${sec.sB1._id}`, { as: w.ownerA })).status, 404);
    assert.equal((await http.get(`/api/attendance-analytics/teachers/${sec.tutorB._id}`, { as: w.ownerA })).status, 404);

    // Forged ?instituteId=B only returns Institute A sessions
    const spoof = await http.get(`/api/attendance-analytics/overview?instituteId=${w.B._id}`, { as: w.ownerA });
    assert.equal(spoof.status, 200);
    assert.equal(spoof.body.data.summary.totalActiveStudents, 3);
    assert.equal(spoof.body.data.summary.conductedSessions, 1);

    // Branch Admin A1 cannot inspect Branch A2 student or batch
    assert.equal((await http.get(`/api/attendance-analytics/overview?branchId=${w.a2._id}`, { as: w.adminA1 })).status, 404);
    assert.equal((await http.get(`/api/attendance-analytics/students/${sec.sA2._id}`, { as: w.adminA1 })).status, 404);
    assert.equal((await http.get(`/api/attendance-analytics/batches?batchId=${sec.batchA2._id}`, { as: w.adminA1 })).status, 404);
  });

  test('4. Tutor boundaries & Student/Parent privacy block unassigned and sibling probing', async () => {
    // Tutor A1 cannot access unassigned same-branch student or batch (403 TUTOR_NOT_ASSIGNED_TO_BATCH)
    const unBatch = await http.get(`/api/attendance-analytics/overview?batchId=${sec.batchA1Unassigned._id}`, { as: w.tutorA1 });
    assert.equal(unBatch.status, 403);
    assert.equal(unBatch.body.code, 'TUTOR_NOT_ASSIGNED_TO_BATCH');

    const unStu = await http.get(`/api/attendance-analytics/students/${sec.sA1Other._id}`, { as: w.tutorA1 });
    assert.equal(unStu.status, 403);
    assert.equal(unStu.body.code, 'TUTOR_NOT_ASSIGNED_TO_BATCH');

    // Tutor A1 cannot query another tutor's analytics endpoint (403 TUTOR_ANALYTICS_FORBIDDEN)
    const otherTutor = await http.get(`/api/attendance-analytics/teachers/${sec.tutor2._id}`, { as: w.tutorA1 });
    assert.equal(otherTutor.status, 403);
    assert.equal(otherTutor.body.code, 'TUTOR_ANALYTICS_FORBIDDEN');

    // Foreign-branch student returns 404 (no oracle)
    assert.equal((await http.get(`/api/attendance-analytics/students/${sec.sA2._id}`, { as: w.tutorA1 })).status, 404);

    // Parent probing unlinked child or cross-tenant child -> 404
    assert.equal((await http.get(`/api/attendance-analytics/parent/children?studentId=${sec.sA1Other._id}`, { as: w.parentA1 })).status, 404);
    assert.equal((await http.get(`/api/attendance-analytics/parent/children?studentId=${sec.sB1._id}`, { as: w.parentA1 })).status, 404);

    // Student passing another studentId in query only receives their own linked profile
    const stuSelf = await http.get(`/api/attendance-analytics/student/me?studentId=${sec.sA2._id}`, { as: w.studentA1 });
    assert.equal(stuSelf.status, 200);
    assert.equal(stuSelf.body.data.student.id, String(sec.sA1._id));
  });
});
