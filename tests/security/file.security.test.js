/* global FormData, Blob */
// tests/security/file.security.test.js
// Sprint 05 — RBAC, Multi-Tenant IDOR Isolation, Branch Scope & Resource-Ownership Security Matrix.

const { describe, it, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const db = require('../helpers/db');
const api = require('../helpers/api');
const { build } = require('../helpers/world');
const {
  User,
  createStudent,
  createTutor,
  createTutorBranchAssignment,
  createMembership,
} = require('../helpers/factories');
const { src } = require('../helpers/server');

const Announcement = src('models/Announcement');
const Batch = src('models/Batch');
const File = src('models/File');
const Parent = src('models/Parent');
const StorageQuota = src('models/StorageQuota');
const StudentGuardian = src('models/StudentGuardian');
const Institute = src('models/Institute');
const { generateToken } = src('utils/jwt');
const { loadAccessContext } = src('authorization/accessContext');
const fileAccess = src('services/fileAccess.service');

const VALID_PDF = Buffer.from('%PDF-1.4\n1 0 obj\n<<>>\nendobj\n');
const VALID_PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d]);

const uploadAs = async (baseUrl, user, { buffer = VALID_PDF, filename = 'doc.pdf', mimeType = 'application/pdf', fields = {}, headers = {} }) => {
  const form = new FormData();
  form.append('file', new Blob([buffer], { type: mimeType }), filename);
  for (const [k, v] of Object.entries(fields)) {
    if (v !== undefined && v !== null) form.append(k, String(v));
  }
  const res = await fetch(`${baseUrl}/api/files/upload`, {
    method: 'POST',
    headers: { Cookie: `token=${generateToken(String(user._id))}`, ...headers },
    body: form,
  });
  return { status: res.status, body: await res.json().catch(() => null) };
};

let http;
let w;
let s1;
let s2;
let stu2User;
let batchA1;
let batchA2;
let tutorDoc;

