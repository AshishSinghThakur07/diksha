/* global FormData, Blob */
// Module 20 / Security Matrix — Auth, RBAC, Batch Membership & Live Transfers, Teacher/Parent Isolation, Cross-Tenant & Branch Status Gates.

const { test, before, after, beforeEach, describe } = require('node:test');
const assert = require('node:assert/strict');
const db = require('../helpers/db');
const api = require('../helpers/api');
const { build } = require('../helpers/world');
const {
  User,
  createStudent,
  createTutor,
  createTutorBranchAssignment,
  createParent,
  createGuardianLink,
} = require('../helpers/factories');
const { src } = require('../helpers/server');

const Batch = src('models/Batch');
const Branch = src('models/Branch');
const Institute = src('models/Institute');
const Community = src('models/Community');
const CommunityPost = src('models/CommunityPost');
const CommunityComment = src('models/CommunityComment');
const CommunityReaction = src('models/CommunityReaction');
const CommunityReport = src('models/CommunityReport');
const CommunityAttachment = src('models/CommunityAttachment');
const { generateToken } = src('utils/jwt');

let http;
let w;
let fx;

before(async () => {
  await db.connect();
  await db.syncIndexes(
    Batch,
    Community,
    CommunityPost,
    CommunityComment,
    CommunityReaction,
    CommunityReport,
    CommunityAttachment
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

  const s1 = await createStudent(w.A._id, w.a1._id, { admissionNumber: 'CSEC-S1', phone: '9800000001' });
  const s2 = await createStudent(w.A._id, w.a1._id, { admissionNumber: 'CSEC-S2', phone: '9800000002' });
  const s2User = await User.create({
    instituteId: w.A._id,
    fullName: 'Peer Student Two',
    email: 'csec.s2@test.diksha',
    password: 'Password123!',
    role: 'student',
    linkedStudentId: s2._id,
    status: 'active',
  });

  await User.updateOne({ _id: w.studentA1._id }, { $set: { linkedStudentId: s1._id, phone: '9911122233' } });

  const p1 = await createParent(w.A._id, { linkedUserId: w.parentA1._id, firstName: 'Parent', lastName: 'Alpha' });
  const guardianLink = await createGuardianLink(w.A._id, s1._id, p1._id, { relation: 'MOTHER', isPrimary: true });

  const tutor1 = await createTutor(w.A._id, { linkedUserId: w.tutorA1._id, firstName: 'Teacher', lastName: 'One' });
  await createTutorBranchAssignment(w.A._id, tutor1._id, w.a1._id);

  const tutor2User = await User.create({
    instituteId: w.A._id,
    fullName: 'Teacher Two',
    email: 'csec.t2@test.diksha',
    password: 'Password123!',
    role: 'teacher',
    status: 'active',
  });
  const tutor2 = await createTutor(w.A._id, { linkedUserId: tutor2User._id, firstName: 'Teacher', lastName: 'Two' });
  await createTutorBranchAssignment(w.A._id, tutor2._id, w.a1._id);

  const batchA1 = await Batch.create({
    instituteId: w.A._id,
    branchId: w.a1._id,
    name: 'Batch A1 Community',
    batchCode: 'CA1',
    students: [{ studentId: s1._id }],
    tutors: [{ tutorId: tutor1._id }],
    createdBy: w.ownerA._id,
  });
  const batchOtherA1 = await Batch.create({
    instituteId: w.A._id,
    branchId: w.a1._id,
    name: 'Batch Other A1',
    batchCode: 'OA1',
    students: [{ studentId: s2._id }],
    tutors: [{ tutorId: tutor2._id }],
    createdBy: w.ownerA._id,
  });
  const batchA2 = await Batch.create({
    instituteId: w.A._id,
    branchId: w.a2._id,
    name: 'Branch A2 Batch',
    batchCode: 'BA2',
    createdBy: w.ownerA._id,
  });

  // Sync communities across batches cleanly as ownerA
  const all = await http.get('/api/communities', { as: w.ownerA });
  const byCode = new Map(all.body.data.communities.map((c) => [c.batch.batchCode, c]));
  const commA1Id = byCode.get('CA1').id;
  const commOtherA1Id = byCode.get('OA1').id;
  const commA2Id = byCode.get('BA2').id;

  const postA1 = await http.post(`/api/communities/${commA1Id}/posts`, {
    as: w.studentA1,
    body: { title: 'Batch A1 Question', content: 'Help with quadratic equations.' },
  });
  const postA1Id = postA1.body.data.post.id;

  const pdfForm = new FormData();
  pdfForm.append('file', new Blob([Buffer.from('%PDF-1.4\nresource')], { type: 'application/pdf' }), 'notes.pdf');
  const up = await fetch(`${http.baseUrl}/api/communities/${commA1Id}/posts/${postA1Id}/attachments`, {
    method: 'POST',
    headers: { Cookie: `token=${generateToken(String(w.studentA1._id))}` },
    body: pdfForm,
  });
  const attId = (await up.json()).data.attachment.attachmentId;

  fx = {
    s1,
    s2,
    s2User,
    guardianLink,
    tutor1,
    tutor2User,
    batchA1,
    batchOtherA1,
    batchA2,
    commA1Id,
    commOtherA1Id,
    commA2Id,
    postA1Id,
    attId,
  };
});

describe('Module 20 Security Matrix', () => {
  test('anonymous 401 + no-store; superAdmin & adminNoBranch 403; author PII never leaked in community responses', async () => {
    const anon = await http.get('/api/communities');
    assert.equal(anon.status, 401);
    assert.equal(anon.headers.get('cache-control'), 'no-store');

    // Platform super_admin has zero tenant community visibility
    assert.equal((await http.get('/api/communities', { as: w.superAdmin })).status, 403);
    assert.equal((await http.get(`/api/communities/${fx.commA1Id}/feed`, { as: w.superAdmin })).status, 403);

    // Unassigned branch admin receives BRANCH_ACCESS_REQUIRED (403)
    const noGrant = await http.get('/api/communities', { as: w.adminNoBranch });
    assert.equal(noGrant.status, 403);
    assert.equal(noGrant.body.code, 'BRANCH_ACCESS_REQUIRED');

    // Author profile privacy check: phone/email must be stripped cleanly from feeds
    const feed = await http.get(`/api/communities/${fx.commA1Id}/feed`, { as: w.tutorA1 });
    assert.equal(feed.status, 200);
    const author = feed.body.data.posts[0].author;
    assert.equal(author.fullName, w.studentA1.fullName);
    assert.equal(author.phone, undefined);
    assert.equal(author.email, undefined);
  });

  test('student/teacher batch boundary isolation & live transfer/unassignment revocation', async () => {
    // Student2User (enrolled only in batchOtherA1) cannot access commA1Id, post, comment, react, report, or download attachments
    assert.equal((await http.get(`/api/communities/${fx.commA1Id}/feed`, { as: fx.s2User })).status, 403);
    assert.equal(
      (await http.post(`/api/communities/${fx.commA1Id}/posts`, { as: fx.s2User, body: { content: 'Intrude' } })).status,
      403
    );
    assert.equal(
      (await http.post(`/api/communities/${fx.commA1Id}/posts/${fx.postA1Id}/comments`, { as: fx.s2User, body: { content: 'Spy' } })).status,
      403
    );
    assert.equal(
      (await http.get(`/api/communities/${fx.commA1Id}/attachments/${fx.attId}/download`, { as: fx.s2User })).status,
      403
    );

    // Enrolled studentA1 cannot pin, lock, manage rules, or moderate
    assert.equal(
      (await http.patch(`/api/communities/${fx.commA1Id}/posts/${fx.postA1Id}`, { as: w.studentA1, body: { isPinned: true } })).status,
      403
    );
    assert.equal(
      (await http.patch(`/api/communities/${fx.commA1Id}/posts/${fx.postA1Id}`, { as: w.studentA1, body: { isLocked: true } })).status,
      403
    );
    assert.equal(
      (await http.patch(`/api/communities/${fx.commA1Id}`, { as: w.studentA1, body: { description: 'Hijack' } })).status,
      403
    );
    assert.equal((await http.get(`/api/communities/${fx.commA1Id}/moderation`, { as: w.studentA1 })).status, 403);

    // Live student removal immediately revokes access
    await Batch.updateOne({ _id: fx.batchA1._id }, { $set: { students: [] } }).byTenant(w.A._id);
    assert.equal((await http.get(`/api/communities/${fx.commA1Id}/feed`, { as: w.studentA1 })).status, 403);
    assert.equal(
      (await http.get(`/api/communities/${fx.commA1Id}/attachments/${fx.attId}/download`, { as: w.studentA1 })).status,
      403
    );

    // Teacher boundaries: tutorA1 cannot access unassigned same-branch community (403) or other-branch community (404)
    const unAssigned = await http.get(`/api/communities/${fx.commOtherA1Id}/feed`, { as: w.tutorA1 });
    assert.equal(unAssigned.status, 403);
    assert.equal(unAssigned.body.code, 'TUTOR_NOT_ASSIGNED_TO_BATCH');
    assert.equal((await http.get(`/api/communities/${fx.commA2Id}/feed`, { as: w.tutorA1 })).status, 404);

    // Removing tutor1 from batchA1 immediately revokes tutorA1 access
    await Batch.updateOne({ _id: fx.batchA1._id }, { $set: { tutors: [] } }).byTenant(w.A._id);
    assert.equal((await http.get(`/api/communities/${fx.commA1Id}/feed`, { as: w.tutorA1 })).status, 403);
  });

  test('parent read-only policy opt-in, strict write blocks, guardian unlink revocation & cross-tenant 404 / branch status gates', async () => {
    // 1. Default conservative block: parentA1 cannot read batchA1 community when policy is false
    const listDefault = await http.get('/api/communities', { as: w.parentA1 });
    assert.equal(listDefault.status, 200);
    assert.equal(listDefault.body.data.communities.length, 0);
    assert.equal(listDefault.body.data.meta.parentAccessDisabled, true);
    const blockedFeed = await http.get(`/api/communities/${fx.commA1Id}/feed`, { as: w.parentA1 });
    assert.equal(blockedFeed.status, 403);
    assert.equal(blockedFeed.body.code, 'PARENT_COMMUNITY_DISABLED');

    // 2. Partial opt-in (institute true, community false) still denies
    await Institute.updateOne({ _id: w.A._id }, { $set: { 'settings.communityAllowParentReadOnly': true } });
    assert.equal((await http.get(`/api/communities/${fx.commA1Id}/feed`, { as: w.parentA1 })).status, 403);

    // 3. Full opt-in allows linked parent read-only feed & downloads, STILL forbids post/comment/react/report/moderate
    await http.patch(`/api/communities/${fx.commA1Id}`, {
      as: w.ownerA,
      body: { settings: { allowParentReadOnly: true } },
    });
    const okParentFeed = await http.get(`/api/communities/${fx.commA1Id}/feed`, { as: w.parentA1 });
    assert.equal(okParentFeed.status, 200);
    assert.equal(okParentFeed.body.data.capabilities.isParentReadOnly, true);
    assert.equal((await http.get(`/api/communities/${fx.commA1Id}/attachments/${fx.attId}/download`, { as: w.parentA1 })).status, 200);

    // Parent remains blocked from unrelated batchOtherA1
    assert.equal((await http.get(`/api/communities/${fx.commOtherA1Id}/feed`, { as: w.parentA1 })).status, 403);

    // Parent NEVER gets write, react, report, or moderate endpoints
    assert.equal(
      (await http.post(`/api/communities/${fx.commA1Id}/posts`, { as: w.parentA1, body: { content: 'Blocked' } })).status,
      403
    );
    assert.equal(
      (await http.post(`/api/communities/${fx.commA1Id}/posts/${fx.postA1Id}/comments`, { as: w.parentA1, body: { content: 'Blocked' } })).status,
      403
    );
    assert.equal(
      (await http.post(`/api/communities/${fx.commA1Id}/reactions`, { as: w.parentA1, body: { targetType: 'post', targetId: fx.postA1Id, reactionType: 'like' } })).status,
      403
    );
    assert.equal(
      (await http.post(`/api/communities/${fx.commA1Id}/reports`, { as: w.parentA1, body: { targetType: 'post', targetId: fx.postA1Id, reason: 'other' } })).status,
      403
    );

    // Unlinking guardian immediately revokes parent visibility
    await http.post(`/api/students/${fx.s1._id}/guardians/${fx.guardianLink._id}/unlink`, { as: w.ownerA, body: {} });
    assert.equal((await http.get(`/api/communities/${fx.commA1Id}/feed`, { as: w.parentA1 })).status, 403);

    // 4. Cross-tenant (Institute B ownerB & Branch B admin) & cross-branch (adminA2 -> a1) always receive 404
    assert.equal((await http.get(`/api/communities/${fx.commA1Id}`, { as: w.ownerB })).status, 404);
    assert.equal((await http.get(`/api/communities/${fx.commA1Id}/feed`, { as: w.ownerB })).status, 404);
    assert.equal((await http.post(`/api/communities/${fx.commA1Id}/posts`, { as: w.ownerB, body: { content: 'Cross' } })).status, 404);
    assert.equal((await http.get(`/api/communities/${fx.commA1Id}/attachments/${fx.attId}/download`, { as: w.ownerB })).status, 404);
    assert.equal((await http.get(`/api/communities/${fx.commA1Id}/feed`, { as: w.adminA2 })).status, 404);

    // 5. Branch suspension and archival enforce BRANCH_SUSPENDED / BRANCH_ARCHIVED on branch admin writes
    await Branch.updateOne({ _id: w.a1._id }, { $set: { status: 'suspended' } }).byTenant(w.A._id);
    const susWrite = await http.post(`/api/communities/${fx.commA1Id}/posts`, {
      as: w.adminA1,
      body: { content: 'Suspended write' },
    });
    assert.equal(susWrite.status, 403);
    assert.equal(susWrite.body.code, 'BRANCH_SUSPENDED');

    await Branch.updateOne({ _id: w.a1._id }, { $set: { status: 'archived' } }).byTenant(w.A._id);
    const arcWrite = await http.post(`/api/communities/${fx.commA1Id}/posts`, {
      as: w.adminA1,
      body: { content: 'Archived write' },
    });
    assert.equal(arcWrite.status, 403);
    assert.equal(arcWrite.body.code, 'BRANCH_ARCHIVED');
  });
});
