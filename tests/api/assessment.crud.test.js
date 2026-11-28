// tests/api/assessment.crud.test.js
// Module 29 Sprint 03 & 04 — Assessment CRUD, Academic Scope, Batch Assignment & Concurrency API Tests.

const { describe, it, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const db = require('../helpers/db');
const api = require('../helpers/api');
const { build } = require('../helpers/world');
const { src } = require('../helpers/server');

const AcademicSession = src('models/AcademicSession');
const Assessment = src('models/Assessment');
const AssessmentQuestion = src('models/AssessmentQuestion');
const Batch = src('models/Batch');
const Course = src('models/Course');
const CourseSubject = src('models/CourseSubject');
const Student = src('models/Student');
const Subject = src('models/Subject');
const Tutor = src('models/Tutor');
const TutorBranchAssignment = src('models/TutorBranchAssignment');
const User = src('models/User');

let http;
let w;
let sessionA;
let courseA;
let subjectA;
let subjectUnlinked;
let batchA1;
let batchA2;
let tutorProfile;
let studentA;

describe('Module 29 Sprints 03–04 — Assessment CRUD, Academic Mapping & Batch Assignment', () => {
  before(async () => {
    await db.connect();
    await db.syncIndexes(
      AcademicSession,
      Assessment,
      AssessmentQuestion,
      Batch,
      Course,
      CourseSubject,
      Student,
      Subject,
      Tutor,
      TutorBranchAssignment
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

    [sessionA, courseA, subjectA, subjectUnlinked, tutorProfile, studentA] = await Promise.all([
      AcademicSession.create({
        instituteId: w.A._id,
        name: '2026-27',
        sessionCode: '26-27',
        startDate: new Date('2026-04-01'),
        endDate: new Date('2027-03-31'),
        status: 'active',
        isCurrent: true,
        createdBy: w.ownerA._id,
      }),
      Course.create({ instituteId: w.A._id, name: 'JEE Main', courseCode: 'JEE', createdBy: w.ownerA._id }),
      Subject.create({ instituteId: w.A._id, name: 'Chemistry', subjectCode: 'CHEM', createdBy: w.ownerA._id }),
      Subject.create({ instituteId: w.A._id, name: 'Biology', subjectCode: 'BIO', createdBy: w.ownerA._id }),
      Tutor.create({
        instituteId: w.A._id,
        tutorCode: 'TUT-2903',
        firstName: 'Rakesh',
        lastName: 'Verma',
        email: 'rakesh29@test.local',
        linkedUserId: w.tutorA1._id,
        status: 'active',
      }),
      Student.create({
        instituteId: w.A._id,
        branchId: w.a1._id,
        admissionNumber: 'STU-2903',
        firstName: 'Asha',
        lastName: 'Das',
        email: 'asha2903@test.local',
        phone: '9876543210',
        status: 'active',
        createdBy: w.ownerA._id,
      }),
    ]);

    await User.updateOne({ _id: w.studentA1._id }, { $set: { linkedStudentId: studentA._id } });

    await CourseSubject.create({
      instituteId: w.A._id,
      courseId: courseA._id,
      subjectId: subjectA._id,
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
        name: 'JEE Alpha',
        batchCode: 'JEE-A1',
        tutors: [{ tutorId: tutorProfile._id, assignedBy: w.ownerA._id }],
        students: [{ studentId: studentA._id, enrolledBy: w.ownerA._id }],
        createdBy: w.ownerA._id,
      }),
      Batch.create({
        instituteId: w.A._id,
        branchId: w.a2._id,
        name: 'JEE Beta (Unassigned)',
        batchCode: 'JEE-A2',
        createdBy: w.ownerA._id,
      }),
    ]);
  });

  it('creates draft assessments idempotently, rejects unlinked syllabus/unassigned batches, and enforces optimistic locking', async () => {
    // Metadata loads for authorized tutor
    const metaRes = await http.get('/api/assessments/meta', { as: w.tutorA1 });
    assert.equal(metaRes.status, 200);
    assert.equal(metaRes.body.data.batches.length, 1);

    // Reject tutor assigning unlinked course+subject
    const unlinkedRes = await http.post('/api/assessments', {
      as: w.tutorA1,
      body: {
        branchId: String(w.a1._id),
        courseId: String(courseA._id),
        subjectId: String(subjectUnlinked._id),
        batchIds: [String(batchA1._id)],
        title: 'Bad Syllabus Test',
      },
    });
    assert.equal(unlinkedRes.status, 400);
    assert.equal(unlinkedRes.body.code, 'INVALID_ACADEMIC_REFERENCE');

    // Reject tutor assigning batch they do not teach
    const unassignedBatchRes = await http.post('/api/assessments', {
      as: w.tutorA1,
      body: {
        batchIds: [String(batchA2._id)],
        title: 'Unauthorized Batch Test',
      },
    });
    assert.equal(unassignedBatchRes.status, 403);

    // Valid idempotent draft creation
    const reqBody = {
      branchId: String(w.a1._id),
      academicSessionId: String(sessionA._id),
      courseId: String(courseA._id),
      subjectId: String(subjectA._id),
      chapterNumbers: [1, 2],
      topics: ['Thermodynamics', 'Equilibrium'],
      batchIds: [String(batchA1._id)],
      assessmentType: 'unit_test',
      title: 'Chemistry Unit Test 1',
      durationMinutes: 45,
      clientRequestId: 'asm-idem-01',
    };
    const c1 = await http.post('/api/assessments', { as: w.tutorA1, body: reqBody });
    assert.equal(c1.status, 201, JSON.stringify(c1.body));
    const c2 = await http.post('/api/assessments', { as: w.tutorA1, body: reqBody });
    assert.equal(c2.status, 200);
    assert.equal(c2.body.data.deduplicated, true);
    assert.equal(c2.body.data.assessment._id, c1.body.data.assessment._id);

    const asm = c1.body.data.assessment;

    // Student cannot see draft assessments or create them
    assert.equal((await http.post('/api/assessments', { as: w.studentA1, body: { title: 'Hacked Exam' } })).status, 403);
    assert.equal((await http.get(`/api/assessments/${asm._id}`, { as: w.studentA1 })).status, 404);
    const stuList = await http.get('/api/assessments', { as: w.studentA1 });
    assert.equal(stuList.status, 200);
    assert.equal(stuList.body.data.items.length, 0);

    // Optimistic concurrency conflict check
    const okUpd = await http.patch(`/api/assessments/${asm._id}`, {
      as: w.tutorA1,
      body: { title: 'Chemistry Unit Test 1 Revised', expectedUpdatedAt: asm.updatedAt },
    });
    assert.equal(okUpd.status, 200);

    const staleUpd = await http.patch(`/api/assessments/${asm._id}`, {
      as: w.tutorA1,
      body: { title: 'Stale Overwrite', expectedUpdatedAt: asm.updatedAt },
    });
    assert.equal(staleUpd.status, 409);
    assert.equal(staleUpd.body.code, 'CONCURRENT_MODIFICATION');

    // Cross-institute isolation
    assert.equal((await http.get(`/api/assessments/${asm._id}`, { as: w.ownerB })).status, 404);
  });
});
