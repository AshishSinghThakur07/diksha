// tests/security/studyMaterial.security.test.js
// Sprint 05 — Academic Targeting, Audience Resolution, RBAC & Multi-Tenant Security Matrix (Module 22).

const { describe, it, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const db = require('../helpers/db');
const api = require('../helpers/api');
const { build } = require('../helpers/world');
const { src } = require('../helpers/server');

const Batch = src('models/Batch');
const Parent = src('models/Parent');
const Student = src('models/Student');
const StudentGuardian = src('models/StudentGuardian');
const StudyMaterial = src('models/StudyMaterial');
const Subject = src('models/Subject');
const Tutor = src('models/Tutor');
const TutorBranchAssignment = src('models/TutorBranchAssignment');
const User = src('models/User');

let http;
let w;
let batchA1, batchA2, subjPhy, tutorRec, stuA1, stuA2, parentRec, guardianLink;

describe('Module 22 Sprint 05 — Academic Targeting, Audience Resolution & Security Matrix', () => {
  before(async () => {
    await db.connect();
    await db.syncIndexes(
      Batch, Parent, Student, StudentGuardian, StudyMaterial, Subject, Tutor, TutorBranchAssignment, User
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

    subjPhy = await Subject.create({
      instituteId: w.A._id,
      name: 'Physics',
      subjectCode: 'PHY1',
      createdBy: w.ownerA._id,
    });

    stuA1 = await Student.create({
      instituteId: w.A._id,
      branchId: w.a1._id,
      admissionNumber: 'ADM-501',
      firstName: 'Riya',
      lastName: 'Verma',
      email: 'riya@test.local',
    });
    stuA2 = await Student.create({
      instituteId: w.A._id,
      branchId: w.a2._id,
      admissionNumber: 'ADM-502',
      firstName: 'Kabir',
      lastName: 'Mehta',
      email: 'kabir@test.local',
    });
    await User.updateOne({ _id: w.studentA1._id }, { $set: { linkedStudentId: stuA1._id } });

    tutorRec = await Tutor.create({
      instituteId: w.A._id,
      tutorCode: 'TUT-501',
      firstName: 'Ananya',
      lastName: 'Rao',
      email: 'ananya@test.local',
      linkedUserId: w.tutorA1._id,
      status: 'active',
    });
    await TutorBranchAssignment.create({
      instituteId: w.A._id,
      tutorId: tutorRec._id,
      branchId: w.a1._id,
      assignedBy: w.ownerA._id,
    });

    batchA1 = await Batch.create({
      instituteId: w.A._id,
      branchId: w.a1._id,
      name: 'JEE Batch A1',
      batchCode: 'JEE-A1',
      students: [{ studentId: stuA1._id, enrolledBy: w.ownerA._id }],
      tutors: [{ tutorId: tutorRec._id, assignedBy: w.ownerA._id }],
      createdBy: w.ownerA._id,
    });
    batchA2 = await Batch.create({
      instituteId: w.A._id,
      branchId: w.a2._id,
      name: 'JEE Batch A2',
      batchCode: 'JEE-A2',
      students: [{ studentId: stuA2._id, enrolledBy: w.ownerA._id }],
      tutors: [],
      createdBy: w.ownerA._id,
    });

    parentRec = await Parent.create({
      instituteId: w.A._id,
      firstName: 'Suresh',
      lastName: 'Verma',
      phone: '9876543210',
      email: 'suresh@test.local',
      linkedUserId: w.parentA1._id,
      status: 'active',
    });
    guardianLink = await StudentGuardian.create({
      instituteId: w.A._id,
      studentId: stuA1._id,
      parentId: parentRec._id,
      relationshipType: 'FATHER',
      status: 'active',
    });
  });

  it('rejects unauthenticated callers, Super Admin access, unassigned Branch Admins, and cross-institute probes', async () => {
    const matRes = await http.post('/api/study-materials', {
      as: w.ownerA,
      body: {
        title: 'Branch A1 Only Notes',
        branchId: String(w.a1._id),
        subjectId: String(subjPhy._id),
        materialType: 'external_link',
        externalUrl: 'https://example.com/a1-notes',
        status: 'published',
      },
    });
    assert.equal(matRes.status, 201);
    const matId = matRes.body.data.material._id;

    // Anonymous 401
    const anon = await http.get('/api/study-materials', { as: null });
    assert.equal(anon.status, 401);

    // Super Admin denied tenant materials
    assert.equal((await http.get('/api/study-materials', { as: w.superAdmin, headers: { 'X-Institute-Id': String(w.A._id) } })).status, 403);

    // Unassigned Branch Admin denied
    assert.equal((await http.get('/api/study-materials', { as: w.adminNoBranch })).status, 403);

    // Sibling branch admin A2 denied write & read of A1 material
    assert.equal((await http.get(`/api/study-materials/${matId}`, { as: w.adminA2 })).status, 403);
    assert.equal(
      (await http.patch(`/api/study-materials/${matId}`, { as: w.adminA2, body: { title: 'Tamper' } })).status,
      403
    );

    // Cross-tenant isolation (Institute B returns 404 on Institute A ID)
    assert.equal((await http.get(`/api/study-materials/${matId}`, { as: w.ownerB })).status, 404);
    assert.equal((await http.delete(`/api/study-materials/${matId}`, { as: w.ownerB })).status, 404);
  });

  it('enforces teacher batch assignments on write/update and revokes when tutor is unassigned', async () => {
    // Tutor cannot publish to batchA2 (unassigned)
    const forbiddenCreate = await http.post('/api/study-materials', {
      as: w.tutorA1,
      body: {
        title: 'Unauthorized Batch Material',
        branchId: String(w.a2._id),
        subjectId: String(subjPhy._id),
        audienceType: 'batches',
        batchIds: [String(batchA2._id)],
        materialType: 'external_link',
        externalUrl: 'https://example.com/unassigned',
        status: 'published',
      },
    });
    assert.equal(forbiddenCreate.status, 403);

    // Tutor succeeds for assigned batchA1
    const okCreate = await http.post('/api/study-materials', {
      as: w.tutorA1,
      body: {
        title: 'Wave Optics Sheet',
        branchId: String(w.a1._id),
        subjectId: String(subjPhy._id),
        audienceType: 'batches',
        batchIds: [String(batchA1._id)],
        materialType: 'external_link',
        externalUrl: 'https://example.com/wave-optics',
        status: 'published',
      },
    });
    assert.equal(okCreate.status, 201);
    const matId = okCreate.body.data.material._id;

    // Remove tutor from batchA1 -> tutor loses edit permission on batchA1 material
    await Batch.updateOne({ _id: batchA1._id }, { $set: { tutors: [] } }).byTenant(w.A._id);
    const afterUnassign = await http.patch(`/api/study-materials/${matId}`, {
      as: w.tutorA1,
      body: { title: 'Edit After Removal' },
    });
    assert.equal(afterUnassign.status, 403);
  });

  it('resolves student and parent audiences accurately, honoring parentVisible and guardian revocation', async () => {
    // 1. Batch A1 material visible to studentA1, parentVisible: false
    const matA1PrivateParent = await http.post('/api/study-materials', {
      as: w.ownerA,
      body: {
        title: 'Batch A1 Internal Notes',
        branchId: String(w.a1._id),
        subjectId: String(subjPhy._id),
        audienceType: 'batches',
        batchIds: [String(batchA1._id)],
        parentVisible: false,
        materialType: 'external_link',
        externalUrl: 'https://example.com/a1-internal',
        status: 'published',
      },
    });
    // 2. Batch A1 material with parentVisible: true
    const matA1ParentOk = await http.post('/api/study-materials', {
      as: w.ownerA,
      body: {
        title: 'Parent Shared Reference Guide',
        branchId: String(w.a1._id),
        subjectId: String(subjPhy._id),
        audienceType: 'batches',
        batchIds: [String(batchA1._id)],
        parentVisible: true,
        materialType: 'external_link',
        externalUrl: 'https://example.com/parent-guide',
        status: 'published',
      },
    });
    // 3. Batch A2 material (not studentA1's batch)
    const matA2 = await http.post('/api/study-materials', {
      as: w.ownerA,
      body: {
        title: 'Batch A2 Secret Notes',
        branchId: String(w.a2._id),
        subjectId: String(subjPhy._id),
        audienceType: 'batches',
        batchIds: [String(batchA2._id)],
        parentVisible: true,
        materialType: 'external_link',
        externalUrl: 'https://example.com/a2',
        status: 'published',
      },
    });
    // 4. Draft material
    const matDraft = await http.post('/api/study-materials', {
      as: w.ownerA,
      body: {
        title: 'Upcoming Draft Notes',
        audienceType: 'institute',
        parentVisible: true,
        materialType: 'external_link',
        externalUrl: 'https://example.com/draft',
        status: 'draft',
      },
    });

    assert.equal(matA1PrivateParent.status, 201);
    assert.equal(matA1ParentOk.status, 201);
    assert.equal(matA2.status, 201);
    assert.equal(matDraft.status, 201);

    // Student sees both A1 batch materials (2), NOT A2 or draft
    const stuLib = await http.get('/api/study-materials/my-library', { as: w.studentA1 });
    assert.equal(stuLib.status, 200);
    const stuTitles = stuLib.body.data.materials.map((m) => m.title).sort();
    assert.deepEqual(stuTitles, ['Batch A1 Internal Notes', 'Parent Shared Reference Guide']);

    // Direct batch route for A2 denied to studentA1
    assert.equal((await http.get(`/api/study-materials/batches/${batchA2._id}`, { as: w.studentA1 })).status, 403);

    // Direct draft access denied to studentA1
    assert.equal((await http.get(`/api/study-materials/${matDraft.body.data.material._id}`, { as: w.studentA1 })).status, 403);

    // Parent sees ONLY parentVisible: true batch A1 material (1)
    const parentLib = await http.get('/api/study-materials/my-library', { as: w.parentA1 });
    assert.equal(parentLib.status, 200);
    assert.deepEqual(parentLib.body.data.materials.map((m) => m.title), ['Parent Shared Reference Guide']);

    // Guardian link deactivated -> parent sees 0 materials immediately
    await StudentGuardian.updateOne({ _id: guardianLink._id }, { $set: { status: 'unlinked', unlinkedAt: new Date() } }).byTenant(w.A._id);
    const parentAfterRevoke = await http.get('/api/study-materials/my-library', { as: w.parentA1 });
    assert.equal(parentAfterRevoke.status, 200);
    assert.equal(parentAfterRevoke.body.data.materials.length, 0);
  });
});
