// tests/api/studentAnalytics.staff.test.js
// Module 34 Sprint 08 — Staff Scoped Student Directory & Teacher/BranchAdmin/Owner Analytics Inspection Tests.

const { describe, it, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const db = require('../helpers/db');
const api = require('../helpers/api');
const { build } = require('../helpers/world');
const f = require('../helpers/factories');
const { src } = require('../helpers/server');

const Batch = src('models/Batch');
const Result = src('models/Result');
const Student = src('models/Student');
const StudentAnalyticsSnapshot = src('models/StudentAnalyticsSnapshot');
const Tutor = src('models/Tutor');
const TutorBranchAssignment = src('models/TutorBranchAssignment');
const User = src('models/User');

let http;
let w;
let stuA1InBatch;
let stuA1OutsideBatch;
let stuA2Branch;

describe('Module 34 Sprint 08 — Teacher & Admin Student Analytics Scoping', () => {
  before(async () => {
    await db.connect();
    await db.syncIndexes(Batch, Result, Student, StudentAnalyticsSnapshot, Tutor, TutorBranchAssignment, User);
    http = await api.start();
  });

  after(async () => {
    await http.stop();
    await db.disconnect();
  });

  beforeEach(async () => {
    await db.clear();
    w = await build({ subscriptions: true });

    const [tRec, s1, s2, s3] = await Promise.all([
      Tutor.create({
        instituteId: w.A._id,
        tutorCode: 'TUT-3408',
        firstName: 'Siddharth',
        lastName: 'Rao',
        email: 'sid3408@test.local',
        linkedUserId: w.tutorA1._id,
        status: 'active',
        createdBy: w.ownerA._id,
      }),
      f.createStudent(w.A._id, w.a1._id, { firstName: 'Assigned', lastName: 'Stu', admissionNumber: 'ADM-3481' }),
      f.createStudent(w.A._id, w.a1._id, { firstName: 'Unassigned', lastName: 'Stu', admissionNumber: 'ADM-3482' }),
      f.createStudent(w.A._id, w.a2._id, { firstName: 'BranchTwo', lastName: 'Stu', admissionNumber: 'ADM-3483' }),
    ]);
    stuA1InBatch = s1;
    stuA1OutsideBatch = s2;
    stuA2Branch = s3;

    await TutorBranchAssignment.create({
      instituteId: w.A._id,
      tutorId: tRec._id,
      branchId: w.a1._id,
      status: 'active',
      assignedBy: w.ownerA._id,
    });

    await Batch.create({
      instituteId: w.A._id,
      branchId: w.a1._id,
      name: 'Tutor Batch',
      batchCode: 'TB-3408',
      tutors: [{ tutorId: tRec._id }],
      students: [{ studentId: stuA1InBatch._id }],
      status: 'active',
      createdBy: w.ownerA._id,
    });

    await Result.create([
      {
        instituteId: w.A._id,
        branchId: w.a1._id,
        studentId: stuA1InBatch._id,
        sourceType: 'assessment',
        sourceKey: 'st8-pub',
        title: 'Published Exam',
        obtainedMarks: 80,
        maximumMarks: 100,
        percentage: 80,
        passed: true,
        status: 'published',
        publishedAt: new Date(),
        createdBy: w.ownerA._id,
        updatedBy: w.ownerA._id,
      },
      {
        instituteId: w.A._id,
        branchId: w.a1._id,
        studentId: stuA1InBatch._id,
        sourceType: 'assessment',
        sourceKey: 'st8-fin',
        title: 'Finalized Not Published',
        obtainedMarks: 60,
        maximumMarks: 100,
        percentage: 60,
        passed: true,
        status: 'finalized',
        finalizedAt: new Date(),
        createdBy: w.ownerA._id,
        updatedBy: w.ownerA._id,
      },
    ]);
  });

  it('scopes student selector & dashboard views cleanly across Owner, BranchAdmin & Tutor', async () => {
    const ownerList = await http.get('/api/student-analytics/students', { as: w.ownerA });
    assert.equal(ownerList.status, 200);
    assert.equal(ownerList.body.data.items.length, 3);

    const admin1List = await http.get('/api/student-analytics/students', { as: w.adminA1 });
    assert.equal(admin1List.status, 200);
    assert.equal(admin1List.body.data.items.length, 2); // branch a1 only

    const tutorList = await http.get('/api/student-analytics/students', { as: w.tutorA1 });
    assert.equal(tutorList.status, 200);
    assert.equal(tutorList.body.data.items.length, 1);
    assert.equal(tutorList.body.data.items[0]._id, String(stuA1InBatch._id));

    // Tutor sees both finalized + published by default (70%), or published-only (80%) when toggled off
    const tAll = await http.get(`/api/student-analytics/students/${stuA1InBatch._id}`, { as: w.tutorA1 });
    assert.equal(tAll.status, 200);
    assert.equal(tAll.body.data.overview.officialOverview.averagePercentage, 70);

    const tPubOnly = await http.get(
      `/api/student-analytics/students/${stuA1InBatch._id}?includeUnpublishedFinalized=false`,
      { as: w.tutorA1 }
    );
    assert.equal(tPubOnly.status, 200);
    assert.equal(tPubOnly.body.data.overview.officialOverview.averagePercentage, 80);

    // Out-of-scope probes return 404
    assert.equal((await http.get(`/api/student-analytics/students/${stuA1OutsideBatch._id}`, { as: w.tutorA1 })).status, 404);
    assert.equal((await http.get(`/api/student-analytics/students/${stuA2Branch._id}`, { as: w.adminA1 })).status, 404);
  });
});
