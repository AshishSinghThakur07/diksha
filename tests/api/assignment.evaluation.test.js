/* global FormData, Blob */
// tests/api/assignment.evaluation.test.js
// Module 24 Sprint 06 — Teacher Evaluation, Marks Validation, Audit History, Resubmission Requests & File Access Tests.

const { describe, it, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const db = require('../helpers/db');
const api = require('../helpers/api');
const { build } = require('../helpers/world');
const f = require('../helpers/factories');
const { src } = require('../helpers/server');

const Assignment = src('models/Assignment');
const AssignmentSubmission = src('models/AssignmentSubmission');
const Batch = src('models/Batch');
const File = src('models/File');
const Parent = src('models/Parent');
const StorageQuota = src('models/StorageQuota');
const Student = src('models/Student');
const StudentGuardian = src('models/StudentGuardian');
const Tutor = src('models/Tutor');
const TutorBranchAssignment = src('models/TutorBranchAssignment');
const User = src('models/User');
const { generateToken } = src('utils/jwt');
const { registerAssignmentHook } = src('services/assignmentHooks.service');

const SAMPLE_PDF = Buffer.from('%PDF-1.4\n%Evaluation Test\n');

const uploadAssignmentFile = async (baseUrl, user, name = 'solution.pdf') => {
  const form = new FormData();
  form.append('file', new Blob([SAMPLE_PDF], { type: 'application/pdf' }), name);
  form.append('category', 'assignment');
  const res = await fetch(`${baseUrl}/api/files/upload`, {
    method: 'POST',
    headers: { Cookie: `token=${generateToken(String(user._id))}` },
    body: form,
  });
  return { status: res.status, body: await res.json().catch(() => null) };
};

let http;
let w;
let studentDoc;
let peerUser;
let peerStudent;
let unassignedTutorUser;
let batchA1;
let parentDoc;

describe('Module 24 Sprint 06 — Teacher Evaluation, Resubmission Requests & File Security', () => {
  before(async () => {
    await db.connect();
    await db.syncIndexes(
      Assignment,
      AssignmentSubmission,
      Batch,
      File,
      Parent,
      StorageQuota,
      Student,
      StudentGuardian,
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

    let assignedTutorDoc;
    let unassignedTutorDoc;
    [studentDoc, peerStudent, parentDoc, assignedTutorDoc, unassignedTutorDoc, peerUser, unassignedTutorUser] = await Promise.all([
      Student.create({
        instituteId: w.A._id,
        branchId: w.a1._id,
        admissionNumber: 'ADM-2601',
        firstName: 'Ananya',
        email: 'ananya@test.local',
      }),
      Student.create({
        instituteId: w.A._id,
        branchId: w.a1._id,
        admissionNumber: 'ADM-2602',
        firstName: 'Vikram',
        email: 'vikram@test.local',
      }),
      Parent.create({
        instituteId: w.A._id,
        firstName: 'Meenakshi',
        email: 'meenakshi@test.local',
        linkedUserId: w.parentA1._id,
      }),
      Tutor.create({
        instituteId: w.A._id,
        tutorCode: 'TUT-2601',
        firstName: 'Arjun',
        email: 'arjun@test.local',
        linkedUserId: w.tutorA1._id,
        status: 'active',
      }),
      Tutor.create({
        instituteId: w.A._id,
        tutorCode: 'TUT-2602',
        firstName: 'Deepa',
        email: 'deepa@test.local',
        status: 'active',
      }),
      f.createUser(w.A._id, 'student'),
      f.createUser(w.A._id, 'teacher'),
    ]);

    await Tutor.updateOne({ _id: unassignedTutorDoc._id }, { $set: { linkedUserId: unassignedTutorUser._id } }).byTenant(w.A._id);
    await f.createMembership(peerUser._id, w.A._id, 'STUDENT', [w.a1._id]);
    await f.createMembership(unassignedTutorUser._id, w.A._id, 'TUTOR', [w.a2._id]);
    await TutorBranchAssignment.create({ instituteId: w.A._id, tutorId: assignedTutorDoc._id, branchId: w.a1._id, assignedBy: w.ownerA._id });
    await TutorBranchAssignment.create({ instituteId: w.A._id, tutorId: unassignedTutorDoc._id, branchId: w.a2._id, assignedBy: w.ownerA._id });

    await Promise.all([
      User.updateOne({ _id: w.studentA1._id }, { $set: { linkedStudentId: studentDoc._id } }),
      User.updateOne({ _id: peerUser._id }, { $set: { linkedStudentId: peerStudent._id } }),
    ]);

    await StudentGuardian.create({
      instituteId: w.A._id,
      studentId: studentDoc._id,
      parentId: parentDoc._id,
      relationshipType: 'MOTHER',
      createdBy: w.ownerA._id,
    });

    batchA1 = await Batch.create({
      instituteId: w.A._id,
      branchId: w.a1._id,
      name: 'Biology Batch A1',
      batchCode: 'BIO-A1',
      students: [{ studentId: studentDoc._id }, { studentId: peerStudent._id }],
      tutors: [{ tutorId: assignedTutorDoc._id }],
      createdBy: w.ownerA._id,
    });
  });

  it('allows assigned teacher evaluation/resubmission flow while isolating peer and unassigned tutor file access', async () => {
    const asgRes = await http.post('/api/assignments', {
      as: w.tutorA1,
      body: {
        title: 'Cell Biology Diagram Lab',
        branchId: String(w.a1._id),
        batchIds: [String(batchA1._id)],
        maximumMarks: 25,
        passingMarks: 10,
        dueAt: new Date(Date.now() + 86400000).toISOString(),
        maximumAttempts: 3,
        status: 'published',
      },
    });
    assert.equal(asgRes.status, 201, JSON.stringify(asgRes.body));
    const asgId = asgRes.body.data.assignment._id;

    // Student submits PDF attempt 1
    const up1 = await uploadAssignmentFile(http.baseUrl, w.studentA1, 'cell_lab_v1.pdf');
    assert.equal(up1.status, 201);
    const subFileId = up1.body.data.file._id;

    const subRes = await http.post(`/api/assignments/${asgId}/submissions`, {
      as: w.studentA1,
      body: { submissionType: 'file_and_text', textResponse: 'Attached mitosis diagram.', fileIds: [subFileId] },
    });
    assert.equal(subRes.status, 201);
    const subId = subRes.body.data.submission._id;

    // Assigned tutor lists submissions; unassigned tutor blocked (403)
    const rosterOk = await http.get(`/api/assignments/${asgId}/submissions`, { as: w.tutorA1 });
    assert.equal(rosterOk.status, 200);
    assert.equal(rosterOk.body.data.submissions.length, 1);

    const rosterBlocked = await http.get(`/api/assignments/${asgId}/submissions`, { as: unassignedTutorUser });
    assert.equal(rosterBlocked.status, 403);

    // Module 21 file security: peer student & unassigned tutor cannot inspect student's submission file; assigned tutor & parent CAN
    const [peerFileRes, unassignedFileRes, tutorFileRes, parentFileRes] = await Promise.all([
      http.get(`/api/files/${subFileId}`, { as: peerUser }),
      http.get(`/api/files/${subFileId}`, { as: unassignedTutorUser }),
      http.get(`/api/files/${subFileId}`, { as: w.tutorA1 }),
      http.get(`/api/files/${subFileId}`, { as: w.parentA1 }),
    ]);
    assert.equal(peerFileRes.status, 403);
    assert.equal(unassignedFileRes.status, 403);
    assert.equal(tutorFileRes.status, 200);
    assert.equal(parentFileRes.status, 200);

    // Active submission file cannot be soft-deleted directly (409 FILE_IN_USE)
    const delInUse = await http.delete(`/api/files/${subFileId}`, { as: w.studentA1 });
    assert.equal(delInUse.status, 409);

    // Unassigned tutor cannot evaluate
    const unauthEval = await http.post(`/api/submissions/${subId}/evaluate`, {
      as: unassignedTutorUser,
      body: { marksAwarded: 20, teacherFeedback: 'Hacked evaluation' },
    });
    assert.equal(unauthEval.status, 403);

    // Marks exceeding maximumMarks (25) rejected (400)
    const overMarks = await http.post(`/api/submissions/${subId}/evaluate`, {
      as: w.tutorA1,
      body: { marksAwarded: 30, teacherFeedback: 'Too high' },
    });
    assert.equal(overMarks.status, 400);

    // Request resubmission -> fires hook -> student resubmits -> teacher evaluates & updates marks
    const hookEvents = [];
    const u1 = registerAssignmentHook('resubmission_requested', (e) => hookEvents.push(['resub', e]));
    const u2 = registerAssignmentHook('evaluated', (e) => hookEvents.push(['eval', e]));

    const reqResub = await http.post(`/api/submissions/${subId}/request-resubmission`, {
      as: w.tutorA1,
      body: { reason: 'Label telophase spindle fibers cleanly.', teacherFeedback: 'Good start, add labels.' },
    });
    assert.equal(reqResub.status, 200);
    assert.equal(reqResub.body.data.submission.status, 'resubmission_requested');

    const up2 = await uploadAssignmentFile(http.baseUrl, w.studentA1, 'cell_lab_v2.pdf');
    assert.equal(up2.status, 201);
    const resubRes = await http.post(`/api/assignments/${asgId}/submissions`, {
      as: w.studentA1,
      body: { submissionType: 'file', fileIds: [up2.body.data.file._id] },
    });
    assert.equal(resubRes.status, 201);
    const subId2 = resubRes.body.data.submission._id;
    assert.equal(resubRes.body.data.submission.attemptNumber, 2);

    const evalRes = await http.post(`/api/submissions/${subId2}/evaluate`, {
      as: w.tutorA1,
      body: { marksAwarded: 22, teacherFeedback: 'Clear diagram and complete labels.' },
    });
    assert.equal(evalRes.status, 200);
    assert.equal(evalRes.body.data.submission.marksAwarded, 22);
    assert.equal(evalRes.body.data.submission.status, 'evaluated');

    const updEval = await http.patch(`/api/submissions/${subId2}/evaluation`, {
      as: w.tutorA1,
      body: { marksAwarded: 24, teacherFeedback: 'Rechecked bonus labels.' },
    });
    assert.equal(updEval.status, 200);
    assert.equal(updEval.body.data.submission.marksAwarded, 24);
    assert.equal(updEval.body.data.submission.evaluationHistory.length, 2);
    assert.equal(updEval.body.data.submission.evaluationHistory[1].action, 'updated_evaluation');

    assert.equal(hookEvents.length, 3);
    u1();
    u2();
  });
});
