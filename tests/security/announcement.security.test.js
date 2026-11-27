/* global FormData, Blob */
// Module 19 / Security Matrix Tests — Auth, RBAC, Multi-Tenant Isolation, Teacher Boundaries, Branch Status & Attachments.

const { test, before, after, beforeEach, describe } = require('node:test');
const assert = require('node:assert/strict');
const db = require('../helpers/db');
const api = require('../helpers/api');
const { build } = require('../helpers/world');
const {
  User,
  createStudent,
  createAcademicSession,
  createTutor,
  createTutorBranchAssignment,
  createParent,
  createGuardianLink,
} = require('../helpers/factories');
const { src } = require('../helpers/server');

const Announcement = src('models/Announcement');
const AnnouncementReceipt = src('models/AnnouncementReceipt');
const AnnouncementEvent = src('models/AnnouncementEvent');
const AnnouncementAttachment = src('models/AnnouncementAttachment');
const Batch = src('models/Batch');
const Branch = src('models/Branch');
const { generateToken } = src('utils/jwt');

let http;
let w;
let fx;

before(async () => {
  await db.connect();
  await db.syncIndexes(Announcement, AnnouncementReceipt, AnnouncementEvent, AnnouncementAttachment, Batch);
  http = await api.start();
});

after(async () => {
  await http.stop();
  await db.disconnect();
});

beforeEach(async () => {
  await db.clear();
  w = await build({ subscriptions: true });

  const s1 = await createStudent(w.A._id, w.a1._id, { admissionNumber: 'SEC-S1' });
  const s2 = await createStudent(w.A._id, w.a1._id, { admissionNumber: 'SEC-S2' }); // same branch a1, NOT in tutor's batch!
  const sB = await createStudent(w.B._id, w.b1._id, { admissionNumber: 'SEC-SB' });

  const student2User = await User.create({
    instituteId: w.A._id,
    fullName: 'Unassigned Student A',
    email: 'sec.stu2@test.diksha',
    password: 'Password123!',
    role: 'student',
    linkedStudentId: s2._id,
    status: 'active',
  });

  await User.updateOne({ _id: w.studentA1._id }, { $set: { linkedStudentId: s1._id } });
  const p1 = await createParent(w.A._id, { linkedUserId: w.parentA1._id, firstName: 'Parent', lastName: 'One' });
  const guardianLink = await createGuardianLink(w.A._id, s1._id, p1._id, { relation: 'FATHER', isPrimary: true });

  const tutor1 = await createTutor(w.A._id, { linkedUserId: w.tutorA1._id, firstName: 'Tutor', lastName: 'One' });
  await createTutorBranchAssignment(w.A._id, tutor1._id, w.a1._id);

  const tutor2User = await User.create({
    instituteId: w.A._id,
    fullName: 'Tutor Two A1',
    email: 'sec.tutor2@test.diksha',
    password: 'Password123!',
    role: 'teacher',
    status: 'active',
  });
  const tutor2 = await createTutor(w.A._id, { linkedUserId: tutor2User._id, firstName: 'Tutor', lastName: 'Two' });
  await createTutorBranchAssignment(w.A._id, tutor2._id, w.a1._id);

  const acadSession = await createAcademicSession(w.A._id, { name: '2026-27', sessionCode: 'AY26', status: 'active', isCurrent: true });

  const batchA1 = await Batch.create({
    instituteId: w.A._id,
    branchId: w.a1._id,
    name: 'Assigned Batch A1',
    batchCode: 'ASG-A1',
    students: [{ studentId: s1._id }],
    tutors: [{ tutorId: tutor1._id }],
    createdBy: w.ownerA._id,
  });

  const batchOtherA1 = await Batch.create({
    instituteId: w.A._id,
    branchId: w.a1._id,
    name: 'Other Teacher Batch A1',
    batchCode: 'OTH-A1',
    students: [{ studentId: s2._id }],
    tutors: [{ tutorId: tutor2._id }],
    createdBy: w.ownerA._id,
  });

  const batchA2 = await Batch.create({
    instituteId: w.A._id,
    branchId: w.a2._id,
    name: 'North Batch A2',
    batchCode: 'NTH-A2',
    createdBy: w.ownerA._id,
  });

  fx = { s1, s2, sB, student2User, p1, guardianLink, tutor1, tutor2User, acadSession, batchA1, batchOtherA1, batchA2 };
});

