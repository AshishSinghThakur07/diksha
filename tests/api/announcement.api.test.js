/* global FormData, Blob */
// Module 19 / API Tests — CRUD, Lifecycle, Audience Visibility, Batch Transfers, Read Receipts, Acknowledgements & Attachments.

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
const { generateToken } = src('utils/jwt');

let http;
let w;
let fx;

before(async () => {
  await db.connect();
  await db.syncIndexes(
    Announcement,
    AnnouncementReceipt,
    AnnouncementEvent,
    AnnouncementAttachment,
    Batch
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

  const s1 = await createStudent(w.A._id, w.a1._id, { admissionNumber: 'ANN-S1' });
  const s2 = await createStudent(w.A._id, w.a2._id, { admissionNumber: 'ANN-S2' });

  const student2User = await User.create({
    instituteId: w.A._id,
    fullName: 'Student A2',
    email: 'stu.a2@test.diksha',
    password: 'Password123!',
    role: 'student',
    linkedStudentId: s2._id,
    status: 'active',
  });

  await User.updateOne({ _id: w.studentA1._id }, { $set: { linkedStudentId: s1._id } });
  const p1 = await createParent(w.A._id, { linkedUserId: w.parentA1._id, firstName: 'Guardian', lastName: 'One' });
  await createGuardianLink(w.A._id, s1._id, p1._id, { relation: 'MOTHER', isPrimary: true });

  const tutor = await createTutor(w.A._id, { linkedUserId: w.tutorA1._id, firstName: 'Teacher', lastName: 'Meera' });
  await createTutorBranchAssignment(w.A._id, tutor._id, w.a1._id);

  const acadSession = await createAcademicSession(w.A._id, { name: '2026-27', sessionCode: 'AY26', status: 'active', isCurrent: true });

  const batchA1 = await Batch.create({
    instituteId: w.A._id,
    branchId: w.a1._id,
    name: 'Physics A1',
    batchCode: 'PHY-A1',
    students: [{ studentId: s1._id }],
    tutors: [{ tutorId: tutor._id }],
    createdBy: w.ownerA._id,
  });

  const batchA2 = await Batch.create({
    instituteId: w.A._id,
    branchId: w.a2._id,
    name: 'Chem A2',
    batchCode: 'CHM-A2',
    students: [{ studentId: s2._id }],
    createdBy: w.ownerA._id,
  });

  fx = { s1, s2, student2User, p1, tutor, acadSession, batchA1, batchA2 };
});

describe('Module 19 — /api/announcements End-to-End Workflows', () => {
  test('CRUD, lifecycle, pinning preserves publishedAt, concurrency lock, and retention archive', async () => {
    const meta = await http.get('/api/announcements/meta', { as: w.ownerA });
    assert.equal(meta.status, 200);
    assert.ok(meta.body.data.categories.includes('Examination Notice'));

    // Create draft
    const createdRes = await http.post('/api/announcements', {
      as: w.ownerA,
      body: {
        title: 'Mock Test Instructions',
        description: 'Arrive 15 minutes early',
        content: 'Bring admit card and calculator.',
        category: 'Examination Notice',
        priority: 'high',
        audienceType: 'institute',
        requiresAcknowledgement: true,
        action: 'draft',
      },
    });
    assert.equal(createdRes.status, 201, createdRes.text);
    const ann = createdRes.body.data.announcement;
    assert.equal(ann.status, 'draft');

    // Update draft & enforce optimistic lock
    const updatedRes = await http.patch(`/api/announcements/${ann.id}`, {
      as: w.ownerA,
      body: { title: 'Updated Mock Test Instructions', expectedUpdatedAt: ann.updatedAt },
    });
    assert.equal(updatedRes.status, 200);
    assert.equal(updatedRes.body.data.announcement.title, 'Updated Mock Test Instructions');

    const staleRes = await http.patch(`/api/announcements/${ann.id}`, {
      as: w.ownerA,
      body: { title: 'Stale Write', expectedUpdatedAt: ann.updatedAt },
    });
    assert.equal(staleRes.status, 409);
    assert.equal(staleRes.body.code, 'CONCURRENT_MODIFICATION');

    // Publish immediately
    const pubRes = await http.post(`/api/announcements/${ann.id}/publish`, { as: w.ownerA, body: {} });
    assert.equal(pubRes.status, 200);
    const originalPubAt = pubRes.body.data.announcement.publishedAt;
    assert.equal(pubRes.body.data.announcement.status, 'published');

    // Pinning keeps original publishedAt untouched!
    const pinRes = await http.patch(`/api/announcements/${ann.id}`, {
      as: w.ownerA,
      body: { isPinned: true },
    });
    assert.equal(pinRes.status, 200);
    assert.equal(pinRes.body.data.announcement.isPinned, true);
    assert.equal(pinRes.body.data.announcement.publishedAt, originalPubAt);

    // Retention delete on published soft-archives rather than purging audit history
    const delPublished = await http.delete(`/api/announcements/${ann.id}`, { as: w.ownerA });
    assert.equal(delPublished.status, 200);
    assert.equal(delPublished.body.data.mode, 'archived_by_retention');

    // Creating a draft & deleting hard-deletes draft
    const draft2 = await http.post('/api/announcements', {
      as: w.ownerA,
      body: { title: 'Disposable Draft', content: 'Temporary note', audienceType: 'institute' },
    });
    const delDraft = await http.delete(`/api/announcements/${draft2.body.data.announcement.id}`, { as: w.ownerA });
    assert.equal(delDraft.status, 200);
    assert.equal(delDraft.body.data.mode, 'hard_deleted_draft');
  });

  test('audience targeting, live batch transfers, read receipts, acknowledgements, and attachments work cleanly', async () => {
    // Teacher publishes batch-specific announcement requiring acknowledgement to batchA1
    const batchAnnRes = await http.post('/api/announcements', {
      as: w.tutorA1,
      body: {
        title: 'Physics Lab Change',
        content: 'Batch Alpha lab moves to Room 204.',
        category: 'Batch Update',
        priority: 'urgent',
        audienceType: 'batches',
        targetBatchIds: [String(fx.batchA1._id)],
        requiresAcknowledgement: true,
        action: 'publish',
      },
    });
    assert.equal(batchAnnRes.status, 201, batchAnnRes.text);
    const annId = batchAnnRes.body.data.announcement.id;

    // Upload valid PDF attachment via FormData multipart
    const pdfForm = new FormData();
    pdfForm.append('file', new Blob([Buffer.from('%PDF-1.4\n1 0 obj\n<<>>\nendobj\n')], { type: 'application/pdf' }), 'schedule.pdf');
    const upRes = await fetch(`${http.baseUrl}/api/announcements/${annId}/attachments`, {
      method: 'POST',
      headers: { Cookie: `token=${generateToken(String(w.tutorA1._id))}` },
      body: pdfForm,
    });
    assert.equal(upRes.status, 201);
    const upJson = await upRes.json();
    const attachmentId = upJson.data.attachment.attachmentId;

    // Reject spoofed executable pretending to be PDF
    const evilForm = new FormData();
    evilForm.append('file', new Blob([Buffer.from('MZ\x90\x00notapdf')], { type: 'application/pdf' }), 'bad.pdf');
    const badUp = await fetch(`${http.baseUrl}/api/announcements/${annId}/attachments`, {
      method: 'POST',
      headers: { Cookie: `token=${generateToken(String(w.tutorA1._id))}` },
      body: evilForm,
    });
    assert.equal(badUp.status, 400);

    // Enrolled student s1 + parent p1 see batchAnn; unenrolled student2User does NOT see it
    const s1Feed = await http.get('/api/announcements/my-feed', { as: w.studentA1 });
    assert.equal(s1Feed.status, 200);
    assert.equal(s1Feed.body.data.announcements.length, 1);

    const p1Feed = await http.get('/api/announcements/my-feed', { as: w.parentA1 });
    assert.equal(p1Feed.status, 200);
    assert.equal(p1Feed.body.data.announcements.length, 1);

    const s2FeedBefore = await http.get('/api/announcements/my-feed', { as: fx.student2User });
    assert.equal(s2FeedBefore.status, 200);
    assert.equal(s2FeedBefore.body.data.announcements.length, 0);

    // Unread count before reading -> 1
    const unreadBefore = await http.get('/api/announcements/unread-count', { as: w.studentA1 });
    assert.equal(unreadBefore.body.data.unreadCount, 1);
    assert.equal(unreadBefore.body.data.pendingAcknowledgementCount, 1);

    // Mark read & acknowledge + idempotent re-read never downgrades acknowledged -> viewed
    const read1 = await http.post(`/api/announcements/${annId}/read`, { as: w.studentA1, body: {} });
    assert.equal(read1.status, 200);
    assert.equal(read1.body.data.status, 'viewed');

    const ack1 = await http.post(`/api/announcements/${annId}/acknowledge`, { as: w.studentA1, body: {} });
    assert.equal(ack1.status, 200);
    assert.equal(ack1.body.data.status, 'acknowledged');

    const readAfterAck = await http.post(`/api/announcements/${annId}/read`, { as: w.studentA1, body: {} });
    assert.equal(readAfterAck.body.data.status, 'acknowledged');

    const unreadAfter = await http.get('/api/announcements/unread-count', { as: w.studentA1 });
    assert.equal(unreadAfter.body.data.unreadCount, 0);
    assert.equal(unreadAfter.body.data.pendingAcknowledgementCount, 0);

    // Authorized attachment download succeeds with nosniff + no-store
    const dlRes = await http.get(`/api/announcements/${annId}/attachments/${attachmentId}/download`, { as: w.studentA1 });
    assert.equal(dlRes.status, 200);
    assert.equal(dlRes.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(dlRes.headers.get('cache-control'), 'no-store');
    assert.ok(dlRes.text.startsWith('%PDF-1.4'));

    // Publisher receipt analytics reports viewedCount, acknowledgedCount, and pending parent unread recipient
    const recAnalytics = await http.get(`/api/announcements/${annId}/analytics`, { as: w.tutorA1 });
    assert.equal(recAnalytics.status, 200);
    assert.equal(recAnalytics.body.data.summary.viewedCount, 1);
    assert.equal(recAnalytics.body.data.summary.acknowledgedCount, 1);
    assert.ok(recAnalytics.body.data.unreadRecipients.some((u) => u.id === String(w.parentA1._id)));

    // Batch transfer rule: moving s1 out of batchA1 revokes s1 visibility; adding s2 to batchA1 grants s2 visibility
    await Batch.updateOne({ _id: fx.batchA1._id }, { $set: { students: [{ studentId: fx.s2._id }] } }).byTenant(w.A._id);
    assert.equal((await http.get('/api/announcements/my-feed', { as: w.studentA1 })).body.data.announcements.length, 0);
    assert.equal((await http.get('/api/announcements/my-feed', { as: fx.student2User })).body.data.announcements.length, 1);

    // Scheduled endpoint lists scheduled items cleanly
    const schedRes = await http.post('/api/announcements', {
      as: w.ownerA,
      body: {
        title: 'Future Annual Day',
        content: 'Details soon.',
        audienceType: 'roles',
        targetRoles: ['STUDENT', 'PARENT'],
        action: 'schedule',
        scheduledAt: '2099-11-27T10:00:00.000Z',
      },
    });
    assert.equal(schedRes.status, 201);
    const schedList = await http.get('/api/announcements/scheduled', { as: w.ownerA });
    assert.equal(schedList.status, 200);
    assert.equal(schedList.body.data.announcements.length, 1);
  });
});
