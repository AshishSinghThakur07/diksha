// Module 20 / API Tests — Reactions (Add, Switch, Remove), Comment Reactions, Policy Gates & Concurrent Count Safety.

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
const CommunityReaction = src('models/CommunityReaction');

let http;
let w;
let fx;

before(async () => {
  await db.connect();
  await db.syncIndexes(Batch, Community, CommunityPost, CommunityComment, CommunityReaction);
  http = await api.start();
});

after(async () => {
  await http.stop();
  await db.disconnect();
});

beforeEach(async () => {
  await db.clear();
  w = await build({ subscriptions: true });

  const s1 = await createStudent(w.A._id, w.a1._id, { admissionNumber: 'RXN-S1' });
  const s2 = await createStudent(w.A._id, w.a1._id, { admissionNumber: 'RXN-S2' });
  const s2User = await User.create({
    instituteId: w.A._id,
    fullName: 'Student Two',
    email: 'rxn.s2@test.diksha',
    password: 'Password123!',
    role: 'student',
    linkedStudentId: s2._id,
    status: 'active',
  });
  await User.updateOne({ _id: w.studentA1._id }, { $set: { linkedStudentId: s1._id } });

  const tutor = await createTutor(w.A._id, { linkedUserId: w.tutorA1._id, firstName: 'Dr.', lastName: 'Nair' });
  await createTutorBranchAssignment(w.A._id, tutor._id, w.a1._id);

  await Batch.create({
    instituteId: w.A._id,
    branchId: w.a1._id,
    name: 'Organic Batch',
    batchCode: 'ORG-01',
    students: [{ studentId: s1._id }, { studentId: s2._id }],
    tutors: [{ tutorId: tutor._id }],
    createdBy: w.ownerA._id,
  });

  const list = await http.get('/api/communities', { as: w.tutorA1 });
  const communityId = list.body.data.communities[0].id;
  const postRes = await http.post(`/api/communities/${communityId}/posts`, {
    as: w.tutorA1,
    body: { title: 'Test Reaction Target', content: 'Solved assignment attached.' },
  });
  const postId = postRes.body.data.post.id;
  const commentRes = await http.post(`/api/communities/${communityId}/posts/${postId}/comments`, {
    as: w.studentA1,
    body: { content: 'Very helpful!' },
  });
  const commentId = commentRes.body.data.comment.id;

  fx = { communityId, postId, commentId, s2User };
});

describe('Module 20 Sprint 05 — Community Reactions & Concurrency Safety', () => {
  test('adds, switches, and removes post/comment reactions cleanly while reconciling concurrent bursts without drift', async () => {
    // 1. Add reaction
    const r1 = await http.post(`/api/communities/${fx.communityId}/reactions`, {
      as: w.studentA1,
      body: { targetType: 'post', targetId: fx.postId, reactionType: 'like' },
    });
    assert.equal(r1.status, 200);
    assert.equal(r1.body.data.myReaction, 'like');
    assert.deepEqual(r1.body.data.reactionCounts, { like: 1, helpful: 0, celebrate: 0 });

    // 2. Switch reaction cleanly updates same record rather than duplicating
    const rSwitch = await http.post(`/api/communities/${fx.communityId}/reactions`, {
      as: w.studentA1,
      body: { targetType: 'post', targetId: fx.postId, reactionType: 'helpful' },
    });
    assert.equal(rSwitch.status, 200);
    assert.equal(rSwitch.body.data.myReaction, 'helpful');
    assert.deepEqual(rSwitch.body.data.reactionCounts, { like: 0, helpful: 1, celebrate: 0 });

    // 3. Simultaneous concurrent reaction burst settles cleanly on exact counts with no drift
    const burst = await Promise.all([
      http.post(`/api/communities/${fx.communityId}/reactions`, {
        as: fx.s2User,
        body: { targetType: 'post', targetId: fx.postId, reactionType: 'like' },
      }),
      http.post(`/api/communities/${fx.communityId}/reactions`, {
        as: fx.s2User,
        body: { targetType: 'post', targetId: fx.postId, reactionType: 'celebrate' },
      }),
      http.post(`/api/communities/${fx.communityId}/reactions`, {
        as: w.tutorA1,
        body: { targetType: 'post', targetId: fx.postId, reactionType: 'helpful' },
      }),
    ]);
    assert.deepEqual(burst.map((r) => r.status), [200, 200, 200]);

    const feedRes = await http.get(`/api/communities/${fx.communityId}/feed`, { as: fx.s2User });
    const postAfter = feedRes.body.data.posts[0];
    const totalReactions =
      postAfter.reactionCounts.like + postAfter.reactionCounts.helpful + postAfter.reactionCounts.celebrate;
    assert.equal(totalReactions, 3); // studentA1 + s2User + tutorA1
    assert.equal(postAfter.reactionCounts.helpful, 2);

    // 4. React to a comment & then remove reaction
    const cr = await http.post(`/api/communities/${fx.communityId}/reactions`, {
      as: w.tutorA1,
      body: { targetType: 'comment', targetId: fx.commentId, reactionType: 'celebrate' },
    });
    assert.equal(cr.status, 200);
    assert.equal(cr.body.data.reactionCounts.celebrate, 1);

    const delR = await http.delete(
      `/api/communities/${fx.communityId}/reactions?targetType=comment&targetId=${fx.commentId}`,
      { as: w.tutorA1 }
    );
    assert.equal(delR.status, 200);
    assert.equal(delR.body.data.myReaction, null);
    assert.equal(delR.body.data.reactionCounts.celebrate, 0);

    // 5. Disabling reactions in community settings rejects new reactions with 403 REACTIONS_DISABLED
    await http.patch(`/api/communities/${fx.communityId}`, {
      as: w.tutorA1,
      body: { settings: { allowReactions: false } },
    });
    const blocked = await http.post(`/api/communities/${fx.communityId}/reactions`, {
      as: w.studentA1,
      body: { targetType: 'post', targetId: fx.postId, reactionType: 'like' },
    });
    assert.equal(blocked.status, 403);
    assert.equal(blocked.body.code, 'REACTIONS_DISABLED');
  });
});