describe('Module 19 Security Matrix', () => {
  test('anonymous receives 401 + no-store; superAdmin/student/parent cannot invoke staff announcement endpoints (403)', async () => {
    const anon = await http.get('/api/announcements/my-feed');
    assert.equal(anon.status, 401);
    assert.equal(anon.headers.get('cache-control'), 'no-store');

    const anonMeta = await http.get('/api/announcements/meta');
    assert.equal(anonMeta.status, 401);

    // super_admin cannot manage or feed inside tenant workspace
    assert.equal((await http.get('/api/announcements/my-feed', { as: w.superAdmin })).status, 403);
    assert.equal((await http.get('/api/announcements', { as: w.superAdmin })).status, 403);
    assert.equal(
      (await http.post('/api/announcements', {
        as: w.superAdmin,
        body: { title: 'Platform Spoof', content: 'Blocked', audienceType: 'institute' },
      })).status,
      403
    );

    // Owner publishes an announcement so student/parent can probe management endpoints against a real ID
    const created = await http.post('/api/announcements', {
      as: w.ownerA,
      body: { title: 'Notice 1', content: 'Body 1', audienceType: 'institute', action: 'publish' },
    });
    const annId = created.body.data.announcement.id;

    for (const actor of [w.studentA1, w.parentA1, w.adminNoBranch]) {
      assert.equal((await http.get('/api/announcements', { as: actor })).status, 403);
      assert.equal((await http.get('/api/announcements/scheduled', { as: actor })).status, 403);
      assert.equal(
        (await http.post('/api/announcements', {
          as: actor,
          body: { title: 'Denied', content: 'Denied', audienceType: 'institute' },
        })).status,
        403
      );
      assert.equal((await http.patch(`/api/announcements/${annId}`, { as: actor, body: { title: 'Hack' } })).status, 403);
      assert.equal((await http.post(`/api/announcements/${annId}/publish`, { as: actor, body: {} })).status, 403);
      assert.equal((await http.post(`/api/announcements/${annId}/archive`, { as: actor, body: {} })).status, 403);
      assert.equal((await http.delete(`/api/announcements/${annId}`, { as: actor })).status, 403);
      assert.equal((await http.get(`/api/announcements/${annId}/receipts`, { as: actor })).status, 403);
      assert.equal((await http.get(`/api/announcements/${annId}/analytics`, { as: actor })).status, 403);
    }
  });

  test('teacher isolation: cannot broadcast institute-wide, target admins/tutors, target unassigned batches/students, even with urgent priority', async () => {
    // 1. Institute-wide forbidden even when priority = urgent
    const instTry = await http.post('/api/announcements', {
      as: w.tutorA1,
      body: {
        title: 'Teacher Urgent All',
        content: 'Attempted broadcast',
        priority: 'urgent',
        audienceType: 'institute',
        action: 'publish',
      },
    });
    assert.equal(instTry.status, 403);
    assert.equal(instTry.body.code, 'TEACHER_INSTITUTE_SCOPE_FORBIDDEN');

    // 2. Role targeting restricted to STUDENT/PARENT only
    const roleTry = await http.post('/api/announcements', {
      as: w.tutorA1,
      body: {
        title: 'Teacher To Admins',
        content: 'Blocked',
        audienceType: 'roles',
        targetRoles: ['BRANCH_ADMIN'],
      },
    });
    assert.equal(roleTry.status, 403);
    assert.equal(roleTry.body.code, 'TEACHER_ROLE_TARGET_FORBIDDEN');

    // 3. Cannot target another teacher's batch inside same branch (403) or batch in another branch (404)
    const otherBatchTry = await http.post('/api/announcements', {
      as: w.tutorA1,
      body: {
        title: 'Other Batch Notice',
        content: 'Blocked',
        audienceType: 'batches',
        targetBatchIds: [String(fx.batchOtherA1._id)],
      },
    });
    assert.equal(otherBatchTry.status, 403);
    assert.equal(otherBatchTry.body.code, 'TUTOR_NOT_ASSIGNED_TO_BATCH');

    const otherBranchBatchTry = await http.post('/api/announcements', {
      as: w.tutorA1,
      body: {
        title: 'North Batch Notice',
        content: 'Blocked',
        audienceType: 'batches',
        targetBatchIds: [String(fx.batchA2._id)],
      },
    });
    assert.equal(otherBranchBatchTry.status, 404);

    // 4. Cannot target unassigned student individually
    const unassignedStuTry = await http.post('/api/announcements', {
      as: w.tutorA1,
      body: {
        title: 'Individual Outside Batch',
        content: 'Blocked',
        audienceType: 'individual',
        targetUserIds: [String(fx.student2User._id)],
      },
    });
    assert.equal(unassignedStuTry.status, 403);
    assert.equal(unassignedStuTry.body.code, 'TUTOR_NOT_ASSIGNED_TO_BATCH');

    // 5. Tutor 2 cannot modify Tutor 1's announcement
    const okTutor = await http.post('/api/announcements', {
      as: w.tutorA1,
      body: {
        title: 'Assigned Batch Note',
        content: 'Quiz Friday.',
        audienceType: 'batches',
        targetBatchIds: [String(fx.batchA1._id)],
        action: 'publish',
      },
    });
    assert.equal(okTutor.status, 201);
    const tAnnId = okTutor.body.data.announcement.id;

    assert.equal((await http.patch(`/api/announcements/${tAnnId}`, { as: fx.tutor2User, body: { title: 'Tamper' } })).status, 403);
    assert.equal((await http.post(`/api/announcements/${tAnnId}/archive`, { as: fx.tutor2User, body: {} })).status, 403);
  });

  test('cross-tenant isolation, hidden targets, draft/archive privacy, attachment auth & guardian unlink revocation', async () => {
    // Teacher publishes batchA1 notice with PDF attachment
    const batchRes = await http.post('/api/announcements', {
      as: w.tutorA1,
      body: {
        title: 'Private Batch Circular',
        content: 'Confidential lab circular.',
        audienceType: 'batches',
        targetBatchIds: [String(fx.batchA1._id)],
        action: 'publish',
      },
    });
    assert.equal(batchRes.status, 201);
    const annId = batchRes.body.data.announcement.id;

    const pdfForm = new FormData();
    pdfForm.append('file', new Blob([Buffer.from('%PDF-1.4\n1 0 obj\n<<>>\nendobj\n')], { type: 'application/pdf' }), 'notes.pdf');
    const upRes = await fetch(`${http.baseUrl}/api/announcements/${annId}/attachments`, {
      method: 'POST',
      headers: { Cookie: `token=${generateToken(String(w.tutorA1._id))}` },
      body: pdfForm,
    });
    assert.equal(upRes.status, 201);
    const attId = (await upRes.json()).data.attachment.attachmentId;

    // Cross-tenant ownerB sees 404 on every endpoint targeting Institute A announcement or attachment
    assert.equal((await http.get(`/api/announcements/${annId}`, { as: w.ownerB })).status, 404);
    assert.equal((await http.patch(`/api/announcements/${annId}`, { as: w.ownerB, body: { title: 'Cross' } })).status, 404);
    assert.equal((await http.post(`/api/announcements/${annId}/archive`, { as: w.ownerB, body: {} })).status, 404);
    assert.equal((await http.get(`/api/announcements/${annId}/receipts`, { as: w.ownerB })).status, 404);
    assert.equal((await http.get(`/api/announcements/${annId}/attachments/${attId}/download`, { as: w.ownerB })).status, 404);
    assert.equal((await http.delete(`/api/announcements/${annId}/attachments/${attId}`, { as: w.ownerB })).status, 404);
    assert.equal((await http.get('/api/announcements', { as: w.ownerB })).body.data.announcements.length, 0);

    // Same-institute unenrolled student2User probing direct ID or attachment download receives 404
    assert.equal((await http.get(`/api/announcements/${annId}`, { as: fx.student2User })).status, 404);
    assert.equal((await http.post(`/api/announcements/${annId}/read`, { as: fx.student2User, body: {} })).status, 404);
    assert.equal((await http.get(`/api/announcements/${annId}/attachments/${attId}/download`, { as: fx.student2User })).status, 404);

    // Branch admin A2 probing Branch A1 announcement receives 404
    const a1Ann = await http.post('/api/announcements', {
      as: w.adminA1,
      body: { title: 'A1 Only', content: 'A1 branch notice', audienceType: 'institute', branchId: String(w.a1._id), action: 'publish' },
    });
    assert.equal(a1Ann.status, 201);
    const a1Id = a1Ann.body.data.announcement.id;
    assert.equal((await http.get(`/api/announcements/${a1Id}`, { as: w.adminA2 })).status, 404);
    assert.equal((await http.patch(`/api/announcements/${a1Id}`, { as: w.adminA2, body: { title: 'Hijack' } })).status, 404);

    // Branch admin A1 cannot modify owner's institute-wide broadcast
    const ownerInst = await http.post('/api/announcements', {
      as: w.ownerA,
      body: { title: 'Owner All-Branch', content: 'Policy', audienceType: 'institute', action: 'publish' },
    });
    assert.equal(
      (await http.patch(`/api/announcements/${ownerInst.body.data.announcement.id}`, { as: w.adminA1, body: { title: 'Edit' } })).status,
      403
    );

    // Draft announcement invisible to students/parents
    const draft = await http.post('/api/announcements', {
      as: w.ownerA,
      body: { title: 'Hidden Draft', content: 'Unpublished', audienceType: 'institute', action: 'draft' },
    });
    assert.equal((await http.get(`/api/announcements/${draft.body.data.announcement.id}`, { as: w.studentA1 })).status, 404);

    // Parent linked to child in batchA1 can download attachment while linked, loses access immediately when unlinked
    assert.equal((await http.get(`/api/announcements/${annId}/attachments/${attId}/download`, { as: w.parentA1 })).status, 200);
    await http.post(`/api/students/${fx.s1._id}/guardians/${fx.guardianLink._id}/unlink`, { as: w.ownerA, body: {} });
    assert.equal((await http.get(`/api/announcements/${annId}`, { as: w.parentA1 })).status, 404);
    assert.equal((await http.get(`/api/announcements/${annId}/attachments/${attId}/download`, { as: w.parentA1 })).status, 404);
  });

  test('branch suspension and archive immediately block branch admin announcement writes', async () => {
    await Branch.updateOne({ _id: w.a1._id }, { $set: { status: 'suspended' } }).byTenant(w.A._id);
    const sus = await http.post('/api/announcements', {
      as: w.adminA1,
      body: { title: 'Suspended Try', content: 'Should fail', audienceType: 'institute', branchId: String(w.a1._id) },
    });
    assert.equal(sus.status, 403);
    assert.equal(sus.body.code, 'BRANCH_SUSPENDED');

    await Branch.updateOne({ _id: w.a1._id }, { $set: { status: 'archived' } }).byTenant(w.A._id);
    const arc = await http.post('/api/announcements', {
      as: w.adminA1,
      body: { title: 'Archived Try', content: 'Should fail', audienceType: 'institute', branchId: String(w.a1._id) },
    });
    assert.equal(arc.status, 403);
    assert.equal(arc.body.code, 'BRANCH_ARCHIVED');
  });
});
