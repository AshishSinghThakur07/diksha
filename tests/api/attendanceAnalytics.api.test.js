// Module 18 / API Tests — Complete Attendance Analytics & Insights HTTP workflows across all 14 endpoints and all user roles.

const { test, before, after, beforeEach, describe } = require('node:test');
const assert = require('node:assert/strict');
const db = require('../helpers/db');
const api = require('../helpers/api');
const { build } = require('../helpers/world');
const {
  User,
  Institute,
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
const Timetable = src('models/Timetable');
const { parseDateInfo } = src('attendance/calculations');

let http;
let w;
let fx;

before(async () => {
  await db.connect();
  await db.syncIndexes(AttendanceSession, Batch, Subject, Timetable);
  http = await api.start();
});

after(async () => {
  await http.stop();
  await db.disconnect();
});

beforeEach(async () => {
  await db.clear();
  w = await build({ subscriptions: true });

  const s1 = await createStudent(w.A._id, w.a1._id, { firstName: 'Aarav', lastName: 'Patel', admissionNumber: 'AN-001' });
  const s2 = await createStudent(w.A._id, w.a1._id, { firstName: 'Diya', lastName: 'Shah', admissionNumber: 'AN-002' });
  const s3 = await createStudent(w.A._id, w.a2._id, { firstName: 'Kabir', lastName: 'Rao', admissionNumber: 'AN-003' });

  await User.updateOne({ _id: w.studentA1._id }, { $set: { linkedStudentId: s1._id } });
  const p1 = await createParent(w.A._id, { linkedUserId: w.parentA1._id, firstName: 'Guardian', lastName: 'Patel' });
  await createGuardianLink(w.A._id, s1._id, p1._id, { relation: 'MOTHER', isPrimary: true });

  const tutor = await createTutor(w.A._id, { linkedUserId: w.tutorA1._id, firstName: 'Meera', lastName: 'Iyer' });
  await createTutorBranchAssignment(w.A._id, tutor._id, w.a1._id);

  const acadSession = await createAcademicSession(w.A._id, { name: '2026-27', sessionCode: '2026-27', status: 'active', isCurrent: true });
  const subject = await Subject.create({ instituteId: w.A._id, name: 'Physics', subjectCode: 'PHY', createdBy: w.ownerA._id });

  const batchA1 = await Batch.create({
    instituteId: w.A._id,
    branchId: w.a1._id,
    name: 'Batch Alpha',
    batchCode: 'ALPHA-1',
    students: [{ studentId: s1._id }, { studentId: s2._id }],
    tutors: [{ tutorId: tutor._id }],
    createdBy: w.ownerA._id,
  });

  const batchA2 = await Batch.create({
    instituteId: w.A._id,
    branchId: w.a2._id,
    name: 'Batch Beta',
    batchCode: 'BETA-2',
    students: [{ studentId: s3._id }],
    createdBy: w.ownerA._id,
  });

  const todayKey = '2026-10-14';
  await Timetable.create({
    instituteId: w.A._id,
    branchId: w.a1._id,
    academicSessionId: acadSession._id,
    batchId: batchA1._id,
    subjectId: subject._id,
    teacherId: tutor._id,
    dayOfWeek: parseDateInfo(todayKey).dayOfWeek,
    startTime: '09:00',
    endTime: '10:00',
    startMinutes: 540,
    endMinutes: 600,
    status: 'active',
    createdBy: w.ownerA._id,
  });

  // September session (2026-09-10): s1 present, s2 present -> 100%
  await AttendanceSession.create({
    instituteId: w.A._id,
    branchId: w.a1._id,
    batchId: batchA1._id,
    academicSessionId: acadSession._id,
    subjectId: subject._id,
    teacherId: tutor._id,
    dateKey: '2026-09-10',
    sessionStatus: 'finalized',
    records: [
      { studentId: s1._id, status: 'present' },
      { studentId: s2._id, status: 'present' },
    ],
    createdBy: w.ownerA._id,
  });

  // October Week 1 (2026-10-05): s1 absent, s2 present -> 50%
  await AttendanceSession.create({
    instituteId: w.A._id,
    branchId: w.a1._id,
    batchId: batchA1._id,
    academicSessionId: acadSession._id,
    subjectId: subject._id,
    teacherId: tutor._id,
    dateKey: '2026-10-05',
    sessionStatus: 'finalized',
    records: [
      { studentId: s1._id, status: 'absent' },
      { studentId: s2._id, status: 'present' },
    ],
    createdBy: w.ownerA._id,
  });

  // October Week 2 (2026-10-14): daily session without subjectId; s1 absent, s2 absent -> 0%
  await AttendanceSession.create({
    instituteId: w.A._id,
    branchId: w.a1._id,
    batchId: batchA1._id,
    academicSessionId: acadSession._id,
    teacherId: tutor._id,
    dateKey: todayKey,
    sessionStatus: 'marked',
    records: [
      { studentId: s1._id, status: 'absent' },
      { studentId: s2._id, status: 'absent' },
    ],
    createdBy: w.ownerA._id,
  });

  // Branch A2 batch Beta (2026-10-14): s3 present -> 100%
  await AttendanceSession.create({
    instituteId: w.A._id,
    branchId: w.a2._id,
    batchId: batchA2._id,
    academicSessionId: acadSession._id,
    dateKey: todayKey,
    sessionStatus: 'finalized',
    records: [{ studentId: s3._id, status: 'present' }],
    createdBy: w.ownerA._id,
  });

  fx = { s1, s2, s3, tutor, acadSession, subject, batchA1, batchA2, todayKey };
});

describe('Module 18 — /api/attendance-analytics API Suite', () => {
  test('owner & admin analytics endpoints return accurate KPIs, trends, batch/subject comparisons, and reports', async () => {
    // Configure institute attendance threshold to 70 via Institute settings
    await Institute.updateOne(
      { _id: w.A._id },
      { $set: { 'settings.attendanceLowThreshold': 70, 'settings.attendanceNearThresholdMargin': 10 } }
    );

    const ov = await http.get('/api/attendance-analytics/overview', { as: w.ownerA });
    assert.equal(ov.status, 200, ov.text);
    assert.equal(ov.body.data.policy.lowThreshold, 70);
    assert.equal(ov.body.data.summary.totalActiveStudents, 3);
    assert.equal(ov.body.data.summary.totalActiveBatches, 2);
    assert.equal(ov.body.data.summary.conductedSessions, 4);
    assert.equal(ov.body.data.summary.markedCount, 7);
    assert.equal(ov.body.data.summary.attendedCount, 4);
    assert.equal(ov.body.data.bestBatches[0].batchId, String(fx.batchA2._id));
    assert.equal(ov.body.data.lowestBatches[0].batchId, String(fx.batchA1._id));
    assert.ok(ov.body.data.insights.length >= 1);

    // Daily snapshot for 2026-10-14
    const daily = await http.get(`/api/attendance-analytics/daily?date=${fx.todayKey}`, { as: w.ownerA });
    assert.equal(daily.status, 200);
    assert.equal(daily.body.data.summary.classesConductedToday, 2);
    assert.equal(daily.body.data.summary.absentCount, 2);
    assert.equal(daily.body.data.summary.presentCount, 1);

    // Weekly endpoint returns weekOverWeek delta between W41 and W42
    const weekly = await http.get('/api/attendance-analytics/weekly', { as: w.ownerA });
    assert.equal(weekly.status, 200);
    assert.ok(weekly.body.data.weeklyTrend.length >= 2);
    assert.equal(weekly.body.data.weekOverWeek.direction, 'down');

    // Monthly endpoint filtered to single month 2026-10 still computes MoM vs 2026-09!
    const monthly = await http.get('/api/attendance-analytics/monthly?month=2026-10', { as: w.ownerA });
    assert.equal(monthly.status, 200);
    assert.equal(monthly.body.data.monthlyTrend.length, 1);
    assert.equal(monthly.body.data.monthOverMonth.previousMonth.monthKey, '2026-09');
    assert.equal(monthly.body.data.monthOverMonth.previousMonth.attendancePercentage, 100);
    assert.equal(monthly.body.data.monthOverMonth.direction, 'down');

    // Batch comparison & subject coverage dependency note
    const batchesRes = await http.get(`/api/attendance-analytics/batches?academicSessionId=${fx.acadSession._id}`, { as: w.ownerA });
    assert.equal(batchesRes.status, 200);
    assert.equal(batchesRes.body.data.batches.length, 2);
    assert.equal(batchesRes.body.data.comparisonBasis.academicSession.sessionCode, '2026-27');

    const subjectsRes = await http.get('/api/attendance-analytics/subjects', { as: w.ownerA });
    assert.equal(subjectsRes.status, 200);
    assert.equal(subjectsRes.body.data.subjects.length, 1);
    assert.equal(subjectsRes.body.data.coverage.subjectTaggedSessions, 2);
    assert.equal(subjectsRes.body.data.coverage.untaggedDailySessions, 2);
    assert.ok(subjectsRes.body.data.coverage.dependencyNote.includes('excluded from subject metrics'));

    // Low attendance filter bands (s1 has 1 present, 2 absent = 33.33% < 70%)
    const lowRes = await http.get('/api/attendance-analytics/low-attendance?band=below&repeatedAbsencesMin=2', { as: w.adminA1 });
    assert.equal(lowRes.status, 200);
    assert.ok(lowRes.body.data.students.some((s) => s.studentId === String(fx.s1._id)));

    const repRes = await http.get('/api/attendance-analytics/low-attendance?band=repeated_absences&repeatedAbsencesMin=2', { as: w.adminA1 });
    assert.equal(repRes.status, 200);
    assert.ok(repRes.body.data.students.some((s) => s.studentId === String(fx.s1._id)));

    // Trends & Insights & Reports
    const trendsRes = await http.get('/api/attendance-analytics/trends', { as: w.ownerA });
    assert.equal(trendsRes.status, 200);
    assert.ok(trendsRes.body.data.dailyTrend.length >= 2);

    const insightsRes = await http.get('/api/attendance-analytics/insights?repeatedAbsencesMin=2', { as: w.ownerA });
    assert.equal(insightsRes.status, 200);
    assert.ok(insightsRes.body.data.insights.some((i) => i.code === 'MONTHLY_TREND_DECREASED'));
    assert.ok(insightsRes.body.data.insights.some((i) => i.code === 'STUDENT_REPEATED_ABSENCES'));

    const reportRes = await http.get('/api/attendance-analytics/reports?reportType=teacher_activity&exportMode=export', { as: w.ownerA });
    assert.equal(reportRes.status, 200);
    assert.equal(reportRes.body.data.rows.length, 1);
    assert.equal(reportRes.body.data.rows[0].conductedSessions, 3);
  });

  test('teacher, student, and parent role analytics endpoints return scoped metrics accurately', async () => {
    const teacherMe = await http.get('/api/attendance-analytics/teachers/me?repeatedAbsencesMin=2', { as: w.tutorA1 });
    assert.equal(teacherMe.status, 200, teacherMe.text);
    assert.equal(teacherMe.body.data.linked, true);
    assert.equal(teacherMe.body.data.markingActivity.conductedSessionsCount, 3);
    assert.equal(teacherMe.body.data.markingActivity.sessionsMarkedCount, 3);
    assert.equal(teacherMe.body.data.assignedBatches.length, 1);
    assert.ok(teacherMe.body.data.frequentAbsenceStudents.some((s) => s.studentId === String(fx.s1._id)));

    const teacherById = await http.get(`/api/attendance-analytics/teachers/${fx.tutor._id}`, { as: w.ownerA });
    assert.equal(teacherById.status, 200);
    assert.equal(teacherById.body.data.tutor.id, String(fx.tutor._id));

    const stuById = await http.get(`/api/attendance-analytics/students/${fx.s1._id}`, { as: w.tutorA1 });
    assert.equal(stuById.status, 200);
    assert.equal(stuById.body.data.summary.presentCount, 1);
    assert.equal(stuById.body.data.summary.absentCount, 2);
    assert.equal(stuById.body.data.monthlyTrend.length, 2);

    const stuMe = await http.get('/api/attendance-analytics/student/me', { as: w.studentA1 });
    assert.equal(stuMe.status, 200);
    assert.equal(stuMe.body.data.linked, true);
    assert.equal(stuMe.body.data.student.id, String(fx.s1._id));
    assert.equal(stuMe.body.data.weeklyTrend.length, 3);

    const parMe = await http.get('/api/attendance-analytics/parent/children', { as: w.parentA1 });
    assert.equal(parMe.status, 200);
    assert.equal(parMe.body.data.children.length, 1);
    assert.equal(parMe.body.data.children[0].student.id, String(fx.s1._id));
    assert.equal(parMe.body.data.children[0].warning.code, 'CHILD_LOW_ATTENDANCE');
    assert.equal(parMe.body.data.children[0].enrolledBatches.length, 1);
  });
});
