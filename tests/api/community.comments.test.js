// Module 20 / API Tests — Comments, 1-Level Controlled Replies, Idempotency, Thread Locks & Comment Count Integrity.

const { test, before, after, beforeEach, describe } = require('node:test');
const assert = require('node:assert/strict');
const db = require('../helpers/db');
const api = require('../helpers/api');
const { build } = require('../helpers/world');
const { User, createStudent, createTutor, createTutorBranchAssignment } = require('../helpers/factories');
const { src } = require('../helpers/server');

const Batch = src('models/Batch');
const Community = src('models/Community');
const CommunityPost = src('models/CommunityPost');
const CommunityComment = src('models/CommunityComment');

let http;
let w;
let fx;

before(async () => {
  await db.connect();
  await db.syncIndexes(Batch, Community, CommunityPost, CommunityComment);
  http = await api.start();
});

after(async () => {
  await http.stop();
  await db.disconnect();
});

beforeEach(async () => {
  await db.clear();
  w = await build({ subscriptions: true });

  const s1 = await createStudent(w.A._id, w.a1._id, { admissionNumber: 'CMT-S1' });
  await User.updateOne({ _id: w.studentA1._id }, { $set: { linkedStudentId: s1._id } });

  const tutor = await createTutor(w.A._id, { linkedUserId: w.tutorA1._id, firstName: 'Prof.', lastName: 'Iyer' });
  await createTutorBranchAssignment(w.A._id, tutor._id, w.a1._id);

  const batchA1 = await Batch.create({
    instituteId: w.A._id,
    branchId: w.a1._id,
    name: 'Calculus Batch',
    batchCode: 'CAL-01',
    students: [{ studentId: s1._id }],
    tutors: [{ tutorId: tutor._id }],
    createdBy: w.ownerA._id,
  });

  const list = await http.get('/api/communities', { as: w.tutorA1 });
  const communityId = list.body.data.communities[0].id;
  const postRes = await http.post(`/api/communities/${communityId}/posts`, {
    as: w.tutorA1,
    body: { title: 'Integration Doubt Thread', content: 'Post your integration questions below.' },
  });
  const post2Res = await http.post(`/api/communities/${communityId}/posts`, {
    as: w.tutorA1,
    body: { title: 'Second Thread', content: 'Separate discussion post.' },
  });

  fx = {
    communityId,
    postId: postRes.body.data.post.id,
    otherPostId: post2Res.body.data.post.id,
    batchA1,
  };
});

describe('Module 20 Sprint 04 — Comments & 1-Level Controlled Replies', () => {
  test('supports comments, 1-level replies, depth guard, cross-post guard, duplicate deduplication, edits, locks & clean deletes', async () => {
    // Empty comment rejected
    const emptyRes = await http.post(`/api/communities/${fx.communityId}/posts/${fx.postId}/comments`, {
      as: w.studentA1,
      body: { content: '   ' },
    });
    assert.equal(emptyRes.status, 400);

    // Top-level comment with idempotency key
    const c1 = await http.post(`/api/communities/${fx.communityId}/posts/${fx.postId}/comments`, {
      as: w.studentA1,
      body: { content: 'How do I solve problem #4 using substitution?', clientRequestId: 'c-retry-1' },
    });
    assert.equal(c1.status, 201, c1.text);
    const commentId = c1.body.data.comment.id;

    // Duplicate retry returns same comment without double counting
    const c1Retry = await http.post(`/api/communities/${fx.communityId}/posts/${fx.postId}/comments`, {
      as: w.studentA1,
      body: { content: 'How do I solve problem #4 using substitution?', clientRequestId: 'c-retry-1' },
    });
    assert.equal(c1Retry.status, 200);
    assert.equal(c1Retry.body.data.deduplicated, true);

    // Teacher adds 1-level reply
    const r1 = await http.post(`/api/communities/${fx.communityId}/posts/${fx.postId}/comments`, {
      as: w.tutorA1,
      body: { content: 'Substitute u = tan(x/2) and apply half-angle identities.', parentCommentId: commentId },
    });
    assert.equal(r1.status, 201);
    const replyId = r1.body.data.comment.id;

    // Attempting level-2 reply to replyId must be rejected (400 MAX_COMMENT_DEPTH_EXCEEDED)
    const deepTry = await http.post(`/api/communities/${fx.communityId}/posts/${fx.postId}/comments`, {
      as: w.studentA1,
      body: { content: 'Nested too deep', parentCommentId: replyId },
    });
    assert.equal(deepTry.status, 400);
    assert.equal(deepTry.body.code, 'MAX_COMMENT_DEPTH_EXCEEDED');

    // Cross-post parentCommentId attack must fail 404
    const crossPostTry = await http.post(`/api/communities/${fx.communityId}/posts/${fx.otherPostId}/comments`, {
      as: w.studentA1,
      body: { content: 'Cross-post hijack', parentCommentId: commentId },
    });
    assert.equal(crossPostTry.status, 404);

    // Thread listing nests replies cleanly and reports accurate postCommentCount = 2
    const list1 = await http.get(`/api/communities/${fx.communityId}/posts/${fx.postId}/comments`, { as: w.studentA1 });
    assert.equal(list1.status, 200);
    assert.equal(list1.body.data.postCommentCount, 2);
    assert.equal(list1.body.data.comments.length, 1);
    assert.equal(list1.body.data.comments[0].replies.length, 1);
    assert.equal(list1.body.data.comments[0].replies[0].id, replyId);

    // Author edits comment; other non-moderator student cannot edit someone else's reply
    const editOk = await http.patch(`/api/communities/${fx.communityId}/comments/${commentId}`, {
      as: w.studentA1,
      body: { content: 'Edited: How to solve #4 and #5?', expectedUpdatedAt: c1.body.data.comment.updatedAt },
    });
    assert.equal(editOk.status, 200);
    assert.ok(editOk.body.data.comment.editedAt);

    const hijackEdit = await http.patch(`/api/communities/${fx.communityId}/comments/${replyId}`, {
      as: w.studentA1,
      body: { content: 'Tamper teacher reply' },
    });
    assert.equal(hijackEdit.status, 403);

    // Teacher locks post — student cannot add comments or edit comments while locked
    await http.patch(`/api/communities/${fx.communityId}/posts/${fx.postId}`, {
      as: w.tutorA1,
      body: { isLocked: true },
    });
    const lockedAdd = await http.post(`/api/communities/${fx.communityId}/posts/${fx.postId}/comments`, {
      as: w.studentA1,
      body: { content: 'Post is locked!' },
    });
    assert.equal(lockedAdd.status, 409);
    assert.equal(lockedAdd.body.code, 'DISCUSSION_LOCKED');

    // Teacher removes top-level comment -> soft-removes child reply too -> commentCount drops cleanly to 0
    const delParent = await http.delete(`/api/communities/${fx.communityId}/comments/${commentId}`, {
      as: w.tutorA1,
      body: { reason: 'Resolved off-topic' },
    });
    assert.equal(delParent.status, 200);
    const listAfterDel = await http.get(`/api/communities/${fx.communityId}/posts/${fx.postId}/comments`, { as: w.studentA1 });
    assert.equal(listAfterDel.body.data.postCommentCount, 0);
    assert.equal(listAfterDel.body.data.comments.length, 0);
  });
});