describe('Module 21 Sprint 05 — File Authorization & Multi-Tenant Security Matrix', () => {
  before(async () => {
    await db.connect();
    await db.syncIndexes(File, StorageQuota, Batch, Announcement, Parent, StudentGuardian);
    http = await api.start();
  });

  after(async () => {
    await http.stop();
    await db.disconnect();
  });

  beforeEach(async () => {
    await db.clear();
    w = await build({ subscriptions: true });

    s1 = await createStudent(w.A._id, w.a1._id, { admissionNumber: 'SEC-S1' });
    s2 = await createStudent(w.A._id, w.a2._id, { admissionNumber: 'SEC-S2' });

    await User.updateOne({ _id: w.studentA1._id }, { $set: { linkedStudentId: s1._id } });
    stu2User = await User.create({
      instituteId: w.A._id,
      fullName: 'Student Two',
      email: 'sec.stu2@test.diksha',
      role: 'student',
      linkedStudentId: s2._id,
      status: 'active',
    });
    await createMembership(stu2User._id, w.A._id, 'STUDENT', [w.a2._id]);

    tutorDoc = await createTutor(w.A._id, { linkedUserId: w.tutorA1._id });
    await createTutorBranchAssignment(w.A._id, tutorDoc._id, w.a1._id);

    batchA1 = await Batch.create({
      instituteId: w.A._id,
      branchId: w.a1._id,
      name: 'Alpha Batch A1',
      batchCode: 'ALP-1',
      students: [{ studentId: s1._id }],
      tutors: [{ tutorId: tutorDoc._id }],
      createdBy: w.ownerA._id,
    });

    batchA2 = await Batch.create({
      instituteId: w.A._id,
      branchId: w.a2._id,
      name: 'Beta Batch A2',
      batchCode: 'BET-2',
      students: [{ studentId: s2._id }],
      createdBy: w.ownerA._id,
    });

    const parentProfile = await Parent.create({
      instituteId: w.A._id,
      linkedUserId: w.parentA1._id,
      firstName: 'Parent',
      lastName: 'One',
      phone: '9888811111',
    });
    await StudentGuardian.create({
      instituteId: w.A._id,
      studentId: s1._id,
      parentId: parentProfile._id,
      relationshipType: 'FATHER',
      status: 'active',
    });
  });

  it('rejects unauthenticated requests, read-only Parent uploads, Super Admin uploads, and unassigned Branch Admin', async () => {
    // 1. Anonymous
    const anon = await http.get('/api/files/meta');
    assert.equal(anon.status, 401);

    // 2. Parent cannot upload files at all
    const parentUp = await uploadAs(http.baseUrl, w.parentA1, {
      fields: { category: 'profile_avatar' },
      buffer: VALID_PNG,
      filename: 'avatar.png',
      mimeType: 'image/png',
    });
    assert.equal(parentUp.status, 403);

    // 3. Super Admin cannot upload tenant files (even with X-Institute-Id)
    const saUp = await uploadAs(http.baseUrl, w.superAdmin, {
      fields: { category: 'general_document' },
      headers: { 'X-Institute-Id': String(w.A._id) },
    });
    assert.equal(saUp.status, 403);

    // 4. Branch Admin without branch assignment is blocked cleanly
    const unassignedUp = await uploadAs(http.baseUrl, w.adminNoBranch, {
      fields: { category: 'study_material', branchId: String(w.a1._id) },
    });
    assert.equal(unassignedUp.status, 403);
    assert.equal(unassignedUp.body.code, 'BRANCH_ACCESS_REQUIRED');
  });

  it('enforces role-category upload boundaries, branch isolation, batch membership, and cross-tenant isolation', async () => {
    // Student CANNOT upload study_material, announcement, institute_branding, or to unenrolled batchA2
    assert.equal(
      (await uploadAs(http.baseUrl, w.studentA1, { fields: { category: 'study_material' } })).status,
      403
    );
    assert.equal(
      (await uploadAs(http.baseUrl, w.studentA1, { fields: { category: 'general_document' } })).status,
      403
    );
    assert.equal(
      (await uploadAs(http.baseUrl, w.studentA1, {
        fields: { category: 'assignment', resourceTypeRef: 'Batch', resourceId: String(batchA2._id) },
      })).status,
      403
    );
    assert.equal(
      (await uploadAs(http.baseUrl, w.studentA1, {
        fields: { category: 'assignment', ownerType: 'student', ownerId: String(stu2User._id) },
      })).status,
      403
    );
    // Student CAN upload assignment submission in enrolled batchA1
    assert.equal(
      (await uploadAs(http.baseUrl, w.studentA1, {
        fields: { category: 'assignment', resourceTypeRef: 'Batch', resourceId: String(batchA1._id) },
      })).status,
      201
    );

    // Tutor CANNOT upload to unassigned branch w.a2, unassigned batchA2, or institute_branding
    assert.equal(
      (await uploadAs(http.baseUrl, w.tutorA1, {
        fields: { category: 'study_material', branchId: String(w.a2._id) },
      })).status,
      403
    );
    assert.equal(
      (await uploadAs(http.baseUrl, w.tutorA1, {
        fields: { category: 'study_material', resourceTypeRef: 'Batch', resourceId: String(batchA2._id) },
      })).status,
      403
    );
    assert.equal(
      (await uploadAs(http.baseUrl, w.tutorA1, {
        buffer: VALID_PNG,
        filename: 'logo.png',
        mimeType: 'image/png',
        fields: { category: 'institute_branding', accessLevel: 'public_branding' },
      })).status,
      403
    );
    // Tutor CAN upload study_material for assigned branch a1 & batchA1
    assert.equal(
      (await uploadAs(http.baseUrl, w.tutorA1, {
        fields: { category: 'study_material', branchId: String(w.a1._id), resourceTypeRef: 'Batch', resourceId: String(batchA1._id) },
      })).status,
      201
    );

    // Branch Admin a1 CANNOT upload into sibling branch a2 or publish public_branding
    assert.equal(
      (await uploadAs(http.baseUrl, w.adminA1, {
        fields: { category: 'study_material', branchId: String(w.a2._id) },
      })).status,
      403
    );
    assert.equal(
      (await uploadAs(http.baseUrl, w.adminA1, {
        buffer: VALID_PNG,
        filename: 'logo.png',
        mimeType: 'image/png',
        fields: { category: 'institute_branding', accessLevel: 'public_branding' },
      })).status,
      403
    );

    // Owner A CANNOT reference Institute B's branch b1 during upload (returns 404)
    const crossBranch = await uploadAs(http.baseUrl, w.ownerA, {
      fields: { category: 'study_material', branchId: String(w.b1._id) },
    });
    assert.equal(crossBranch.status, 404);
  });

  it('enforces read/delete access rules across student assignments, sibling branches, parent opt-in, and Super Admin isolation', async () => {
    const stuUpload = await uploadAs(http.baseUrl, w.studentA1, {
      fields: {
        category: 'assignment',
        ownerType: 'student',
        ownerId: String(w.studentA1._id),
        resourceTypeRef: 'Batch',
        resourceId: String(batchA1._id),
      },
    });
    assert.equal(stuUpload.status, 201, `stuUpload failed: ${JSON.stringify(stuUpload.body)}`);
    const stuFile = await File.findOne({ _id: stuUpload.body.data.file._id }).byTenant(w.A._id);

    const a2Upload = await uploadAs(http.baseUrl, w.adminA2, {
      fields: { category: 'study_material', branchId: String(w.a2._id) },
    });
    assert.equal(a2Upload.status, 201, `a2Upload failed: ${JSON.stringify(a2Upload.body)}`);
    const a2File = await File.findOne({ _id: a2Upload.body.data.file._id }).byTenant(w.A._id);

    const commUpload = await uploadAs(http.baseUrl, w.tutorA1, {
      fields: { category: 'community', branchId: String(w.a1._id), resourceTypeRef: 'Batch', resourceId: String(batchA1._id) },
    });
    assert.equal(commUpload.status, 201, `commUpload failed: ${JSON.stringify(commUpload.body)}`);
    const commFile = await File.findOne({ _id: commUpload.body.data.file._id }).byTenant(w.A._id);

    const parentAnn = await Announcement.create({
      instituteId: w.A._id,
      branchId: w.a1._id,
      title: 'Parent Notice',
      content: 'Important update for parents',
      audienceType: 'roles',
      targetRoles: ['PARENT'],
      status: 'published',
      createdBy: w.ownerA._id,
    });
    const annUpload = await uploadAs(http.baseUrl, w.ownerA, {
      fields: {
        category: 'announcement',
        branchId: String(w.a1._id),
        resourceTypeRef: 'Announcement',
        resourceId: String(parentAnn._id),
        accessLevel: 'restricted',
      },
    });
    const annFile = await File.findOne({ _id: annUpload.body.data.file._id }).byTenant(w.A._id);

    // 1. Student Two cannot read Student One's personal assignment submission
    const stu2Access = await loadAccessContext(stu2User, w.A._id);
    await assert.rejects(
      () => fileAccess.assertCanAccessFile({ access: stu2Access, institute: w.A, file: stuFile }),
      (e) => e.statusCode === 403
    );

    // 2. Branch Admin A1 cannot read or delete Branch Admin A2's file
    const admin1Access = await loadAccessContext(w.adminA1, w.A._id);
    await assert.rejects(
      () => fileAccess.assertCanAccessFile({ access: admin1Access, institute: w.A, file: a2File }),
      (e) => e.statusCode === 403
    );
    await assert.rejects(
      () => fileAccess.assertCanModifyFile({ access: admin1Access, institute: w.A, file: a2File }),
      (e) => e.statusCode === 403
    );

    // 3. Parent cannot read community attachment while opt-in is false, CAN read matching parent announcement, CANNOT read when opt-in toggled true -> ONLY child's batch allowed!
    const parentAccess = await loadAccessContext(w.parentA1, w.A._id);
    await assert.rejects(
      () => fileAccess.assertCanAccessFile({ access: parentAccess, institute: w.A, file: commFile }),
      (e) => e.statusCode === 403
    );
    await fileAccess.assertCanAccessFile({ access: parentAccess, institute: w.A, file: annFile });

    // Enable parent community read-only -> parent can now read child's batch community file, still cannot delete
    await Institute.updateOne({ _id: w.A._id }, { $set: { 'settings.communityAllowParentReadOnly': true } });
    const updatedInstA = await Institute.findById(w.A._id).lean();
    await fileAccess.assertCanAccessFile({ access: parentAccess, institute: updatedInstA, file: commFile });
    await assert.rejects(
      () => fileAccess.assertCanModifyFile({ access: parentAccess, institute: updatedInstA, file: commFile }),
      (e) => e.statusCode === 403
    );

    // 4. Super Admin acting on Institute A cannot read or delete private tenant files directly
    const superAccess = await loadAccessContext(w.superAdmin, w.A._id);
    await assert.rejects(
      () => fileAccess.assertCanAccessFile({ access: superAccess, institute: w.A, file: stuFile }),
      (e) => e.statusCode === 403
    );
    await assert.rejects(
      () => fileAccess.assertCanModifyFile({ access: superAccess, institute: w.A, file: stuFile }),
      (e) => e.statusCode === 403
    );

    // 5. Cross-tenant ticket completion returns 404 without revealing Institute A's ticket to Owner B
    const sigRes = await http.post('/api/files/complete-upload', {
      as: w.ownerB,
      body: { fileId: String(stuFile._id) },
    });
    assert.equal(sigRes.status, 404);
  });
});
