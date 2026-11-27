/* global FormData, Blob */
// Module 20 / Unit & Error-Handling Tests — Validators, Attachments Limit, Service State Errors & Client Helpers.

const { test, before, after, beforeEach, describe } = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { pathToFileURL } = require('url');
const db = require('../helpers/db');
const api = require('../helpers/api');
const { build } = require('../helpers/world');
const { User, createStudent, createTutor, createTutorBranchAssignment } = require('../helpers/factories');
const { src } = require('../helpers/server');

const Batch = src('models/Batch');
const Community = src('models/Community');
const CommunityPost = src('models/CommunityPost');
const CommunityComment = src('models/CommunityComment');
const CommunityAttachment = src('models/CommunityAttachment');
const { generateToken } = src('utils/jwt');
const {
  parse,
  createPostSchema,
  createCommentSchema,
  updateCommunitySchema,
} = src('validators/community.validator');
const { MAX_ATTACHMENTS_PER_POST } = src('services/communityAttachments.service');

let http;
let w;
let fx;
let describeError;

before(async () => {
  await db.connect();
  await db.syncIndexes(Batch, Community, CommunityPost, CommunityComment, CommunityAttachment);
  http = await api.start();
  ({ describeError } = await import(
    pathToFileURL(path.resolve(__dirname, '../../client/src/utils/describeError.js')).href
  ));
});

after(async () => {
  await http.stop();
  await db.disconnect();
});

beforeEach(async () => {
  await db.clear();
  w = await build({ subscriptions: true });

  const s1 = await createStudent(w.A._id, w.a1._id, { admissionNumber: 'ERR-S1' });
  await User.updateOne({ _id: w.studentA1._id }, { $set: { linkedStudentId: s1._id } });

  const tutor = await createTutor(w.A._id, { linkedUserId: w.tutorA1._id, firstName: 'Dr.', lastName: 'Verma' });
  await createTutorBranchAssignment(w.A._id, tutor._id, w.a1._id);

  await Batch.create({
    instituteId: w.A._id,
    branchId: w.a1._id,
    name: 'Error Test Batch',
    batchCode: 'ERR-01',
    students: [{ studentId: s1._id }],
    tutors: [{ tutorId: tutor._id }],
    createdBy: w.ownerA._id,
  });

  const list = await http.get('/api/communities', { as: w.tutorA1 });
  fx = { communityId: list.body.data.communities[0].id };
});

