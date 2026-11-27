/* global FormData, Blob */
// Module 20 / API Tests — Community Sync, Feed, Post CRUD, Pinning, Locking, Idempotency & Private Attachments.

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
} = require('../helpers/factories');
const { src } = require('../helpers/server');

const Batch = src('models/Batch');
const Community = src('models/Community');
const CommunityPost = src('models/CommunityPost');
const CommunityAttachment = src('models/CommunityAttachment');
const CommunityModerationLog = src('models/CommunityModerationLog');
const { generateToken } = src('utils/jwt');

let http;
let w;
let fx;

before(async () => {
  await db.connect();
  await db.syncIndexes(Batch, Community, CommunityPost, CommunityAttachment, CommunityModerationLog);
  http = await api.start();
});

after(async () => {
  await http.stop();
  await db.disconnect();
});

beforeEach(async () => {
  await db.clear();
  w = await build({ subscriptions: true });

  const s1 = await createStudent(w.A._id, w.a1._id, { admissionNumber: 'COM-S1' });
  const s2 = await createStudent(w.A._id, w.a1._id, { admissionNumber: 'COM-S2' });

  const student2User = await User.create({
    instituteId: w.A._id,
    fullName: 'Other Student A',
    email: 'comm.s2@test.diksha',
    password: 'Password123!',
    role: 'student',
    linkedStudentId: s2._id,
    status: 'active',
  });

  await User.updateOne({ _id: w.studentA1._id }, { $set: { linkedStudentId: s1._id } });

  const tutor = await createTutor(w.A._id, { linkedUserId: w.tutorA1._id, firstName: 'Dr.', lastName: 'Sharma' });
  await createTutorBranchAssignment(w.A._id, tutor._id, w.a1._id);

  await createAcademicSession(w.A._id, { name: '2026-27', sessionCode: 'AY26', status: 'active', isCurrent: true });

  const batchA1 = await Batch.create({
    instituteId: w.A._id,
    branchId: w.a1._id,
    name: 'Morning Chemistry Batch',
    batchCode: 'CHM-M1',
    students: [{ studentId: s1._id }],
    tutors: [{ tutorId: tutor._id }],
    createdBy: w.ownerA._id,
  });

  const batchOther = await Batch.create({
    instituteId: w.A._id,
    branchId: w.a1._id,
    name: 'Evening Maths Batch',
    batchCode: 'MTH-E1',
    students: [{ studentId: s2._id }],
    createdBy: w.ownerA._id,
  });

  fx = { s1, s2, student2User, tutor, batchA1, batchOther };
});

