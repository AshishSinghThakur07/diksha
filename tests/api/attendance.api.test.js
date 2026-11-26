// Module 17 / API Tests — Complete Attendance Management HTTP workflows across Admin, Teacher, Student, Parent, Analytics & Reports.

const { test, before, after, beforeEach, describe } = require('node:test');
const assert = require('node:assert/strict');
const db = require('../helpers/db');
const api = require('../helpers/api');
const { build } = require('../helpers/world');
const {
  Branch,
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
const AttendanceEvent = src('models/AttendanceEvent');
const Batch = src('models/Batch');
const Subject = src('models/Subject');
const Timetable = src('models/Timetable');
const { parseDateInfo } = src('attendance/calculations');

let http;
let w;
let fixture;

before(async () => {
  await db.connect();
  await db.syncIndexes(AttendanceSession, AttendanceEvent, Batch, Branch, Subject, Timetable);
  http = await api.start();
});

after(async () => {
  await http.stop();
  await db.disconnect();
});

beforeEach(async () => {
  await db.clear();
  w = await build({ subscriptions: true });

  const s1 = await createStudent(w.A._id, w.a1._id, { firstName: 'Aarav', lastName: 'Patel', admissionNumber: 'ATT-001' });
  const s2 = await createStudent(w.A._id, w.a1._id, { firstName: 'Diya', lastName: 'Shah', admissionNumber: 'ATT-002' });
  const s3 = await createStudent(w.A._id, w.a2._id, { firstName: 'Kabir', lastName: 'Rao', admissionNumber: 'ATT-003' });

  // Link studentA1 -> s1 and parentA1 -> p1 -> [s1]
  await User.updateOne({ _id: w.studentA1._id }, { $set: { linkedStudentId: s1._id } });
  const parentProfile = await createParent(w.A._id, { linkedUserId: w.parentA1._id, firstName: 'Parent', lastName: 'Patel' });
  await createGuardianLink(w.A._id, s1._id, parentProfile._id, { relation: 'FATHER', isPrimary: true });

  // Link tutorA1 -> tutorProfile on branch a1
  const tutorProfile = await createTutor(w.A._id, { linkedUserId: w.tutorA1._id, firstName: 'Meera', lastName: 'Iyer' });
  await createTutorBranchAssignment(w.A._id, tutorProfile._id, w.a1._id, { status: 'active' });

  const unassignedTutor = await createTutor(w.A._id, { firstName: 'Rohan', lastName: 'Unassigned' });
  await createTutorBranchAssignment(w.A._id, unassignedTutor._id, w.a1._id, { status: 'active' });

  const acadSession = await createAcademicSession(w.A._id, { name: '2026-27', sessionCode: '2026-27', status: 'active', isCurrent: true });
  const subject = await Subject.create({
    instituteId: w.A._id,
    name: 'Physics',
    subjectCode: 'PHY1',
    createdBy: w.ownerA._id,
  });

  const batchA1 = await Batch.create({
    instituteId: w.A._id,
    branchId: w.a1._id,
    name: 'JEE Alpha',
    batchCode: 'JEE-A1',
    students: [{ studentId: s1._id }, { studentId: s2._id }],
    tutors: [{ tutorId: tutorProfile._id }],
    createdBy: w.ownerA._id,
  });

  const batchA2 = await Batch.create({
    instituteId: w.A._id,
    branchId: w.a2._id,
    name: 'NEET Beta',
    batchCode: 'NEET-A2',
    students: [{ studentId: s3._id }],
    createdBy: w.ownerA._id,
  });

  const dateKey = '2026-10-12';
  const dayOfWeek = parseDateInfo(dateKey).dayOfWeek;
  const activeTimetable = await Timetable.create({
    instituteId: w.A._id,
    branchId: w.a1._id,
    academicSessionId: acadSession._id,
    batchId: batchA1._id,
    subjectId: subject._id,
    teacherId: tutorProfile._id,
    dayOfWeek,
    startTime: '09:00',
    endTime: '10:30',
    startMinutes: 540,
    endMinutes: 630,
    room: '101',
    status: 'active',
    createdBy: w.ownerA._id,
  });

  const inactiveTimetable = await Timetable.create({
    instituteId: w.A._id,
    branchId: w.a1._id,
    academicSessionId: acadSession._id,
    batchId: batchA1._id,
    subjectId: subject._id,
    teacherId: tutorProfile._id,
    dayOfWeek,
    startTime: '11:00',
    endTime: '12:00',
    startMinutes: 660,
    endMinutes: 720,
    status: 'inactive',
    createdBy: w.ownerA._id,
  });

  fixture = {
    s1, s2, s3, parentProfile, tutorProfile, unassignedTutor,
    acadSession, subject, batchA1, batchA2, activeTimetable, inactiveTimetable, dateKey,
  };
});

describe('Module 17 — Attendance CRUD, validation, marking, concurrency & audit trail', () => {
  test('daily session creation seeds unmarked roster, supports bulk & single updates, tracks provenance, enforces optimistic locking, and deletes cleanly', async () => {
    const createRes = await http.post('/api/attendance/sessions', {
      as: w.ownerA,
      body: {
        batchId: String(fixture.batchA1._id),
        attendanceDate: fixture.dateKey,
        academicSessionId: String(fixture.acadSession._id),
        subjectId: String(fixture.subject._id),
        teacherId: String(fixture.tutorProfile._id),
      },
    });
    assert.equal(createRes.status, 201, createRes.text);
    const created = createRes.body.data.session;
    assert.equal(created.sessionStatus, 'draft');
    assert.equal(created.summary.unmarkedCount, 2);
    assert.equal(created.summary.attendancePercentage, null);
    assert.equal(created.createdByUser.id, String(w.ownerA._id));

    // Duplicate daily session rejected (409)
    const dupRes = await http.post('/api/attendance/sessions', {
      as: w.ownerA,
      body: { batchId: String(fixture.batchA1._id), attendanceDate: fixture.dateKey },
    });
    assert.equal(dupRes.status, 409);
    assert.equal(dupRes.body.code, 'DUPLICATE_ATTENDANCE_SESSION');

    // Duplicate student in payload rejected (400)
    const dupStuRes = await http.post(`/api/attendance/sessions/${created.id}/records`, {
      as: w.ownerA,
      body: {
        records: [
          { studentId: String(fixture.s1._id), status: 'present' },
          { studentId: String(fixture.s1._id), status: 'absent' },
        ],
      },
    });
    assert.equal(dupStuRes.status, 400);
    assert.equal(dupStuRes.body.code, 'DUPLICATE_STUDENT_IN_PAYLOAD');

    // Non-enrolled student rejected (400 STUDENT_NOT_IN_BATCH)
    const alienStuRes = await http.post(`/api/attendance/sessions/${created.id}/records`, {
      as: w.ownerA,
      body: { records: [{ studentId: String(fixture.s3._id), status: 'present' }] },
    });
    assert.equal(alienStuRes.status, 400);
    assert.equal(alienStuRes.body.code, 'STUDENT_NOT_IN_BATCH');

    // Bulk mark s1 present, leave s2 unmarked
    const bulk1 = await http.post(`/api/attendance/sessions/${created.id}/records`, {
      as: w.tutorA1,
      body: {
        records: [{ studentId: String(fixture.s1._id), status: 'present', remarks: 'Sharp' }],
        reason: 'Morning check-in',
        expectedUpdatedAt: created.updatedAt,
      },
    });
    assert.equal(bulk1.status, 200, bulk1.text);
    const afterBulk = bulk1.body.data.session;
    assert.equal(afterBulk.sessionStatus, 'marked');
    assert.equal(afterBulk.summary.presentCount, 1);
    assert.equal(afterBulk.summary.unmarkedCount, 1);
    assert.equal(afterBulk.summary.attendancePercentage, 100);
    assert.equal(afterBulk.markedByUser.id, String(w.tutorA1._id));

    // Stale expectedUpdatedAt rejected (409 CONCURRENT_MODIFICATION) on both bulk & single update
    const staleSingle = await http.patch(`/api/attendance/sessions/${created.id}/records/${fixture.s2._id}`, {
      as: w.ownerA,
      body: { status: 'absent', expectedUpdatedAt: created.updatedAt },
    });
    assert.equal(staleSingle.status, 409);
    assert.equal(staleSingle.body.code, 'CONCURRENT_MODIFICATION');

    // Update s2 single record to late + toggle lateCountsAsPresent false and finalize
    const singleOk = await http.patch(`/api/attendance/sessions/${created.id}/records/${fixture.s2._id}`, {
      as: w.ownerA,
      body: { status: 'late', remarks: 'Traffic delay', reason: 'Corrected after gate entry', expectedUpdatedAt: afterBulk.updatedAt },
    });
    assert.equal(singleOk.status, 200, singleOk.text);
    assert.equal(singleOk.body.data.session.summary.attendancePercentage, 100);

    const finalize = await http.patch(`/api/attendance/sessions/${created.id}`, {
      as: w.ownerA,
      body: {
        lateCountsAsPresent: false,
        sessionStatus: 'finalized',
        reason: 'Policy excludes late',
        expectedUpdatedAt: singleOk.body.data.session.updatedAt,
      },
    });
    assert.equal(finalize.status, 200);
    assert.equal(finalize.body.data.session.sessionStatus, 'finalized');
    assert.equal(finalize.body.data.session.summary.attendancePercentage, 50);
    assert.equal(finalize.body.data.session.finalizedByUser.id, String(w.ownerA._id));

    // GET session verifies hydrated audit events with actor names
    const detail = await http.get(`/api/attendance/sessions/${created.id}`, { as: w.ownerA });
    assert.equal(detail.status, 200);
    assert.deepEqual(
      detail.body.data.auditEvents.map((e) => e.type).reverse(),
      ['SESSION_CREATED', 'BULK_MARKED', 'RECORD_UPDATED', 'SESSION_FINALIZED']
    );
    assert.ok(detail.body.data.auditEvents.every((e) => e.actor && e.actor.fullName));

    // Soft delete preserves event history and allows re-creating for same batch/date
    const delRes = await http.delete(`/api/attendance/sessions/${created.id}`, { as: w.ownerA });
    assert.equal(delRes.status, 200);
    assert.equal((await http.get(`/api/attendance/sessions/${created.id}`, { as: w.ownerA })).status, 404);
    const reCreate = await http.post('/api/attendance/sessions', {
      as: w.ownerA,
      body: { batchId: String(fixture.batchA1._id), attendanceDate: fixture.dateKey },
    });
    assert.equal(reCreate.status, 201);
  });

  test('validates timetable status, batch match, and assigned teacher contract on creation', async () => {
    // Inactive timetable refused (400 TIMETABLE_INACTIVE)
    const inactiveTt = await http.post('/api/attendance/sessions', {
      as: w.ownerA,
      body: {
        batchId: String(fixture.batchA1._id),
        attendanceDate: fixture.dateKey,
        timetableEntryId: String(fixture.inactiveTimetable._id),
      },
    });
    assert.equal(inactiveTt.status, 400);
    assert.equal(inactiveTt.body.code, 'TIMETABLE_INACTIVE');

    // Timetable from another batch refused (400 TIMETABLE_BATCH_MISMATCH)
    const mismatchTt = await http.post('/api/attendance/sessions', {
      as: w.ownerA,
      body: {
        batchId: String(fixture.batchA2._id),
        attendanceDate: fixture.dateKey,
        timetableEntryId: String(fixture.activeTimetable._id),
      },
    });
    assert.equal(mismatchTt.status, 400);
    assert.equal(mismatchTt.body.code, 'TIMETABLE_BATCH_MISMATCH');

    // Teacher not assigned to batch refused (400 TEACHER_NOT_ASSIGNED_TO_BATCH)
    const badTeacher = await http.post('/api/attendance/sessions', {
      as: w.ownerA,
      body: {
        batchId: String(fixture.batchA1._id),
        attendanceDate: fixture.dateKey,
        teacherId: String(fixture.unassignedTutor._id),
      },
    });
    assert.equal(badTeacher.status, 400);
    assert.equal(badTeacher.body.code, 'TEACHER_NOT_ASSIGNED_TO_BATCH');

    // Active timetable entry auto-populates subject, teacher, and academicSession
    const ttRes = await http.post('/api/attendance/sessions', {
      as: w.tutorA1,
      body: {
        batchId: String(fixture.batchA1._id),
        attendanceDate: fixture.dateKey,
        timetableEntryId: String(fixture.activeTimetable._id),
      },
    });
    assert.equal(ttRes.status, 201, ttRes.text);
    assert.equal(ttRes.body.data.session.subjectId, String(fixture.subject._id));
    assert.equal(ttRes.body.data.session.teacherId, String(fixture.tutorProfile._id));
    assert.equal(ttRes.body.data.session.academicSessionId, String(fixture.acadSession._id));
  });
});

describe('Module 17 — Role portals, Analytics aggregation & Reports', () => {
  test('teacher, student, and parent dashboards plus batch/analytics/reports endpoints return accurate data', async () => {
    // 1. Check teacher/me before session exists -> pending timetable task
    const beforeTeacher = await http.get(`/api/attendance/teacher/me?date=${fixture.dateKey}`, { as: w.tutorA1 });
    assert.equal(beforeTeacher.status, 200);
    assert.equal(beforeTeacher.body.data.linked, true);
    assert.equal(beforeTeacher.body.data.todayTasks.length, 1);
    assert.equal(beforeTeacher.body.data.todayTasks[0].status, 'pending');

    // 2. Teacher starts timetable session and marks records
    const sess = await http.post('/api/attendance/sessions', {
      as: w.tutorA1,
      body: {
        batchId: String(fixture.batchA1._id),
        attendanceDate: fixture.dateKey,
        timetableEntryId: String(fixture.activeTimetable._id),
        records: [
          { studentId: String(fixture.s1._id), status: 'present', remarks: 'Active' },
          { studentId: String(fixture.s2._id), status: 'absent', remarks: 'Sick' },
        ],
        sessionStatus: 'finalized',
      },
    });
    assert.equal(sess.status, 201, sess.text);

    // Second day daily session where s1 is on leave and s2 is unmarked (still excluded from s2%)
    const sess2 = await http.post('/api/attendance/sessions', {
      as: w.ownerA,
      body: {
        batchId: String(fixture.batchA1._id),
        attendanceDate: '2026-10-13',
        records: [{ studentId: String(fixture.s1._id), status: 'leave', remarks: 'Family function' }],
      },
    });
    assert.equal(sess2.status, 201);

    // Check teacher/me now shows task as finalized
    const afterTeacher = await http.get(`/api/attendance/teacher/me?date=${fixture.dateKey}`, { as: w.tutorA1 });
    assert.equal(afterTeacher.status, 200);
    assert.equal(afterTeacher.body.data.todayTasks[0].status, 'finalized');

    // Student portal (/student/me): s1 has 1 present, 1 leave = 2 marked, 1 attended -> 50%
    const stuRes = await http.get('/api/attendance/student/me?month=2026-10', { as: w.studentA1 });
    assert.equal(stuRes.status, 200);
    assert.equal(stuRes.body.data.linked, true);
    assert.equal(stuRes.body.data.summary.presentCount, 1);
    assert.equal(stuRes.body.data.summary.leaveCount, 1);
    assert.equal(stuRes.body.data.summary.markedCount, 2);
    assert.equal(stuRes.body.data.summary.attendancePercentage, 50);

    // Parent portal (/parent/children): matches linked child s1
    const parRes = await http.get('/api/attendance/parent/children?month=2026-10', { as: w.parentA1 });
    assert.equal(parRes.status, 200);
    assert.equal(parRes.body.data.children.length, 1);
    assert.equal(parRes.body.data.children[0].student.id, String(fixture.s1._id));
    assert.equal(parRes.body.data.children[0].summary.attendancePercentage, 50);

    // Batch attendance endpoint
    const batchRes = await http.get(`/api/attendance/batch/${fixture.batchA1._id}`, { as: w.adminA1 });
    assert.equal(batchRes.status, 200);
    assert.equal(batchRes.body.data.summary.totalSessions, 2);
    assert.equal(batchRes.body.data.summary.presentCount, 1);
    assert.equal(batchRes.body.data.summary.absentCount, 1);
    assert.equal(batchRes.body.data.summary.leaveCount, 1);
    assert.equal(batchRes.body.data.summary.unmarkedCount, 1);

    // Admin analytics endpoint (MongoDB aggregation pipeline)
    const analytics = await http.get(
      `/api/attendance/analytics?academicSessionId=${fixture.acadSession._id}&lowAttendanceThreshold=75`,
      { as: w.ownerA }
    );
    assert.equal(analytics.status, 200, analytics.text);
    assert.equal(analytics.body.data.totalEnrolledStudents, 2);
    assert.equal(analytics.body.data.totalMarkedStudents, 2);
    assert.equal(analytics.body.data.summary.markedCount, 3);
    assert.equal(analytics.body.data.summary.attendedCount, 1);
    assert.equal(analytics.body.data.weeklyTrend.length, 1);
    assert.equal(analytics.body.data.monthlyTrend.length, 1);
    assert.equal(analytics.body.data.lowAttendanceStudents.length, 2);
    assert.ok(analytics.body.data.absenceTrends.length >= 1);

    // Filtered reports endpoint
    const reports = await http.get(
      `/api/attendance/reports?batchId=${fixture.batchA1._id}&status=absent&teacherId=${fixture.tutorProfile._id}`,
      { as: w.ownerA }
    );
    assert.equal(reports.status, 200);
    assert.equal(reports.body.data.records.length, 1);
    assert.equal(reports.body.data.records[0].studentId, String(fixture.s2._id));
  });
});
