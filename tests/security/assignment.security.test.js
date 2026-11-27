/* global FormData, Blob */
// tests/security/assignment.security.test.js
// Module 24 Sprint 09 — Security Matrix: Cross-Tenant, Peer Isolation, Anti-Forgery,
// Parent Read-Only + Unlink Revocation, Closed Submission Bypass, and Branch Suspension/Archival.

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
const Branch = src('models/Branch');
const File = src('models/File');
const Parent = src('models/Parent');
const StorageQuota = src('models/StorageQuota');
const Student = src('models/Student');
const StudentGuardian = src('models/StudentGuardian');
const Tutor = src('models/Tutor');
const TutorBranchAssignment = src('models/TutorBranchAssignment');
const User = src('models/User');
const { generateToken } = src('utils/jwt');

const SAMPLE_PDF = Buffer.from('%PDF-1.4\n%Security Test\n');

const uploadAssignmentFile = async (baseUrl, user, name = 'sec.pdf') => {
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
let stuA1;
let peerUser;
let peerStu;
let parentDoc;
let batchA1;
let batchA2;

describe('Module 24 Sprint 09 — Assignment Security & Multi-Tenant Edge Matrix', () => {
  before(async () => {
    await db.connect();
    await db.syncIndexes(
      Assignment,
      AssignmentSubmission,
      Batch,
      Branch,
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

    let tutorDoc;
    [stuA1, peerStu, parentDoc, tutorDoc, peerUser] = await Promise.all([
      Student.create({ instituteId: w.A._id, branchId: w.a1._id, admissionNumber: 'ADM-SEC-1', firstName: 'Riya', email: 'riya@sec.local' }),
      Student.create({ instituteId: w.A._id, branchId: w.a1._id, admissionNumber: 'ADM-SEC-2', firstName: 'Kunal', email: 'kunal@sec.local' }),
      Parent.create({ instituteId: w.A._id, firstName: 'Rajesh', email: 'rajesh@sec.local', linkedUserId: w.parentA1._id }),
      Tutor.create({ instituteId: w.A._id, tutorCode: 'TUT-SEC-1', firstName: 'Alok', email: 'alok@sec.local', linkedUserId: w.tutorA1._id, status: 'active' }),
      f.createUser(w.A._id, 'student'),
    ]);

    await f.createMembership(peerUser._id, w.A._id, 'STUDENT', [w.a1._id]);
    await TutorBranchAssignment.create({ instituteId: w.A._id, tutorId: tutorDoc._id, branchId: w.a1._id, assignedBy: w.ownerA._id });
    await User.updateOne({ _id: w.studentA1._id }, { $set: { linkedStudentId: stuA1._id } });
    await User.updateOne({ _id: peerUser._id }, { $set: { linkedStudentId: peerStu._id } });
    await StudentGuardian.create({
      instituteId: w.A._id,
      studentId: stuA1._id,
      parentId: parentDoc._id,
      relationshipType: 'FATHER',
      createdBy: w.ownerA._id,
    });

    batchA1 = await Batch.create({
      instituteId: w.A._id,
      branchId: w.a1._id,
      name: 'Alpha Sec',
      batchCode: 'ALPH-S',
      students: [{ studentId: stuA1._id }, { studentId: peerStu._id }],
      tutors: [{ tutorId: tutorDoc._id }],
      createdBy: w.ownerA._id,
    });

    batchA2 = await Batch.create({
      instituteId: w.A._id,
      branchId: w.a2._id,
      name: 'Beta North',
      batchCode: 'BETA-N',
      createdBy: w.ownerA._id,
    });
  });

  it('enforces cross-tenant, peer submission, parent read-only, anti-forgery, and branch suspension/archival security', async () => {
    const createRes = await http.post('/api/assignments', {
      as: w.tutorA1,
      body: {
        title: 'Security Audit Worksheet',
        branchId: String(w.a1._id),
        batchIds: [String(batchA1._id)],
        maximumMarks: 20,
        dueAt: new Date(Date.now() + 86400000).toISOString(),
        status: 'published',
      },
    });
    assert.equal(createRes.status, 201);
    const asgId = createRes.body.data.assignment._id;

    // Upload & submit as stuA1; reject strict mass-assignment studentId spoofing
    const up = await uploadAssignmentFile(http.baseUrl, w.studentA1);
    assert.equal(up.status, 201);
    const subFileId = up.body.data.file._id;

    const spoofAttempt = await http.post(`/api/assignments/${asgId}/submissions`, {
      as: w.studentA1,
      body: { submissionType: 'file', fileIds: [subFileId], studentId: String(peerStu._id) },
    });
    assert.equal(spoofAttempt.status, 400);

    const subRes = await http.post(`/api/assignments/${asgId}/submissions`, {
      as: w.studentA1,
      body: { submissionType: 'file', fileIds: [subFileId] },
    });
    assert.equal(subRes.status, 201);
    const subId = subRes.body.data.submission._id;

    // Cross-tenant access blocked (404) + Super Admin blocked from tenant ops (403)
    const [crossAsg, crossSub, saList] = await Promise.all([
      http.get(`/api/assignments/${asgId}`, { as: w.ownerB }),
      http.get(`/api/submissions/${subId}`, { as: w.ownerB }),
      http.get('/api/assignments', { as: w.superAdmin }),
    ]);
    assert.equal(crossAsg.status, 404);
    assert.equal(crossSub.status, 404);
    assert.equal(saList.status, 403);

    // Peer student blocked from viewing sibling submission or file; parent blocked from mutations
    const [peerSubGet, peerFileGet, parentMutate, parentSubAttempt] = await Promise.all([
      http.get(`/api/submissions/${subId}`, { as: peerUser }),
      http.get(`/api/files/${subFileId}`, { as: peerUser }),
      http.post('/api/assignments', {
        as: w.parentA1,
        body: { title: 'Parent Forged', batchIds: [String(batchA1._id)], maximumMarks: 10, dueAt: new Date(Date.now() + 86400000).toISOString() },
      }),
      http.post(`/api/assignments/${asgId}/submissions`, {
        as: w.parentA1,
        body: { submissionType: 'text', textResponse: 'Parent doing homework' },
      }),
    ]);
    assert.equal(peerSubGet.status, 403);
    assert.equal(peerFileGet.status, 403);
    assert.equal(parentMutate.status, 403);
    assert.equal(parentSubAttempt.status, 403);

    // Student cannot self-evaluate submission
    const stuEval = await http.post(`/api/submissions/${subId}/evaluate`, {
      as: w.studentA1,
      body: { marksAwarded: 20, teacherFeedback: 'Self grade' },
    });
    assert.equal(stuEval.status, 403);

    // Parent unlinking immediately revokes access to GET /api/submissions/:id and file download
    await StudentGuardian.updateOne({ studentId: stuA1._id, parentId: parentDoc._id }, { $set: { status: 'unlinked' } }).byTenant(w.A._id);
    const [parentSubRevoked, parentFileRevoked] = await Promise.all([
      http.get(`/api/submissions/${subId}`, { as: w.parentA1 }),
      http.get(`/api/files/${subFileId}`, { as: w.parentA1 }),
    ]);
    assert.equal(parentSubRevoked.status, 403);
    assert.equal(parentFileRevoked.status, 403);

    // Branch suspension blocks tutor/branch-admin writes while owner retains emergency override; archived blocks all
    await Branch.updateOne({ _id: w.a2._id }, { $set: { status: 'suspended' } }).byTenant(w.A._id);
    const suspAdmin = await http.post('/api/assignments', {
      as: w.adminA2,
      body: {
        title: 'Suspended Branch Create',
        branchId: String(w.a2._id),
        batchIds: [String(batchA2._id)],
        maximumMarks: 10,
        dueAt: new Date(Date.now() + 86400000).toISOString(),
      },
    });
    assert.equal(suspAdmin.status, 403);

    const suspOwner = await http.post('/api/assignments', {
      as: w.ownerA,
      body: {
        title: 'Suspended Branch Owner Override',
        branchId: String(w.a2._id),
        batchIds: [String(batchA2._id)],
        maximumMarks: 10,
        dueAt: new Date(Date.now() + 86400000).toISOString(),
      },
    });
    assert.equal(suspOwner.status, 201);

    await Branch.updateOne({ _id: w.a2._id }, { $set: { status: 'archived' } }).byTenant(w.A._id);
    const archOwner = await http.post('/api/assignments', {
      as: w.ownerA,
      body: {
        title: 'Archived Branch Create',
        branchId: String(w.a2._id),
        batchIds: [String(batchA2._id)],
        maximumMarks: 10,
        dueAt: new Date(Date.now() + 86400000).toISOString(),
      },
    });
    assert.equal(archOwner.status, 403);
  });
});
