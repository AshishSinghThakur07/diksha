// Module 20 / Unit Tests — Database Schema Integrity, Indexes, tenantScope, AppendOnly Moderation Logs & Uniqueness Guards.

const { test, before, after, beforeEach, describe } = require('node:test');
const assert = require('node:assert/strict');
const db = require('../helpers/db');
const { build } = require('../helpers/world');
const { src } = require('../helpers/server');

const Community = src('models/Community');
const CommunityPost = src('models/CommunityPost');
const CommunityComment = src('models/CommunityComment');
const CommunityReaction = src('models/CommunityReaction');
const CommunityReport = src('models/CommunityReport');
const CommunityAttachment = src('models/CommunityAttachment');
const CommunityModerationLog = src('models/CommunityModerationLog');
const Batch = src('models/Batch');
const Institute = src('models/Institute');

let w;

before(async () => {
  await db.connect();
  await db.syncIndexes(
    Community,
    CommunityPost,
    CommunityComment,
    CommunityReaction,
    CommunityReport,
    CommunityAttachment,
    CommunityModerationLog,
    Batch
  );
});

after(async () => {
  await db.disconnect();
});

beforeEach(async () => {
  await db.clear();
  w = await build({ subscriptions: true });
});

describe('Module 20 — Community Database Architecture, Indexes & Constraints', () => {
  test('Institute exposes default communityPostTypes and conservative opt-in communityAllowParentReadOnly', async () => {
    const inst = await Institute.findById(w.A._id).lean();
    assert.equal(inst.settings.communityAllowParentReadOnly, false);
    assert.ok(Array.isArray(inst.settings.communityPostTypes));
    assert.ok(inst.settings.communityPostTypes.includes('General Discussion'));
    assert.ok(inst.settings.communityPostTypes.includes('Study Resource'));
  });

  test('enforces 1:1 batch community uniqueness, batch/branch cross-tenant checks, and tenantScope across all 7 models', async () => {
    const batchA = await Batch.create({
      instituteId: w.A._id,
      branchId: w.a1._id,
      name: 'JEE Physics Batch',
      batchCode: 'JEE-PHY1',
      createdBy: w.ownerA._id,
    });

    const comm = await Community.create({
      instituteId: w.A._id,
      branchId: w.a1._id,
      batchId: batchA._id,
      title: 'JEE Physics Community',
      createdBy: w.ownerA._id,
    });
    assert.ok(comm._id);
    assert.equal(comm.settings.allowParentReadOnly, false);

    // Duplicate community for same batch must fail unique index idx_community_batch_unique
    await assert.rejects(
      () =>
        Community.create({
          instituteId: w.A._id,
          branchId: w.a1._id,
          batchId: batchA._id,
          title: 'Duplicate Community',
          createdBy: w.ownerA._id,
        }),
      (err) => err.code === 11000
    );

    // Creating a community referencing Institute B branch inside Institute A must fail pre-validate
    await assert.rejects(() =>
      Community.create({
        instituteId: w.A._id,
        branchId: w.b1._id,
        batchId: batchA._id,
        title: 'Cross Tenant Branch',
        createdBy: w.ownerA._id,
      })
    );

    // Every new collection must reject unscoped queries with TenantScopeError
    for (const Model of [
      Community,
      CommunityPost,
      CommunityComment,
      CommunityReaction,
      CommunityReport,
      CommunityAttachment,
      CommunityModerationLog,
    ]) {
      await assert.rejects(() => Model.find({}).lean(), /without a valid tenant/i);
    }
  });

  test('enforces unique reaction constraint, unique pending report guard, post idempotency, and appendOnly moderation logs', async () => {
    const batch = await Batch.create({
      instituteId: w.A._id,
      branchId: w.a1._id,
      name: 'NEET Bio Batch',
      batchCode: 'NEET-B1',
      createdBy: w.ownerA._id,
    });
    const comm = await Community.create({
      instituteId: w.A._id,
      branchId: w.a1._id,
      batchId: batch._id,
      title: 'NEET Bio Community',
      createdBy: w.ownerA._id,
    });

    const post = await CommunityPost.create({
      instituteId: w.A._id,
      communityId: comm._id,
      batchId: batch._id,
      branchId: w.a1._id,
      authorId: w.tutorA1._id,
      authorRole: 'TUTOR',
      content: 'Read NCERT Chapter 3 before tomorrow quiz.',
      clientRequestId: 'req-post-001',
      createdBy: w.tutorA1._id,
    });

    // Idempotency key prevents duplicate posts from retries
    await assert.rejects(
      () =>
        CommunityPost.create({
          instituteId: w.A._id,
          communityId: comm._id,
          batchId: batch._id,
          branchId: w.a1._id,
          authorId: w.tutorA1._id,
          authorRole: 'TUTOR',
          content: 'Read NCERT Chapter 3 before tomorrow quiz.',
          clientRequestId: 'req-post-001',
          createdBy: w.tutorA1._id,
        }),
      (err) => err.code === 11000
    );

    // Unique reaction index prevents duplicate user reactions on the same target
    await CommunityReaction.create({
      instituteId: w.A._id,
      communityId: comm._id,
      batchId: batch._id,
      targetType: 'post',
      targetId: post._id,
      userId: w.studentA1._id,
      reactionType: 'like',
    });
    await assert.rejects(
      () =>
        CommunityReaction.create({
          instituteId: w.A._id,
          communityId: comm._id,
          batchId: batch._id,
          targetType: 'post',
          targetId: post._id,
          userId: w.studentA1._id,
          reactionType: 'helpful',
        }),
      (err) => err.code === 11000
    );

    // Unique pending report guard prevents spam duplicate pending reports
    const r1 = await CommunityReport.create({
      instituteId: w.A._id,
      communityId: comm._id,
      batchId: batch._id,
      targetType: 'post',
      targetId: post._id,
      targetAuthorId: w.tutorA1._id,
      reporterId: w.studentA1._id,
      reason: 'other',
    });
    await assert.rejects(
      () =>
        CommunityReport.create({
          instituteId: w.A._id,
          communityId: comm._id,
          batchId: batch._id,
          targetType: 'post',
          targetId: post._id,
          targetAuthorId: w.tutorA1._id,
          reporterId: w.studentA1._id,
          reason: 'spam',
        }),
      (err) => err.code === 11000
    );

    // Dismissing allows reporting cleanly again if resolved earlier
    await CommunityReport.updateOne({ _id: r1._id }, { $set: { status: 'dismissed' } }).byTenant(w.A._id);

    // Append-only CommunityModerationLog rejects edits and deletes
    const log = await CommunityModerationLog.create({
      instituteId: w.A._id,
      communityId: comm._id,
      batchId: batch._id,
      targetType: 'post',
      targetId: post._id,
      action: 'POST_PINNED',
      moderatorId: w.tutorA1._id,
      moderatorRole: 'TUTOR',
    });
    assert.ok(log._id);
    await assert.rejects(() =>
      CommunityModerationLog.updateOne({ _id: log._id }, { $set: { reason: 'tampered' } }).byTenant(w.A._id)
    );
    await assert.rejects(() =>
      CommunityModerationLog.deleteOne({ _id: log._id }).byTenant(w.A._id)
    );
  });
});
