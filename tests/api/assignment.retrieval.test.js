// tests/api/assignment.retrieval.test.js
// Module 24 Sprint 04 — Student & Parent Assignment Retrieval, Visibility Windows, Derived Status & Revocation Tests.

const { describe, it, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const db = require('../helpers/db');
const api = require('../helpers/api');
const { build } = require('../helpers/world');
const { src } = require('../helpers/server');

const Assignment = src('models/Assignment');
const AssignmentSubmission = src('models/AssignmentSubmission');
const Batch = src('models/Batch');
const Parent = src('models/Parent');
const Student = src('models/Student');
const StudentGuardian = src('models/StudentGuardian');
const Subject = src('models/Subject');
const User = src('models/User');

let http;
let w;
let studentDoc;
let peerStudent;
let parentDoc;
let subjectDoc;
let batchA1;
let batchOther;

describe('Module 24 Sprint 04 — Student & Parent Assignment Retrieval', () => {
  before(async () => {
    await db.connect();
    await db.syncIndexes(Assignment, AssignmentSubmission, Batch, Parent, Student, StudentGuardian, Subject, User);
    http = await api.start();
  });

  after(async () => {
    await http.stop();
    await db.disconnect();
  });

  beforeEach(async () => {
    await db.clear();
    w = await build({ subscriptions: true });

    [subjectDoc, studentDoc, peerStudent, parentDoc] = await Promise.all([
      Subject.create({ instituteId: w.A._id, name: 'Physics', subjectCode: 'PHY', createdBy: w.ownerA._id }),
      Student.create({
        instituteId: w.A._id,
        branchId: w.a1._id,
        admissionNumber: 'ADM-2410',
        firstName: 'Diya',
        lastName: 'Nair',
        email: 'diya@test.local',
      }),
      Student.create({
        instituteId: w.A._id,
        branchId: w.a2._id,
        admissionNumber: 'ADM-2411',
        firstName: 'Rohan',
        lastName: 'Verma',
        email: 'rohan@test.local',
      }),
      Parent.create({
        instituteId: w.A._id,
        firstName: 'Sanjay',
        lastName: 'Nair',
        email: 'sanjay@test.local',
        linkedUserId: w.parentA1._id,
      }),
    ]);

    await User.updateOne({ _id: w.studentA1._id }, { $set: { linkedStudentId: studentDoc._id } });
    await StudentGuardian.create({
      instituteId: w.A._id,
      studentId: studentDoc._id,
      parentId: parentDoc._id,
      relationshipType: 'FATHER',
      isPrimary: true,
      createdBy: w.ownerA._id,
    });

    batchA1 = await Batch.create({
      instituteId: w.A._id,
      branchId: w.a1._id,
      name: 'NEET Batch A1',
      batchCode: 'NEET-A1',
      students: [{ studentId: studentDoc._id }],
      createdBy: w.ownerA._id,
    });

    batchOther = await Batch.create({
      instituteId: w.A._id,
      branchId: w.a2._id,
      name: 'NEET Batch A2',
      batchCode: 'NEET-A2',
      students: [{ studentId: peerStudent._id }],
      createdBy: w.ownerA._id,
    });
  });

  it('scopes assignments by batch/availableFrom/dueAt, filters derived statuses, and revokes unlinked parent/removed batch access', async () => {
    const now = Date.now();
    // 1. Active upcoming homework
    const pendingRes = await http.post('/api/assignments', {
      as: w.ownerA,
      body: {
        title: 'Electrostatics Practice Sheet',
        subjectId: String(subjectDoc._id),
        batchIds: [String(batchA1._id)],
        maximumMarks: 30,
        dueAt: new Date(now + 2 * 86400000).toISOString(),
        status: 'published',
      },
    });
    assert.equal(pendingRes.status, 201);

    // 2. Overdue published assignment (no submission yet)
    const overdueAsg = await Assignment.create({
      instituteId: w.A._id,
      branchId: w.a1._id,
      title: 'Optics Past Deadline Task',
      subjectId: subjectDoc._id,
      batchIds: [batchA1._id],
      maximumMarks: 20,
      dueAt: new Date(now - 3600000),
      status: 'published',
      publishedAt: new Date(now - 86400000),
      createdBy: w.ownerA._id,
    });

    // 3. Draft / Future availableFrom / Other batch (should NOT appear)
    const futureAsg = await Assignment.create({
      instituteId: w.A._id,
      branchId: w.a1._id,
      title: 'Future Unlock Assignment',
      batchIds: [batchA1._id],
      maximumMarks: 10,
      availableFrom: new Date(now + 86400000),
      dueAt: new Date(now + 5 * 86400000),
      status: 'published',
      publishedAt: new Date(),
      createdBy: w.ownerA._id,
    });
    await Assignment.create({
      instituteId: w.A._id,
      branchId: w.a2._id,
      title: 'Other Batch Hidden Task',
      batchIds: [batchOther._id],
      maximumMarks: 10,
      dueAt: new Date(now + 86400000),
      status: 'published',
      publishedAt: new Date(),
      createdBy: w.ownerA._id,
    });
    await Assignment.create({
      instituteId: w.A._id,
      branchId: w.a1._id,
      title: 'Draft Unpublished Task',
      batchIds: [batchA1._id],
      maximumMarks: 10,
      dueAt: new Date(now + 86400000),
      status: 'draft',
      createdBy: w.ownerA._id,
    });

    // Student retrieval verifies summary + exclusion of future/other-batch/draft
    const stuFeed = await http.get('/api/assignments/student/my', { as: w.studentA1 });
    assert.equal(stuFeed.status, 200, JSON.stringify(stuFeed.body));
    assert.equal(stuFeed.body.data.assignments.length, 2);
    assert.equal(stuFeed.body.data.summary.pending, 1);
    assert.equal(stuFeed.body.data.summary.overdue, 1);

    // Filter by studentStatus=overdue
    const overdueOnly = await http.get('/api/assignments/student/my?studentStatus=overdue', { as: w.studentA1 });
    assert.equal(overdueOnly.status, 200);
    assert.equal(overdueOnly.body.data.assignments.length, 1);
    assert.equal(overdueOnly.body.data.assignments[0]._id, String(overdueAsg._id));

    // Direct GET on future availableFrom is forbidden
    const directFuture = await http.get(`/api/assignments/${futureAsg._id}`, { as: w.studentA1 });
    assert.equal(directFuture.status, 403);

    // Parent retrieval shows linked child assignments and evaluated marks
    await AssignmentSubmission.create({
      instituteId: w.A._id,
      assignmentId: overdueAsg._id,
      studentId: studentDoc._id,
      submittedByUserId: w.studentA1._id,
      attemptNumber: 1,
      submissionType: 'text',
      textResponse: 'Submitted answers',
      status: 'evaluated',
      marksAwarded: 18,
      teacherFeedback: 'Good work!',
      evaluatedBy: w.ownerA._id,
      evaluatedAt: new Date(),
    });

    const parentFeed = await http.get('/api/assignments/parent/my-students', { as: w.parentA1 });
    assert.equal(parentFeed.status, 200, JSON.stringify(parentFeed.body));
    assert.equal(parentFeed.body.data.children.length, 1);
    assert.equal(parentFeed.body.data.summary.evaluated, 1);
    const evalItem = parentFeed.body.data.assignments.find((a) => a._id === String(overdueAsg._id));
    assert.equal(evalItem.childSubmissions[0].submission.marksAwarded, 18);

    // Unlink guardian relationship -> immediate revocation
    await StudentGuardian.updateOne(
      { studentId: studentDoc._id, parentId: parentDoc._id },
      { $set: { status: 'unlinked', unlinkedAt: new Date() } }
    ).byTenant(w.A._id);

    const parentAfterUnlink = await http.get('/api/assignments/parent/my-students', { as: w.parentA1 });
    assert.equal(parentAfterUnlink.status, 200);
    assert.equal(parentAfterUnlink.body.data.assignments.length, 0);

    // Unenroll student from batch -> batch assignments no longer accessible
    await Batch.updateOne({ _id: batchA1._id }, { $set: { students: [] } }).byTenant(w.A._id);
    const stuAfterUnenroll = await http.get('/api/assignments/student/my', { as: w.studentA1 });
    assert.equal(stuAfterUnenroll.status, 200);
    assert.equal(stuAfterUnenroll.body.data.assignments.length, 0);
  });
});
