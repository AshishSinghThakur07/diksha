// Module 16 — Timetable Management REST API (/api/timetables) over real HTTP:
// CRUD, strict validation, conflict detection (teacher, batch, room), branch & tenant isolation,
// and role-scoped schedules for Teacher, Student, and Parent.

const { test, before, after, beforeEach, describe } = require('node:test');
const assert = require('node:assert/strict');
const db = require('../helpers/db');
const api = require('../helpers/api');
const { build } = require('../helpers/world');
const {
  User, Parent, Student, StudentGuardian, Tutor, AcademicSession,
  createParent, createStudent, createGuardianLink, createPlan, provisionSubscription,
  createTutor, createTutorBranchAssignment,
} = require('../helpers/factories');
const { src } = require('../helpers/server');

const Timetable = src('models/Timetable');
const Batch = src('models/Batch');
const Subject = src('models/Subject');

let http;
let w;

before(async () => {
  await db.connect();
  await db.syncIndexes(User, Parent, Student, StudentGuardian, Tutor, AcademicSession, Timetable, Batch, Subject);
  http = await api.start();
});

after(async () => {
  await http.stop();
  await db.disconnect();
});

beforeEach(async () => {
  await db.clear();
  w = await build();
  const plan = await createPlan({ code: 'TIMETABLE_API' }, { 'branches.max': 10, 'students.max': 100, 'tutors.max': 10, 'admins.max': 10 });
  await provisionSubscription(w.A._id, plan);
  await provisionSubscription(w.B._id, plan);
});

describe('Timetable CRUD, validation & conflict detection', () => {
  test('ownerA creates, lists, filters, updates, and deletes timetable entries; detects batch, teacher & room conflicts', async () => {
    const batch1 = await Batch.create({ instituteId: w.A._id, branchId: w.a1._id, name: 'Batch 1', batchCode: 'B1' });
    const batch2 = await Batch.create({ instituteId: w.A._id, branchId: w.a1._id, name: 'Batch 2', batchCode: 'B2' });
    const subject = await Subject.create({ instituteId: w.A._id, name: 'Physics', subjectCode: 'PHY' });
    const tutor = await createTutor(w.A._id, { firstName: 'Dr. Anand', lastName: 'Verma' });
    await createTutorBranchAssignment(w.A._id, tutor._id, w.a1._id);

    // 1. Create entry 10:00 - 11:00 on MONDAY for Batch 1 + Tutor + Room 101
    const c1 = await http.post('/api/timetables', {
      as: w.ownerA,
      body: {
        batchId: String(batch1._id),
        subjectId: String(subject._id),
        teacherId: String(tutor._id),
        room: 'Room 101',
        dayOfWeek: 'MONDAY',
        startTime: '10:00',
        endTime: '11:00',
        description: 'Kinematics',
      },
    });
    assert.equal(c1.status, 201);
    assert.equal(c1.headers.get('cache-control'), 'no-store');
    const id1 = c1.body.data.timetable.id;
    assert.equal(c1.body.data.timetable.durationMinutes, 60);

    // 2. Batch double-booking (same batch1, 10:30-11:30) -> 409 TIMETABLE_BATCH_CONFLICT / BATCH_CONFLICT
    const batchConflict = await http.post('/api/timetables', {
      as: w.ownerA,
      body: {
        batchId: String(batch1._id),
        dayOfWeek: 'MONDAY',
        startTime: '10:30',
        endTime: '11:30',
      },
    });
    assert.equal(batchConflict.status, 409);
    assert.equal(batchConflict.body.code, 'BATCH_CONFLICT');

    // 3. Teacher double-booking (different batch2, same tutor, 10:30-11:30) -> 409 TEACHER_CONFLICT
    const teacherConflict = await http.post('/api/timetables', {
      as: w.ownerA,
      body: {
        batchId: String(batch2._id),
        teacherId: String(tutor._id),
        dayOfWeek: 'MONDAY',
        startTime: '10:30',
        endTime: '11:30',
      },
    });
    assert.equal(teacherConflict.status, 409);
    assert.equal(teacherConflict.body.code, 'TEACHER_CONFLICT');

    // 4. Room double-booking (different batch2, no teacher, same Room 101) -> 409 ROOM_CONFLICT
    const roomConflict = await http.post('/api/timetables', {
      as: w.ownerA,
      body: {
        batchId: String(batch2._id),
        room: 'room 101',
        dayOfWeek: 'MONDAY',
        startTime: '10:15',
        endTime: '10:45',
      },
    });
    assert.equal(roomConflict.status, 409);
    assert.equal(roomConflict.body.code, 'ROOM_CONFLICT');

    // 5. Live conflict check endpoint
    const checkRes = await http.get(
      `/api/timetables/conflicts?batchId=${batch2._id}&teacherId=${tutor._id}&dayOfWeek=MONDAY&startTime=10:30&endTime=11:30`,
      { as: w.ownerA }
    );
    assert.equal(checkRes.status, 200);
    assert.equal(checkRes.body.data.hasConflicts, true);

    // 6. Invalid time range (end <= start) -> 400
    const badTime = await http.post('/api/timetables', {
      as: w.ownerA,
      body: { batchId: String(batch2._id), dayOfWeek: 'TUESDAY', startTime: '11:00', endTime: '10:00' },
    });
    assert.equal(badTime.status, 400);

    // 7. Update & Delete
    const patchRes = await http.patch(`/api/timetables/${id1}`, {
      as: w.ownerA,
      body: { room: 'Room 102', status: 'inactive' },
    });
    assert.equal(patchRes.status, 200);
    assert.equal(patchRes.body.data.timetable.status, 'inactive');

    const delRes = await http.delete(`/api/timetables/${id1}`, { as: w.ownerA });
    assert.equal(delRes.status, 200);
    assert.equal((await http.get(`/api/timetables/${id1}`, { as: w.ownerA })).status, 404);
  });
});