describe('Module 20 Sprint 03 — Batch Community & Post CRUD / Feed / Attachment APIs', () => {
  test('auto-syncs batch communities per enrolled member, posts discussion, deduplicates retries, pins preserving order & enforces optimistic concurrency', async () => {
    // Enrolled student sees ONLY batchA1 community
    const stuList = await http.get('/api/communities', { as: w.studentA1 });
    assert.equal(stuList.status, 200, stuList.text);
    assert.equal(stuList.body.data.communities.length, 1);
    const comm = stuList.body.data.communities[0];
    assert.equal(comm.batch.batchCode, 'CHM-M1');
    const communityId = comm.id;

    // Unenrolled student2User sees only their own batch (batchOther), never batchA1
    const otherStuList = await http.get('/api/communities', { as: fx.student2User });
    assert.equal(otherStuList.status, 200);
    assert.equal(otherStuList.body.data.communities[0].batch.batchCode, 'MTH-E1');
    assert.equal((await http.get(`/api/communities/${communityId}`, { as: fx.student2User })).status, 403);

    // Student creates a post with idempotency key
    const p1 = await http.post(`/api/communities/${communityId}/posts`, {
      as: w.studentA1,
      body: {
        title: 'Organic Mechanism Question',
        content: 'Can we review SN1 vs SN2 stereochemistry?',
        postType: 'Doubt',
        clientRequestId: 'retry-key-1',
      },
    });
    assert.equal(p1.status, 201);
    const postId = p1.body.data.post.id;
    assert.equal(p1.body.data.post.author.email, undefined); // no PII leak
    assert.equal(p1.body.data.post.author.fullName, w.studentA1.fullName);

    // Retry with identical clientRequestId returns deduplicated without inserting duplicate
    const p1Retry = await http.post(`/api/communities/${communityId}/posts`, {
      as: w.studentA1,
      body: {
        title: 'Organic Mechanism Question',
        content: 'Can we review SN1 vs SN2 stereochemistry?',
        postType: 'Doubt',
        clientRequestId: 'retry-key-1',
      },
    });
    assert.equal(p1Retry.status, 200);
    assert.equal(p1Retry.body.data.deduplicated, true);
    assert.equal(p1Retry.body.data.post.id, postId);

    // Student edits own post + stale optimistic lock fails with 409 CONCURRENT_MODIFICATION
    const origUpdated = p1.body.data.post.updatedAt;
    const edited = await http.patch(`/api/communities/${communityId}/posts/${postId}`, {
      as: w.studentA1,
      body: { content: 'Updated SN1 vs SN2 question.', expectedUpdatedAt: origUpdated },
    });
    assert.equal(edited.status, 200);
    assert.ok(edited.body.data.post.editedAt);

    const stale = await http.patch(`/api/communities/${communityId}/posts/${postId}`, {
      as: w.studentA1,
      body: { content: 'Stale write', expectedUpdatedAt: origUpdated },
    });
    assert.equal(stale.status, 409);
    assert.equal(stale.body.code, 'CONCURRENT_MODIFICATION');

    // Teacher creates a second post & pins it preserving original createdAt
    const p2 = await http.post(`/api/communities/${communityId}/posts`, {
      as: w.tutorA1,
      body: {
        title: 'Formula Sheet',
        content: 'Attached reaction summary.',
        postType: 'Study Resource',
      },
    });
    assert.equal(p2.status, 201);
    const tPostId = p2.body.data.post.id;
    const origCreatedAt = p2.body.data.post.createdAt;

    // Upload valid PDF attachment & download cleanly
    const pdfForm = new FormData();
    pdfForm.append('file', new Blob([Buffer.from('%PDF-1.4\n1 0 obj\n<<>>\nendobj\n')], { type: 'application/pdf' }), 'formulas.pdf');
    const upRes = await fetch(`${http.baseUrl}/api/communities/${communityId}/posts/${tPostId}/attachments`, {
      method: 'POST',
      headers: { Cookie: `token=${generateToken(String(w.tutorA1._id))}` },
      body: pdfForm,
    });
    assert.equal(upRes.status, 201);
    const attId = (await upRes.json()).data.attachment.attachmentId;

    const dlRes = await http.get(`/api/communities/${communityId}/attachments/${attId}/download`, { as: w.studentA1 });
    assert.equal(dlRes.status, 200);
    assert.equal(dlRes.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(dlRes.headers.get('cache-control'), 'no-store');
    assert.ok(dlRes.text.startsWith('%PDF-1.4'));

    // Pin teacher post — pinned post floats first in feed while keeping original createdAt
    const pinned = await http.patch(`/api/communities/${communityId}/posts/${tPostId}`, {
      as: w.tutorA1,
      body: { isPinned: true },
    });
    assert.equal(pinned.status, 200);
    assert.equal(pinned.body.data.post.isPinned, true);
    assert.equal(pinned.body.data.post.createdAt, origCreatedAt);

    const feedRes = await http.get(`/api/communities/${communityId}/feed`, { as: w.studentA1 });
    assert.equal(feedRes.status, 200);
    assert.equal(feedRes.body.data.posts.length, 2);
    assert.equal(feedRes.body.data.posts[0].id, tPostId);

    // Removing student's post soft-deletes & decrements postCount
    const delRes = await http.delete(`/api/communities/${communityId}/posts/${postId}`, { as: w.studentA1, body: {} });
    assert.equal(delRes.status, 200);
    const feedAfterDel = await http.get(`/api/communities/${communityId}/feed`, { as: w.studentA1 });
    assert.equal(feedAfterDel.body.data.posts.length, 1);

    // Deleting teacher post cleans up its attachment so subsequent download fails 404
    await http.delete(`/api/communities/${communityId}/posts/${tPostId}`, { as: w.tutorA1, body: {} });
    assert.equal((await http.get(`/api/communities/${communityId}/attachments/${attId}/download`, { as: w.studentA1 })).status, 404);
  });
});
