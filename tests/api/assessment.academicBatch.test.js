// tests/api/assessment.academicBatch.test.js
// Module 29 Sprint 04 — Academic Filtering (Chapter/Topic/Syllabus), Batch Isolation & Role-Scoped Summary Tests.

const { describe, it, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const db = require('../helpers/db');
const api = require('../helpers/api');
const { build } = require('../helpers/world');
const { src } = require('../helpers/server');

const Assessment = src('models/Assessment');
const Batch = src('models/Batch');
const Course = src('models/Course');
const CourseSubject = src('models/CourseSubject');
const Subject = src('models/Subject');
const Tutor = src('models/Tutor');
const TutorBranchAssignment = src('models/TutorBranchAssignment');

let http;
let w;
let courseA;
let subjectPhy;
let batchA1;
let batchA2;
let tutorProfile;

describe('Module 29 Sprint 04 — Academic Mapping, Filtering & Batch Scope Enforcement', () => {
  before(async () => {
    await db.connect();
    await db.syncIndexes(Assessment, Batch, Course, CourseSubject, Subject, Tutor, TutorBranchAssignment);
    http = await api.start();
  });

  after(async () => {
    await http.stop();
    await db.disconnect();
  });

  beforeEach(async () => {
    await db.clear();
    w = await build({ subscriptions: true });

    [courseA, subjectPhy, tutorProfile] = await Promise.all([
      Course.create({ instituteId: w.A._id, name: 'NEET', courseCode: 'NEET', createdBy: w.ownerA._id }),
      Subject.create({ instituteId: w.A._id, name: 'Physics', subjectCode: 'PHY', createdBy: w.ownerA._id }),
      Tutor.create({
        instituteId: w.A._id,
        tutorCode: 'TUT-2904',
        firstName: 'Sita',
        lastName: 'Ram',
        email: 'sita2904@test.local',
        linkedUserId: w.tutorA1._id,
        status: 'active',
      }),
    ]);

    await CourseSubject.create({
      instituteId: w.A._id,
      courseId: courseA._id,
      subjectId: subjectPhy._id,
      order: 1,
      assignedBy: w.ownerA._id,
    });
    await TutorBranchAssignment.create({
      instituteId: w.A._id,
      tutorId: tutorProfile._id,
      branchId: w.a1._id,
      assignedBy: w.ownerA._id,
    });

    [batchA1, batchA2] = await Promise.all([
      Batch.create({
        instituteId: w.A._id,
        branchId: w.a1._id,
        name: 'NEET Morning',
        batchCode: 'NEET-M',
        tutors: [{ tutorId: tutorProfile._id, assignedBy: w.ownerA._id }],
        createdBy: w.ownerA._id,
      }),
      Batch.create({
        instituteId: w.A._id,
        branchId: w.a2._id,
        name: 'NEET North',
        batchCode: 'NEET-N',
        createdBy: w.ownerA._id,
      }),
    ]);
  });

  it('enforces branch admin batch boundaries, filters by chapter/topic/batch, and scopes summary counts', async () => {
    // Owner creates one in a1 (NEET-M) and one in a2 (NEET-N)
    const a1Res = await http.post('/api/assessments', {
      as: w.ownerA,
      body: {
        branchId: String(w.a1._id),
        courseId: String(courseA._id),
        subjectId: String(subjectPhy._id),
        batchIds: [String(batchA1._id)],
        chapterNumbers: [3, 4],
        topics: ['Kinematics', 'Projectile Motion'],
        assessmentType: 'practice_test',
        title: 'Kinematics Practice Sheet',
      },
    });
    assert.equal(a1Res.status, 201);

    const a2Res = await http.post('/api/assessments', {
      as: w.ownerA,
      body: {
        branchId: String(w.a2._id),
        courseId: String(courseA._id),
        subjectId: String(subjectPhy._id),
        batchIds: [String(batchA2._id)],
        chapterNumbers: [7],
        topics: ['Rotational Mechanics'],
        assessmentType: 'mock_exam',
        title: 'Rotation Full Mock',
      },
    });
    assert.equal(a2Res.status, 201);

    // Branch admin a1 cannot create or query in unassigned branch a2
    assert.equal(
      (await http.get(`/api/assessments/summary?branchId=${w.a2._id}`, { as: w.adminA1 })).status,
      403
    );
    assert.equal(
      (await http.post('/api/assessments', {
        as: w.adminA1,
        body: { branchId: String(w.a1._id), batchIds: [String(batchA2._id)], title: 'Cross branch batch' },
      })).status,
      400
    );

    // Chapter & topic filters on owner list
    const chList = await http.get('/api/assessments?chapterNumber=3&topic=Projectile', { as: w.ownerA });
    assert.equal(chList.status, 200);
    assert.equal(chList.body.data.items.length, 1);
    assert.equal(chList.body.data.items[0].title, 'Kinematics Practice Sheet');

    // Summary scopes cleanly per role
    const ownerSum = await http.get('/api/assessments/summary', { as: w.ownerA });
    assert.equal(ownerSum.status, 200);
    assert.equal(ownerSum.body.data.total, 2);

    const tutorSum = await http.get('/api/assessments/summary', { as: w.tutorA1 });
    assert.equal(tutorSum.status, 200);
    assert.equal(tutorSum.body.data.total, 1);

    const adminSum = await http.get('/api/assessments/summary', { as: w.adminA1 });
    assert.equal(adminSum.status, 200);
    assert.equal(adminSum.body.data.total, 1);
  });
});