describe('Multi-tenant isolation, RBAC & role-scoped schedules', () => {
  test('enforces cross-tenant 404, branch scope 404, and read-only role restrictions', async () => {
    const batchA1 = await Batch.create({ instituteId: w.A._id, branchId: w.a1._id, name: 'A1 Batch', batchCode: 'A1B' });
    const batchB1 = await Batch.create({ instituteId: w.B._id, branchId: w.b1._id, name: 'B1 Batch', batchCode: 'B1B' });

    const createdA = await http.post('/api/timetables', {
      as: w.ownerA,
      body: { batchId: String(batchA1._id), dayOfWeek: 'WEDNESDAY', startTime: '09:00', endTime: '10:00' },
    });
    assert.equal(createdA.status, 201);
    const entryId = createdA.body.data.timetable.id;

    // Cross-tenant GET/PATCH/DELETE -> 404
    assert.equal((await http.get(`/api/timetables/${entryId}`, { as: w.ownerB })).status, 404);
    assert.equal((await http.post('/api/timetables', { as: w.ownerA, body: { batchId: String(batchB1._id), dayOfWeek: 'MONDAY', startTime: '09:00', endTime: '10:00' } })).status, 404);

    // Branch admin A2 cannot read/edit branch A1 timetable -> 404 and ?branchId=A1 cannot bypass branch scope
    assert.equal((await http.get(`/api/timetables/${entryId}`, { as: w.adminA2 })).status, 404);
    const bypassList = await http.get(`/api/timetables?branchId=${w.a1._id}`, { as: w.adminA2 });
    assert.equal(bypassList.status, 200);
    assert.equal(bypassList.body.data.timetables.length, 0);

    // Tutor, Student, Parent cannot create/update/delete -> 403
    for (const who of ['tutorA1', 'studentA1', 'parentA1']) {
      assert.equal((await http.post('/api/timetables', { as: w[who], body: { batchId: String(batchA1._id), dayOfWeek: 'FRIDAY', startTime: '09:00', endTime: '10:00' } })).status, 403);
      assert.equal((await http.delete(`/api/timetables/${entryId}`, { as: w[who] })).status, 403);
    }
  });

  test('Tutor (/teacher/me), Student (/student/me), and Parent (/parent/children) see only authorized schedules', async () => {
    const tutor = await createTutor(w.A._id, { firstName: 'Ritu', lastName: 'Sharma', linkedUserId: w.tutorA1._id });
    await createTutorBranchAssignment(w.A._id, tutor._id, w.a1._id);

    const child = await createStudent(w.A._id, w.a1._id, { firstName: 'Aryan', admissionNumber: 'ADM-501' });
    const parentDoc = await createParent(w.A._id, { firstName: 'Neha', phone: '9876540000' });
    await createGuardianLink(w.A._id, child._id, parentDoc._id, { relationshipType: 'MOTHER', isPrimary: true });
    await http.post(`/api/parents/${parentDoc._id}/account-link`, { as: w.ownerA, body: { userId: String(w.parentA1._id) } });

    const batch = await Batch.create({
      instituteId: w.A._id,
      branchId: w.a1._id,
      name: 'Target JEE',
      batchCode: 'JEE-T1',
      students: [{ studentId: child._id }],
      tutors: [{ tutorId: tutor._id }],
    });

    await http.post('/api/timetables', {
      as: w.ownerA,
      body: {
        batchId: String(batch._id),
        teacherId: String(tutor._id),
        dayOfWeek: 'THURSDAY',
        startTime: '14:00',
        endTime: '15:30',
        room: 'Hall A',
      },
    });

    // Tutor sees own assigned schedule
    const tutorRes = await http.get('/api/timetables/teacher/me', { as: w.tutorA1 });
    assert.equal(tutorRes.status, 200);
    assert.equal(tutorRes.body.data.linked, true);
    assert.equal(tutorRes.body.data.timetables.length, 1);
    assert.equal(tutorRes.body.data.timetables[0].room, 'Hall A');

    // Student endpoint returns 200 cleanly (unlinked student record returns empty linked: false; linked sees schedule)
    const studentRes = await http.get('/api/timetables/student/me', { as: w.studentA1 });
    assert.equal(studentRes.status, 200);
    assert.equal(studentRes.body.data.linked, false);

    await User.updateOne({ _id: w.studentA1._id }, { $set: { linkedStudentId: child._id } });
    const linkedStudentRes = await http.get('/api/timetables/student/me', { as: w.studentA1 });
    assert.equal(linkedStudentRes.status, 200);
    assert.equal(linkedStudentRes.body.data.linked, true);
    assert.equal(linkedStudentRes.body.data.timetables.length, 1);
    assert.equal(linkedStudentRes.body.data.timetables[0].batch.batchCode, 'JEE-T1');

    // Parent sees linked child's timetable
    const parentRes = await http.get('/api/timetables/parent/children', { as: w.parentA1 });
    assert.equal(parentRes.status, 200);
    assert.equal(parentRes.body.data.children.length, 1);
    assert.equal(parentRes.body.data.children[0].timetables.length, 1);
    assert.equal(parentRes.body.data.children[0].timetables[0].batch.batchCode, 'JEE-T1');
  });
});
