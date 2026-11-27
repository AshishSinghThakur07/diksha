// Module 20 / API Tests — Moderation Queue, Reporting, Warning Logs & Community Locking Rules.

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
const CommunityReport = src('models/CommunityReport');
const CommunityModerationLog = src('models/CommunityModerationLog');

let http;
let w;
let fx;

before(async () => {
  await db.connect();
  await db.syncIndexes(Batch, Community, CommunityPost, CommunityComment, CommunityReport, CommunityModerationLog);
  http = await api.start();
});

after(async () => {
  await http.stop();
  await db.disconnect();
});

beforeEach(async () => {
  await db.clear();
  w = await build({ subscriptions: true });

  const s1 = await createStudent(w.A._id, w.a1._id, { admissionNumber: 'MOD-S1' });
  const s2 = await createStudent(w.A._id, w.a1._id, { admissionNumber: 'MOD-S2' });
  const s2User = await User.create({
    instituteId: w.A._id,
    fullName: 'Reporter Student',
    email: 'mod.s2@test.diksha',
    password: 'Password123!',
    role: 'student',
    linkedStudentId: s2._id,
    status: 'active',
  });
  await User.updateOne({ _id: w.studentA1._id }, { $set: { linkedStudentId: s1._id } });

  const tutor = await createTutor(w.A._id, { linkedUserId: w.tutorA1._id, firstName: 'Mod', lastName: 'Tutor' });
  await createTutorBranchAssignment(w.A._id, tutor._id, w.a1._id);

  await Batch.create({
    instituteId: w.A._id,
    branchId: w.a1._id,
    name: 'Moderation Batch',
    batchCode: 'MOD-01',
    students: [{ studentId: s1._id }, { studentId: s2._id }],
    tutors: [{ tutorId: tutor._id }],
    createdBy: w.ownerA._id,
  });

  const list = await http.get('/api/communities', { as: w.tutorA1 });
  const communityId = list.body.data.communities[0].id;
  const p1 = await http.post(`/api/communities/${communityId}/posts`, {
    as: w.studentA1,
    body: { title: 'Post 1', content: 'Potential spam link http://example.invalid' },
  });
  const p2 = await http.post(`/api/communities/${communityId}/posts`, {
    as: w.studentA1,
    body: { title: 'Post 2', content: 'Inappropriate remark' },
  });

  fx = { communityId, post1Id: p1.body.data.post.id, post2Id: p2.body.data.post.id, s2User };
});

describe('Module 20 Sprint 08 — Community Moderation, Reporting & Governance Controls', () => {
  test('supports report submission, duplicate/self-report prevention, review actions, warning logs & community lock controls', async () => {
    // Self-reporting blocked
    const selfRep = await http.post(`/api/communities/${fx.communityId}/reports`, {
      as: w.studentA1,
      body: { targetType: 'post', targetId: fx.post1Id, reason: 'spam' },
    });
    assert.equal(selfRep.status, 400);
    assert.equal(selfRep.body.code, 'CANNOT_REPORT_OWN_CONTENT');

    // Peer student s2User reports post1
    const rep1 = await http.post(`/api/communities/${fx.communityId}/reports`, {
      as: fx.s2User,
      body: { targetType: 'post', targetId: fx.post1Id, reason: 'spam', description: 'Unsolicited link' },
    });
    assert.equal(rep1.status, 201, rep1.text);
    const report1Id = rep1.body.data.report.id;

    // Duplicate pending report from same reporter rejected 409
    const dupRep = await http.post(`/api/communities/${fx.communityId}/reports`, {
      as: fx.s2User,
      body: { targetType: 'post', targetId: fx.post1Id, reason: 'harassment' },
    });
    assert.equal(dupRep.status, 409);
    assert.equal(dupRep.body.code, 'REPORT_ALREADY_PENDING');

    // Student cannot inspect moderation queue (403)
    assert.equal((await http.get(`/api/communities/${fx.communityId}/moderation`, { as: w.studentA1 })).status, 403);

    // Teacher inspects queue
    const q1 = await http.get(`/api/communities/${fx.communityId}/moderation`, { as: w.tutorA1 });
    assert.equal(q1.status, 200);
    assert.equal(q1.body.data.pendingCount, 1);

    // Teacher dismisses report1 cleanly
    const dismissRes = await http.patch(`/api/communities/${fx.communityId}/moderation/${report1Id}`, {
      as: w.tutorA1,
      body: { action: 'dismiss', resolutionNote: 'False alarm' },
    });
    assert.equal(dismissRes.status, 200);
    assert.equal(dismissRes.body.data.report.status, 'dismissed');

    // Double review blocked 409
    const doubleRev = await http.patch(`/api/communities/${fx.communityId}/moderation/${report1Id}`, {
      as: w.tutorA1,
      body: { action: 'warn_author' },
    });
    assert.equal(doubleRev.status, 409);

    // Peer student reports post2 -> teacher executes remove_and_warn
    const rep2 = await http.post(`/api/communities/${fx.communityId}/reports`, {
      as: fx.s2User,
      body: { targetType: 'post', targetId: fx.post2Id, reason: 'harassment' },
    });
    const rev2 = await http.patch(`/api/communities/${fx.communityId}/moderation/${rep2.body.data.report.id}`, {
      as: w.tutorA1,
      body: { action: 'remove_and_warn', resolutionNote: 'Follow batch conduct rules' },
    });
    assert.equal(rev2.status, 200);
    assert.equal(rev2.body.data.report.status, 'content_removed');

    // Removed post no longer appears in feed & logs show USER_WARNED + REPORT_CONTENT_REMOVED
    const feedAfter = await http.get(`/api/communities/${fx.communityId}/feed`, { as: w.studentA1 });
    assert.equal(feedAfter.body.data.posts.length, 1);
    const q2 = await http.get(`/api/communities/${fx.communityId}/moderation`, { as: w.tutorA1 });
    assert.ok(q2.body.data.logs.some((l) => l.action === 'USER_WARNED'));
    assert.ok(q2.body.data.logs.some((l) => l.action === 'REPORT_CONTENT_REMOVED'));

    // Locking community blocks new student/teacher posts via backend policy
    const lockRes = await http.patch(`/api/communities/${fx.communityId}`, {
      as: w.tutorA1,
      body: { status: 'locked', guidelines: 'Exam week silence mode.' },
    });
    assert.equal(lockRes.status, 200);
    assert.equal(lockRes.body.data.community.status, 'locked');

    const postWhileLocked = await http.post(`/api/communities/${fx.communityId}/posts`, {
      as: w.studentA1,
      body: { content: 'Should fail while locked' },
    });
    assert.equal(postWhileLocked.status, 409);
    assert.equal(postWhileLocked.body.code, 'COMMUNITY_LOCKED');
  });
});