describe('Module 20 Sprint 10 — Validation & Comprehensive Error Handling', () => {
  test('strict Zod schemas reject mass-assignment keys and invalid payloads', () => {
    assert.throws(() =>
      parse(createPostSchema, { content: 'Hello', instituteId: '64b64b64b64b64b64b64b601' })
    );
    assert.throws(() => parse(createPostSchema, { content: '   ' }));
    assert.throws(() =>
      parse(createCommentSchema, { content: 'Nice', postId: '64b64b64b64b64b64b64b601' })
    );
    assert.throws(() => parse(updateCommunitySchema, {}));
  });

  test('enforces invalid ObjectId 400, missing entities 404, student-post-disabled 403, pin limit 409 & inactive community 409', async () => {
    // Invalid ObjectId
    assert.equal((await http.get('/api/communities/not-an-id', { as: w.ownerA })).status, 400);
    // Missing community ID -> 404
    assert.equal((await http.get('/api/communities/64b64b64b64b64b64b64b699', { as: w.ownerA })).status, 404);

    // Unsupported postType -> 400 INVALID_POST_TYPE
    const badType = await http.post(`/api/communities/${fx.communityId}/posts`, {
      as: w.studentA1,
      body: { content: 'Valid body', postType: 'Arbitrary Custom Type' },
    });
    assert.equal(badType.status, 400);
    assert.equal(badType.body.code, 'INVALID_POST_TYPE');

    // Pin limit enforcement (set maxPinnedPosts = 1, pin 1st, 2nd fails 409 PIN_LIMIT_REACHED)
    await http.patch(`/api/communities/${fx.communityId}`, {
      as: w.tutorA1,
      body: { settings: { maxPinnedPosts: 1, allowStudentPosts: false } },
    });

    const blockedStuPost = await http.post(`/api/communities/${fx.communityId}/posts`, {
      as: w.studentA1,
      body: { content: 'Should fail because student posts disabled' },
    });
    assert.equal(blockedStuPost.status, 403);
    assert.equal(blockedStuPost.body.code, 'STUDENT_POSTS_DISABLED');

    const pin1 = await http.post(`/api/communities/${fx.communityId}/posts`, {
      as: w.tutorA1,
      body: { content: 'Pinned notice 1', isPinned: true },
    });
    assert.equal(pin1.status, 201);
    const pin2 = await http.post(`/api/communities/${fx.communityId}/posts`, {
      as: w.tutorA1,
      body: { content: 'Pinned notice 2', isPinned: true },
    });
    assert.equal(pin2.status, 409);
    assert.equal(pin2.body.code, 'PIN_LIMIT_REACHED');

    // Setting community status = inactive blocks comments and reactions -> 409 COMMUNITY_INACTIVE
    await http.patch(`/api/communities/${fx.communityId}`, {
      as: w.ownerA,
      body: { status: 'inactive' },
    });
    const reactInactive = await http.post(`/api/communities/${fx.communityId}/reactions`, {
      as: w.studentA1,
      body: { targetType: 'post', targetId: pin1.body.data.post.id, reactionType: 'like' },
    });
    assert.equal(reactInactive.status, 409);
    assert.equal(reactInactive.body.code, 'COMMUNITY_INACTIVE');
  });

  test('rejects spoofed attachments, executable MIME types, >5 attachments per post, and classifies HTTP errors in UI helper', async () => {
    const postRes = await http.post(`/api/communities/${fx.communityId}/posts`, {
      as: w.tutorA1,
      body: { content: 'Upload boundary post' },
    });
    const postId = postRes.body.data.post.id;

    // 1. Spoofed EXE pretending to be PDF -> 400 INVALID_FILE_SIGNATURE
    const spoofForm = new FormData();
    spoofForm.append('file', new Blob([Buffer.from('MZ\x90\x00spoof')], { type: 'application/pdf' }), 'evil.pdf');
    const badUp = await fetch(`${http.baseUrl}/api/communities/${fx.communityId}/posts/${postId}/attachments`, {
      method: 'POST',
      headers: { Cookie: `token=${generateToken(String(w.tutorA1._id))}` },
      body: spoofForm,
    });
    assert.equal(badUp.status, 400);
    const badJson = await badUp.json();
    assert.equal(badJson.code, 'INVALID_FILE_SIGNATURE');

    // 2. Upload MAX_ATTACHMENTS_PER_POST (5) valid PDFs; 6th fails cleanly with ATTACHMENT_LIMIT_REACHED
    for (let i = 1; i <= MAX_ATTACHMENTS_PER_POST; i += 1) {
      const form = new FormData();
      form.append('file', new Blob([Buffer.from(`%PDF-1.4\nfile ${i}`)], { type: 'application/pdf' }), `note-${i}.pdf`);
      const okUp = await fetch(`${http.baseUrl}/api/communities/${fx.communityId}/posts/${postId}/attachments`, {
        method: 'POST',
        headers: { Cookie: `token=${generateToken(String(w.tutorA1._id))}` },
        body: form,
      });
      assert.equal(okUp.status, 201);
    }

    const extraForm = new FormData();
    extraForm.append('file', new Blob([Buffer.from('%PDF-1.4\nextra')], { type: 'application/pdf' }), 'note-6.pdf');
    const limitUp = await fetch(`${http.baseUrl}/api/communities/${fx.communityId}/posts/${postId}/attachments`, {
      method: 'POST',
      headers: { Cookie: `token=${generateToken(String(w.tutorA1._id))}` },
      body: extraForm,
    });
    assert.equal(limitUp.status, 400);
    assert.equal((await limitUp.json()).code, 'ATTACHMENT_LIMIT_REACHED');

    // 3. UI error classification helper safely interprets server failures
    assert.equal(describeError({ response: { status: 409, data: { message: 'Locked' } } }).kind, 'conflict');
    assert.equal(describeError({ response: { status: 413, data: { message: 'Huge' } } }).kind, 'fileTooLarge');
    assert.equal(describeError({ response: { status: 503, data: { message: 'Down' } } }).kind, 'unavailable');
  });
});
