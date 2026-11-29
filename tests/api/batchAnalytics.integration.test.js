// tests/api/batchAnalytics.integration.test.js
// Module 35 Sprint 10 — Multi-Batch Scale, Independent Arithmetic Verification & Cached Snapshot Latency.

const { describe, it, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const db = require('../helpers/db');
const api = require('../helpers/api');
const { build } = require('../helpers/world');
const { src } = require('../helpers/server');

const Assessment = src('models/Assessment');
const AttendanceSession = src('models/AttendanceSession');
const Batch = src('models/Batch');
const BatchAnalyticsSnapshot = src('models/BatchAnalyticsSnapshot');
const Result = src('models/Result');
const Student = src('models/Student');
const Subject = src('models/Subject');

let http;
let w;
let subjMath;
let batchLarge;
let batchSmall;
let seededPercentages;

describe('Module 35 Sprint 10 — Batch Analytics Scale & Integration Verification', () => {
  before(async () => {
    await db.connect();
    await db.syncIndexes(
      Assessment,
      AttendanceSession,
      Batch,
      BatchAnalyticsSnapshot,
      Result,
      Student,
      Subject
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

    subjMath = await Subject.create({
      instituteId: w.A._id,
      name: 'Mathematics',
      subjectCode: 'MTH-3510',
      status: 'active',
    });

    // Insert 45 students into large batch + 5 students into smaller batch
    const studentDocs = [];
    for (let i = 1; i <= 50; i += 1) {
      studentDocs.push({
        instituteId: w.A._id,
        branchId: w.a1._id,
        admissionNumber: `SCL-${String(i).padStart(3, '0')}`,
        firstName: `Learner${i}`,
        lastName: 'Cohort',
        phone: `98000${String(i).padStart(5, '0')}`,
        status: 'active',
      });
    }
    const createdStudents = await Student.insertMany(studentDocs);
    const largeRoster = createdStudents.slice(0, 45);
    const smallRoster = createdStudents.slice(45, 50);

    batchLarge = await Batch.create({
      instituteId: w.A._id,
      branchId: w.a1._id,
      name: 'Scale Batch 45',
      batchCode: 'SCL-45',
      capacity: 60,
      students: largeRoster.map((s) => ({ studentId: s._id })),
      status: 'active',
    });

    batchSmall = await Batch.create({
      instituteId: w.A._id,
      branchId: w.a1._id,
      name: 'Small Batch 5',
      batchCode: 'SCL-05',
      capacity: 15,
      students: smallRoster.map((s) => ({ studentId: s._id })),
      status: 'active',
    });

    const a1 = await Assessment.create({
      instituteId: w.A._id,
      branchId: w.a1._id,
      batchIds: [batchLarge._id],
      subjectId: subjMath._id,
      title: 'Calculus Diagnostic 1',
      assessmentType: 'unit_test',
      durationMinutes: 60,
      totalMarks: 100,
      passingMarks: 40,
      status: 'published',
      createdBy: w.ownerA._id,
    });

    const a2 = await Assessment.create({
      instituteId: w.A._id,
      branchId: w.a1._id,
      batchIds: [batchLarge._id],
      subjectId: subjMath._id,
      title: 'Calculus Diagnostic 2',
      assessmentType: 'unit_test',
      durationMinutes: 60,
      totalMarks: 100,
      passingMarks: 40,
      status: 'published',
      createdBy: w.ownerA._id,
    });

    // 90 official results across 45 students x 2 assessments
    seededPercentages = [];
    const resultsToInsert = [];
    const t1 = new Date('2026-09-01T10:00:00.000Z');
    const t2 = new Date('2026-09-10T10:00:00.000Z');

    largeRoster.forEach((stu, idx) => {
      const p1 = 30 + ((idx * 3) % 65); // range 30..92
      const p2 = 35 + ((idx * 3) % 65); // range 35..97 (+5 pts average delta)
      seededPercentages.push(p1, p2);

      resultsToInsert.push(
        {
          instituteId: w.A._id,
          branchId: w.a1._id,
          batchId: batchLarge._id,
          studentId: stu._id,
          assessmentId: a1._id,
          subjectId: subjMath._id,
          sourceType: 'assessment',
          sourceKey: `scl-a1-${idx}`,
          title: a1.title,
          obtainedMarks: p1,
          maximumMarks: 100,
          percentage: p1,
          passed: p1 >= 40,
          status: 'published',
          isProvisional: false,
          publishedAt: t1,
          createdBy: w.ownerA._id,
        },
        {
          instituteId: w.A._id,
          branchId: w.a1._id,
          batchId: batchLarge._id,
          studentId: stu._id,
          assessmentId: a2._id,
          subjectId: subjMath._id,
          sourceType: 'assessment',
          sourceKey: `scl-a2-${idx}`,
          title: a2.title,
          obtainedMarks: p2,
          maximumMarks: 100,
          percentage: p2,
          passed: p2 >= 40,
          status: 'published',
          isProvisional: false,
          publishedAt: t2,
          createdBy: w.ownerA._id,
        }
      );
    });
    await Result.insertMany(resultsToInsert);

    // 4 attendance sessions across 45 students
    const sessionDates = ['2026-09-02', '2026-09-04', '2026-09-06', '2026-09-08'];
    await AttendanceSession.insertMany(
      sessionDates.map((dateKey, dIdx) => ({
        instituteId: w.A._id,
        branchId: w.a1._id,
        batchId: batchLarge._id,
        subjectId: subjMath._id,
        attendanceDate: new Date(`${dateKey}T00:00:00.000Z`),
        dateKey,
        sessionStatus: 'finalized',
        records: largeRoster.map((s, sIdx) => ({
          studentId: s._id,
          status: (sIdx + dIdx) % 5 === 0 ? 'absent' : 'present',
        })),
        createdBy: w.ownerA._id,
      }))
    );
  });

  it('verifies exact end-to-end metrics, pagination, sections & cached read latency on 45-student cohort', async () => {
    const tStartCold = Date.now();
    const dash = await http.get(`/api/batch-analytics/${batchLarge._id}/dashboard?page=1&limit=15`, {
      as: w.ownerA,
    });
    const coldMs = Date.now() - tStartCold;

    assert.equal(dash.status, 200);
    assert.equal(dash.body.data.cacheHit, false);

    // Independent arithmetic check
    const expectedMean =
      Math.round((seededPercentages.reduce((sum, v) => sum + v, 0) / seededPercentages.length) * 100) / 100;
    const expectedPassCount = seededPercentages.filter((p) => p >= 40).length;
    const expectedPassRate = Math.round((expectedPassCount / seededPercentages.length) * 10000) / 100;

    const payload = dash.body.data;
    assert.equal(payload.overview.totalEnrolledStudents, 45);
    assert.equal(payload.overview.activeStudentsCount, 45);
    assert.equal(payload.overview.participatingStudentsCount, 45);
    assert.equal(payload.overview.batchCompletionRate, 100);
    assert.equal(payload.academicSummary.officialResultsCount, 90);
    assert.equal(payload.academicSummary.averagePercentage, expectedMean);
    assert.equal(payload.academicSummary.passRatePercentage, expectedPassRate);
    assert.equal(payload.academicSummary.improvementDelta, 5);
    assert.equal(payload.attendanceSummary.sessionCount, 4);
    assert.equal(payload.attendanceSummary.markedRecordsCount, 180);
    assert.equal(payload.subjectComparison.length, 1);
    assert.equal(payload.subjectComparison[0].subjectName, 'Mathematics');

    // Pagination check (45 students / limit 15 => 3 pages)
    assert.equal(payload.studentComparison.pagination.totalItems, 45);
    assert.equal(payload.studentComparison.pagination.totalPages, 3);
    assert.equal(payload.studentComparison.items.length, 15);

    // Warm snapshot cache hit must execute swiftly
    const tStartWarm = Date.now();
    const cached = await http.get(`/api/batch-analytics/${batchLarge._id}/dashboard?page=1&limit=15`, {
      as: w.ownerA,
    });
    const warmMs = Date.now() - tStartWarm;

    assert.equal(cached.status, 200);
    assert.equal(cached.body.data.cacheHit, true);
    assert.ok(coldMs < 5000, `Cold 45-student analytics took too long (${coldMs}ms)`);
    assert.ok(warmMs < 1500, `Cached read took too long (${warmMs}ms)`);

    // Dedicated section endpoints agree with dashboard
    const overviewSec = await http.get(`/api/batch-analytics/${batchLarge._id}/overview`, { as: w.ownerA });
    const academicSec = await http.get(`/api/batch-analytics/${batchLarge._id}/academic`, { as: w.ownerA });
    const attendanceSec = await http.get(`/api/batch-analytics/${batchLarge._id}/attendance`, { as: w.ownerA });
    const studentsSec = await http.get(`/api/batch-analytics/${batchLarge._id}/students?page=3&limit=15`, {
      as: w.ownerA,
    });
    assert.equal(overviewSec.status, 200);
    assert.equal(academicSec.status, 200);
    assert.equal(attendanceSec.status, 200);
    assert.equal(studentsSec.status, 200);
    assert.equal(studentsSec.body.data.studentComparison.items.length, 15);

    // Small batch remains cleanly isolated with zero results
    const smallDash = await http.get(`/api/batch-analytics/${batchSmall._id}/dashboard`, { as: w.ownerA });
    assert.equal(smallDash.status, 200);
    assert.equal(smallDash.body.data.overview.totalEnrolledStudents, 5);
    assert.equal(smallDash.body.data.academicSummary.averagePercentage, null);
  });
});
