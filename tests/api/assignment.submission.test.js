/* global FormData, Blob */
// tests/api/assignment.submission.test.js
// Module 24 Sprint 05 — Concurrency-Safe File & Text Submissions, Late Policies, Attempts & History Tests.

const { describe, it, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const db = require('../helpers/db');
const api = require('../helpers/api');
const { build } = require('../helpers/world');
const { src } = require('../helpers/server');

const Assignment = src('models/Assignment');
const AssignmentSubmission = src('models/AssignmentSubmission');
const Batch = src('models/Batch');
const File = src('models/File');
const StorageQuota = src('models/StorageQuota');
const Student = src('models/Student');
const User = src('models/User');
const { generateToken } = src('utils/jwt');
const { registerAssignmentHook } = src('services/assignmentHooks.service');

const SAMPLE_PDF = Buffer.from('%PDF-1.4\n%Submission Test\n');
const SAMPLE_PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d]);

const uploadAssignmentFile = async (baseUrl, user, { name = 'answer.pdf', mime = 'application/pdf', buf = SAMPLE_PDF, category = 'assignment' } = {}) => {
  const form = new FormData();
  form.append('file', new Blob([buf], { type: mime }), name);
  form.append('category', category);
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
let batchA1;

describe('Module 24 Sprint 05 — Assignment Submissions & Attempt History', () => {
  before(async () => {
    await db.connect();
    await db.syncIndexes(Assignment, AssignmentSubmission, Batch, File, StorageQuota, Student, User);
    http = await api.start();
  });

  after(async () => {
    await http.stop();
    await db.disconnect();
  });

  beforeEach(async () => {
    await db.clear();
    w = await build({ subscriptions: true });

    studentDoc = await Student.create({
      instituteId: w.A._id,
      branchId: w.a1._id,
      admissionNumber: 'ADM-2501',
      firstName: 'Kabir',
      lastName: 'Rao',
      email: 'kabir@test.local',
    });
    await User.updateOne({ _id: w.studentA1._id }, { $set: { linkedStudentId: studentDoc._id } });

    batchA1 = await Batch.create({
      instituteId: w.A._id,
      branchId: w.a1._id,
      name: 'Chemistry Alpha',
      batchCode: 'CHEM-1',
      students: [{ studentId: studentDoc._id }],
      createdBy: w.ownerA._id,
    });
  });

  it('validates file rules, handles concurrent Promise.all submissions, flags late submissions, and tracks resubmission history', async () => {
    const dueFuture = new Date(Date.now() + 86400000);
    const asg = await Assignment.create({
      instituteId: w.A._id,
      branchId: w.a1._id,
      title: 'Organic Synthesis Lab',
      batchIds: [batchA1._id],
      maximumMarks: 50,
      dueAt: dueFuture,
      allowedSubmissionTypes: ['file', 'file_and_text'],
      allowedFileTypes: ['pdf'],
      allowResubmission: true,
      maximumAttempts: 2,
      status: 'published',
      publishedAt: new Date(),
      createdBy: w.ownerA._id,
    });

    // Reject disallowed submission type ('text')
    const badType = await http.post(`/api/assignments/${asg._id}/submissions`, {
      as: w.studentA1,
      body: { submissionType: 'text', textResponse: 'Text only rejected.' },
    });
    assert.equal(badType.status, 400);

    // Reject disallowed file extension (.png when only pdf allowed)
    const pngUp = await uploadAssignmentFile(http.baseUrl, w.studentA1, {
      name: 'scan.png',
      mime: 'image/png',
      buf: SAMPLE_PNG,
    });
    assert.equal(pngUp.status, 201);
    const badExt = await http.post(`/api/assignments/${asg._id}/submissions`, {
      as: w.studentA1,
      body: { submissionType: 'file', fileIds: [pngUp.body.data.file._id] },
    });
    assert.equal(badExt.status, 400);

    // Upload valid PDF & test concurrent Promise.all double-submission race guard
    const pdfUp = await uploadAssignmentFile(http.baseUrl, w.studentA1, { name: 'attempt1.pdf' });
    assert.equal(pdfUp.status, 201);
    const pdfId1 = pdfUp.body.data.file._id;

    const events = [];
    const unsub = registerAssignmentHook('submitted', (evt) => events.push(evt));

    const [r1, r2] = await Promise.all([
      http.post(`/api/assignments/${asg._id}/submissions`, {
        as: w.studentA1,
        body: { submissionType: 'file_and_text', textResponse: 'Attempt 1 notes.', fileIds: [pdfId1], clientRequestId: 'sub-race-a' },
      }),
      http.post(`/api/assignments/${asg._id}/submissions`, {
        as: w.studentA1,
        body: { submissionType: 'file_and_text', textResponse: 'Attempt 1 notes.', fileIds: [pdfId1], clientRequestId: 'sub-race-b' },
      }),
    ]);

    const statuses = [r1.status, r2.status].sort();
    assert.deepEqual(statuses, [201, 409], `Expected [201, 409] under concurrent submit, got ${JSON.stringify(statuses)}`);
    const winner = r1.status === 201 ? r1 : r2;
    const subId1 = winner.body.data.submission._id;
    assert.equal(winner.body.data.submission.attemptNumber, 1);
    assert.equal(winner.body.data.submission.isLate, false);
    assert.equal(events.length, 1);

    // Duplicate retry with same clientRequestId deduplicates cleanly
    const dupRetry = await http.post(`/api/assignments/${asg._id}/submissions`, {
      as: w.studentA1,
      body: {
        submissionType: 'file_and_text',
        textResponse: 'Attempt 1 notes.',
        fileIds: [pdfId1],
        clientRequestId: winner.status === 201 && r1.status === 201 ? 'sub-race-a' : 'sub-race-b',
      },
    });
    assert.equal(dupRetry.status, 200);
    assert.equal(dupRetry.body.data.deduplicated, true);

    // Resubmit via PATCH /api/submissions/:id creates attempt #2 cleanly
    const pdfUp2 = await uploadAssignmentFile(http.baseUrl, w.studentA1, { name: 'attempt2.pdf' });
    assert.equal(pdfUp2.status, 201);
    const resubRes = await http.patch(`/api/submissions/${subId1}`, {
      as: w.studentA1,
      body: {
        submissionType: 'file_and_text',
        textResponse: 'Attempt 2 improved draft.',
        fileIds: [pdfUp2.body.data.file._id],
      },
    });
    assert.equal(resubRes.status, 201, JSON.stringify(resubRes.body));
    assert.equal(resubRes.body.data.submission.attemptNumber, 2);

    // Attempt #3 rejected at maximumAttempts=2
    const pdfUp3 = await uploadAssignmentFile(http.baseUrl, w.studentA1, { name: 'attempt3.pdf' });
    const thirdRes = await http.patch(`/api/submissions/${resubRes.body.data.submission._id}`, {
      as: w.studentA1,
      body: { submissionType: 'file', fileIds: [pdfUp3.body.data.file._id] },
    });
    assert.equal(thirdRes.status, 400);

    // Submission history returns both attempts newest-first
    const histRes = await http.get(`/api/assignments/${asg._id}/submissions/history`, { as: w.studentA1 });
    assert.equal(histRes.status, 200);
    assert.equal(histRes.body.data.attempts.length, 2);
    assert.equal(histRes.body.data.attempts[0].attemptNumber, 2);
    assert.equal(histRes.body.data.attempts[1].attemptNumber, 1);

    // Verify File document bound to AssignmentSubmission
    const boundFile = await File.findOne({ _id: pdfId1 }).byTenant(w.A._id).lean();
    assert.equal(boundFile.resourceTypeRef, 'AssignmentSubmission');
    assert.equal(String(boundFile.resourceId), subId1);

    // Late submission allowed vs disallowed check on another assignment
    const strictLateAsg = await Assignment.create({
      instituteId: w.A._id,
      branchId: w.a1._id,
      title: 'Strict Cutoff Homework',
      batchIds: [batchA1._id],
      maximumMarks: 10,
      dueAt: new Date(Date.now() - 3600000),
      allowLateSubmission: false,
      status: 'published',
      publishedAt: new Date(Date.now() - 86400000),
      createdBy: w.ownerA._id,
    });
    const lateBlocked = await http.post(`/api/assignments/${strictLateAsg._id}/submissions`, {
      as: w.studentA1,
      body: { submissionType: 'text', textResponse: 'Late answer.' },
    });
    assert.equal(lateBlocked.status, 400);

    // Closed assignment blocks submissions
    const closedAsg = await Assignment.create({
      instituteId: w.A._id,
      branchId: w.a1._id,
      title: 'Closed Homework',
      batchIds: [batchA1._id],
      maximumMarks: 10,
      dueAt: dueFuture,
      status: 'closed',
      publishedAt: new Date(),
      closedAt: new Date(),
      createdBy: w.ownerA._id,
    });
    const closedBlocked = await http.post(`/api/assignments/${closedAsg._id}/submissions`, {
      as: w.studentA1,
      body: { submissionType: 'text', textResponse: 'Too late, closed.' },
    });
    assert.equal(closedBlocked.status, 403);
    unsub();
  });
});
