// tests/api/assignment.crud.test.js
// Module 24 Sprint 03 — Assignment CRUD, Scheduling, Lifecycle, Concurrency & Tenant Isolation Tests.

const { describe, it, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const db = require('../helpers/db');
const api = require('../helpers/api');
const { build } = require('../helpers/world');
const { src } = require('../helpers/server');

const AcademicSession = src('models/AcademicSession');
const Assignment = src('models/Assignment');
const AssignmentSubmission = src('models/AssignmentSubmission');
const Batch = src('models/Batch');
const Course = src('models/Course');
const CourseSubject = src('models/CourseSubject');
const Student = src('models/Student');
const Subject = src('models/Subject');
const Tutor = src('models/Tutor');
const TutorBranchAssignment = src('models/TutorBranchAssignment');
const User = src('models/User');
const { reconcileAssignments } = src('jobs/assignmentScheduler');
const { registerAssignmentHook } = src('services/assignmentHooks.service');

let http;
let w;
let sessionA;
let courseA;
let subjectA;
let batchA1;
let batchA2;
let tutorProfile;
let studentDoc;

describe('Module 24 Sprint 03 — Assignment CRUD & Lifecycle APIs', () => {
  before(async () => {
    await db.connect();
    await db.syncIndexes(
      AcademicSession,
      Assignment,
      AssignmentSubmission,
      Batch,
      Course,
      CourseSubject,
      Student,
      Subject,
      Tutor,
      TutorBranchAssignment,
      User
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

    [sessionA, courseA, subjectA, studentDoc, tutorProfile] = await Promise.all([
      AcademicSession.create({
        instituteId: w.A._id,
        name: '2026-27',
        sessionCode: '2026-27',
        startDate: new Date('2026-04-01T00:00:00.000Z'),
        endDate: new Date('2027-03-31T00:00:00.000Z'),
        status: 'active',
        isCurrent: true,
        createdBy: w.ownerA._id,
      }),
      Course.create({ instituteId: w.A._id, name: 'JEE Foundation', courseCode: 'JEEF', createdBy: w.ownerA._id }),
      Subject.create({ instituteId: w.A._id, name: 'Mathematics', subjectCode: 'MATH', createdBy: w.ownerA._id }),
      Student.create({
        instituteId: w.A._id,
        branchId: w.a1._id,
        admissionNumber: 'ADM-2401',
        firstName: 'Aarav',
        email: 'aarav@test.local',
      }),
      Tutor.create({
        instituteId: w.A._id,
        tutorCode: 'TUT-2401',
        firstName: 'Neha',
        lastName: 'Sharma',
        email: 'neha@test.local',
        linkedUserId: w.tutorA1._id,
        status: 'active',
      }),
    ]);

    await User.updateOne({ _id: w.studentA1._id }, { $set: { linkedStudentId: studentDoc._id } });
    await CourseSubject.create({ instituteId: w.A._id, courseId: courseA._id, subjectId: subjectA._id, order: 1, createdBy: w.ownerA._id });
    await TutorBranchAssignment.create({ instituteId: w.A._id, tutorId: tutorProfile._id, branchId: w.a1._id, assignedBy: w.ownerA._id });

    batchA1 = await Batch.create({
      instituteId: w.A._id,
      branchId: w.a1._id,
      name: 'Morning Alpha',
      batchCode: 'ALPHA-1',
      students: [{ studentId: studentDoc._id }],
      tutors: [{ tutorId: tutorProfile._id }],
      createdBy: w.ownerA._id,
    });

    batchA2 = await Batch.create({
      instituteId: w.A._id,
      branchId: w.a2._id,
      name: 'North Beta',
      batchCode: 'BETA-2',
      createdBy: w.ownerA._id,
    });
  });

  it('creates, deduplicates, updates with optimistic concurrency, transitions lifecycle, and isolates tenants', async () => {
    const meta = await http.get('/api/assignments/meta', { as: w.tutorA1 });
    assert.equal(meta.status, 200);
    assert.equal(meta.body.data.batches.length, 1);
    assert.equal(meta.body.data.subjects.length, 1);

    // Unassigned batch rejected for tutor
    const unowned = await http.post('/api/assignments', {
      as: w.tutorA1,
      body: {
        title: 'Unauthorized North Batch Homework',
        batchIds: [String(batchA2._id)],
        maximumMarks: 25,
        dueAt: new Date(Date.now() + 86400000).toISOString(),
      },
    });
    assert.equal(unowned.status, 403);

    // Student cannot create assignment
    const stuCreate = await http.post('/api/assignments', {
      as: w.studentA1,
      body: {
        title: 'Student Forged Assignment',
        batchIds: [String(batchA1._id)],
        maximumMarks: 25,
        dueAt: new Date(Date.now() + 86400000).toISOString(),
      },
    });
    assert.equal(stuCreate.status, 403);

    // Tutor creates draft assignment
    const dueIso = new Date(Date.now() + 3 * 86400000).toISOString();
    const createRes = await http.post('/api/assignments', {
      as: w.tutorA1,
      body: {
        title: 'Quadratic Equations Sheet 01',
        description: 'Solve all odd-numbered problems.',
        instructions: 'Show step-by-step derivations.',
        branchId: String(w.a1._id),
        academicSessionId: String(sessionA._id),
        courseId: String(courseA._id),
        subjectId: String(subjectA._id),
        chapterNumber: 3,
        chapterTitle: 'Quadratic Equations',
        assignmentType: 'homework',
        batchIds: [String(batchA1._id)],
        maximumMarks: 40,
        passingMarks: 16,
        dueAt: dueIso,
        allowLateSubmission: true,
        status: 'draft',
        clientRequestId: 'asg-req-001',
      },
    });
    assert.equal(createRes.status, 201, JSON.stringify(createRes.body));
    const asg = createRes.body.data.assignment;
    assert.equal(asg.status, 'draft');
    assert.equal(asg.subject.name, 'Mathematics');
    assert.equal(asg.stats.totalStudents, 1);

    // Duplicate retry deduplicates cleanly
    const dupRes = await http.post('/api/assignments', {
      as: w.tutorA1,
      body: {
        title: 'Quadratic Equations Sheet 01',
        batchIds: [String(batchA1._id)],
        maximumMarks: 40,
        dueAt: dueIso,
        clientRequestId: 'asg-req-001',
      },
    });
    assert.equal(dupRes.status, 200);
    assert.equal(dupRes.body.data.deduplicated, true);
    assert.equal(dupRes.body.data.assignment._id, asg._id);

    // Optimistic concurrency update succeeds then stale timestamp returns 409
    const upOk = await http.patch(`/api/assignments/${asg._id}`, {
      as: w.tutorA1,
      body: {
        title: 'Quadratic Equations Sheet 01 (Revised)',
        expectedUpdatedAt: asg.updatedAt,
      },
    });
    assert.equal(upOk.status, 200);
    assert.equal(upOk.body.data.assignment.title, 'Quadratic Equations Sheet 01 (Revised)');

    const stale = await http.patch(`/api/assignments/${asg._id}`, {
      as: w.tutorA1,
      body: {
        title: 'Stale Overwrite Attempt',
        expectedUpdatedAt: asg.updatedAt,
      },
    });
    assert.equal(stale.status, 409);

    // Publish now & close & archive
    const events = [];
    const unsub = registerAssignmentHook('published', (evt) => events.push(evt));
    const pubRes = await http.post(`/api/assignments/${asg._id}/publish`, { as: w.tutorA1, body: {} });
    assert.equal(pubRes.status, 200);
    assert.equal(pubRes.body.data.assignment.status, 'published');
    assert.equal(events.length, 1);

    const closeRes = await http.post(`/api/assignments/${asg._id}/close`, { as: w.tutorA1, body: {} });
    assert.equal(closeRes.status, 200);
    assert.equal(closeRes.body.data.assignment.status, 'closed');

    // Cross-tenant isolation check
    const crossGet = await http.get(`/api/assignments/${asg._id}`, { as: w.ownerB });
    assert.equal(crossGet.status, 404);

    // Scheduled assignment reconciles idempotently when scheduledAt arrives
    const schedCreate = await http.post('/api/assignments', {
      as: w.ownerA,
      body: {
        title: 'Scheduled Calculus Quiz',
        batchIds: [String(batchA1._id)],
        maximumMarks: 20,
        dueAt: new Date(Date.now() + 5 * 86400000).toISOString(),
        status: 'scheduled',
        scheduledAt: new Date(Date.now() + 60000).toISOString(),
      },
    });
    assert.equal(schedCreate.status, 201);
    const schedId = schedCreate.body.data.assignment._id;

    // Backdate scheduledAt slightly and run idempotent scheduler twice
    await Assignment.updateOne({ _id: schedId }, { $set: { scheduledAt: new Date(Date.now() - 5000) } }).byTenant(w.A._id);
    const run1 = await reconcileAssignments({ instituteId: w.A._id, now: new Date() });
    const run2 = await reconcileAssignments({ instituteId: w.A._id, now: new Date() });
    assert.equal(run1.publishedCount, 1);
    assert.equal(run2.publishedCount, 0);
    assert.equal(events.length, 2);
    unsub();

    // Archive and delete draft/archived assignment
    const archRes = await http.post(`/api/assignments/${asg._id}/archive`, { as: w.ownerA, body: {} });
    assert.equal(archRes.status, 200);
    assert.equal(archRes.body.data.assignment.status, 'archived');

    const delRes = await http.delete(`/api/assignments/${asg._id}`, { as: w.ownerA });
    assert.equal(delRes.status, 200);
    const afterDel = await http.get(`/api/assignments/${asg._id}`, { as: w.ownerA });
    assert.equal(afterDel.status, 404);
  });
});
