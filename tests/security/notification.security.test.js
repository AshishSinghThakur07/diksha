// tests/security/notification.security.test.js
// Module 25 Sprint 09 — Security Matrix: Cross-Tenant Isolation, Peer Boundary,
// Role Authorization Matrix, Quiet Hours Enforcement & Idempotency.

const { describe, it, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const db = require('../helpers/db');
const api = require('../helpers/api');
const { build } = require('../helpers/world');
const f = require('../helpers/factories');
const { src } = require('../helpers/server');

const Notification = src('models/Notification');
const NotificationPreference = src('models/NotificationPreference');
const PushSubscription = src('models/PushSubscription');
const User = src('models/User');

let http;
let w;
let peerUserA;
let studentB1;

describe('Module 25 Sprint 09 — Notification Security & Multi-Tenant Edge Matrix', () => {
  before(async () => {
    await db.connect();
    await db.syncIndexes(Notification, NotificationPreference, PushSubscription, User);
    http = await api.start();
  });

  after(async () => {
    await http.stop();
    await db.disconnect();
  });

  beforeEach(async () => {
    await db.clear();
    w = await build({ subscriptions: true });

    // Create a peer student in Institute A
    peerUserA = await f.createUser(w.A._id, 'student');
    await f.createMembership(peerUserA._id, w.A._id, 'STUDENT', [w.a1._id]);

    // Create a student in Institute B
    studentB1 = await f.createUser(w.B._id, 'student');
    await f.createMembership(studentB1._id, w.B._id, 'STUDENT', [w.b1._id]);
  });

  it('enforces strict cross-tenant isolation on notification access, unread counters, and mutations', async () => {
    // 1. Staff A sends notification to studentA1 in Institute A
    const sendResA = await http.post('/api/notifications/send', {
      as: w.tutorA1,
      body: {
        recipientUserIds: [String(w.studentA1._id)],
        title: 'Institute A Physics Alert',
        message: 'Lab scheduled for Friday.',
        category: 'study_material',
      },
    });
    assert.equal(sendResA.status, 201);

    const listResA = await http.get('/api/notifications', { as: w.studentA1 });
    assert.equal(listResA.status, 200);
    assert.equal(listResA.body.data.length, 1);
    const notifA = listResA.body.data[0];

    // 2. Student in Institute B cannot view notifications of Institute A
    const listResB = await http.get('/api/notifications', { as: studentB1 });
    assert.equal(listResB.status, 200);
    assert.equal(listResB.body.data.length, 0);

    const unreadCountB = await http.get('/api/notifications/unread-count', { as: studentB1 });
    assert.equal(unreadCountB.status, 200);
    assert.equal(unreadCountB.body.data.unreadCount, 0);

    // 3. Student in Institute B cannot mark as read, archive, or delete Institute A's notification
    const readCrossTenant = await http.patch(`/api/notifications/${notifA._id}/read`, { as: studentB1 });
    assert.equal(readCrossTenant.status, 404);

    const archiveCrossTenant = await http.patch(`/api/notifications/${notifA._id}/archive`, { as: studentB1 });
    assert.equal(archiveCrossTenant.status, 404);

    const deleteCrossTenant = await http.delete(`/api/notifications/${notifA._id}`, { as: studentB1 });
    assert.equal(deleteCrossTenant.status, 404);

    // 4. Verify Institute A notification was unchanged
    const verifyA = await Notification.findById(notifA._id).byTenant(w.A._id);
    assert.equal(verifyA.read, false);
    assert.equal(verifyA.archived, false);
  });

  it('enforces strict peer isolation within the same institute', async () => {
    // Tutor A sends notification to peerUserA
    const sendPeerRes = await http.post('/api/notifications/send', {
      as: w.tutorA1,
      body: {
        recipientUserIds: [String(peerUserA._id)],
        title: 'Confidential Peer Warning',
        message: 'Attendance shortage notice.',
        priority: 'urgent',
      },
    });
    assert.equal(sendPeerRes.status, 201);

    const peerList = await http.get('/api/notifications', { as: peerUserA });
    assert.equal(peerList.status, 200);
    assert.equal(peerList.body.data.length, 1);
    const peerNotifId = peerList.body.data[0]._id;

    // studentA1 cannot list peer's notification
    const stuList = await http.get('/api/notifications', { as: w.studentA1 });
    assert.equal(stuList.body.data.length, 0);

    // studentA1 cannot mark peer's notification as read
    const peerReadAttempt = await http.patch(`/api/notifications/${peerNotifId}/read`, { as: w.studentA1 });
    assert.equal(peerReadAttempt.status, 404);

    // studentA1 cannot archive peer's notification
    const peerArchiveAttempt = await http.patch(`/api/notifications/${peerNotifId}/archive`, { as: w.studentA1 });
    assert.equal(peerArchiveAttempt.status, 404);

    // studentA1 cannot delete peer's notification
    const peerDeleteAttempt = await http.delete(`/api/notifications/${peerNotifId}`, { as: w.studentA1 });
    assert.equal(peerDeleteAttempt.status, 404);

    // studentA1 mark-all-read does not affect peer's notification
    await http.post('/api/notifications/mark-all-read', { as: w.studentA1 });
    const verifyPeer = await Notification.findById(peerNotifId).byTenant(w.A._id);
    assert.equal(verifyPeer.read, false);
  });

  it('enforces role authorization matrix on broadcast notifications', async () => {
    const payload = {
      recipientUserIds: [String(w.studentA1._id)],
      title: 'Broadcast Matrix Test',
      message: 'Checking sender role permissions.',
    };

    // 1. Student cannot broadcast
    const stuSend = await http.post('/api/notifications/send', { as: w.studentA1, body: payload });
    assert.equal(stuSend.status, 403);

    // 2. Parent cannot broadcast
    const parentSend = await http.post('/api/notifications/send', { as: w.parentA1, body: payload });
    assert.equal(parentSend.status, 403);

    // 3. Tutor can broadcast
    const tutorSend = await http.post('/api/notifications/send', { as: w.tutorA1, body: payload });
    assert.equal(tutorSend.status, 201);

    // 4. Admin can broadcast
    const adminSend = await http.post('/api/notifications/send', { as: w.adminA1, body: payload });
    assert.equal(adminSend.status, 201);

    // 5. Owner can broadcast
    const ownerSend = await http.post('/api/notifications/send', { as: w.ownerA, body: payload });
    assert.equal(ownerSend.status, 201);
  });

  it('enforces quiet hours suppression for non-urgent notifications and allows urgent bypass', async () => {
    // Enable quiet hours 00:00 to 23:59 (covering all 24 hours of the day)
    await http.put('/api/notifications/preferences', {
      as: w.studentA1,
      body: {
        quietHours: {
          enabled: true,
          start: '00:00',
          end: '23:59',
          timezone: 'Asia/Kolkata',
        },
      },
    });

    // 1. Non-urgent notification with push and email requested
    const normalSend = await http.post('/api/notifications/send', {
      as: w.tutorA1,
      body: {
        recipientUserIds: [String(w.studentA1._id)],
        title: 'Routine Homework Notice',
        message: 'Review chapter 4 exercises.',
        priority: 'normal',
        channels: ['in_app', 'push', 'email'],
      },
    });
    assert.equal(normalSend.status, 201);

    const normalDoc = await Notification.findOne({
      recipientUserId: w.studentA1._id,
      title: 'Routine Homework Notice',
    }).byTenant(w.A._id);
    assert.ok(normalDoc);
    // Push and email were suppressed during quiet hours; in_app was preserved
    assert.deepEqual(normalDoc.channels, ['in_app']);

    // 2. Urgent notification sent during quiet hours bypasses suppression
    const urgentSend = await http.post('/api/notifications/send', {
      as: w.tutorA1,
      body: {
        recipientUserIds: [String(w.studentA1._id)],
        title: 'Emergency Institute Evacuation',
        message: 'Campus closed immediately due to severe weather.',
        priority: 'urgent',
        channels: ['in_app', 'push', 'email'],
      },
    });
    assert.equal(urgentSend.status, 201);

    const urgentDoc = await Notification.findOne({
      recipientUserId: w.studentA1._id,
      title: 'Emergency Institute Evacuation',
    }).byTenant(w.A._id);
    assert.ok(urgentDoc);
    // Urgent priority bypasses quiet hours; all channels retained
    assert.ok(urgentDoc.channels.includes('in_app'));
    assert.ok(urgentDoc.channels.includes('push'));
    assert.ok(urgentDoc.channels.includes('email'));
  });

  it('provides idempotency protection when clientRequestId is supplied', async () => {
    const idempotentPayload = {
      recipientUserIds: [String(w.studentA1._id)],
      title: 'Assignment Deadline Notice',
      message: 'Submission closes at 5 PM sharp.',
      clientRequestId: 'sec-idempotency-test-unique-key-42',
    };

    // First broadcast
    const res1 = await http.post('/api/notifications/send', {
      as: w.tutorA1,
      body: idempotentPayload,
    });
    assert.equal(res1.status, 201);
    assert.equal(res1.body.data.sentCount, 1);

    // Second broadcast with identical clientRequestId
    const res2 = await http.post('/api/notifications/send', {
      as: w.tutorA1,
      body: idempotentPayload,
    });
    assert.equal(res2.status, 201);

    // Must be exactly 1 record in database with that clientRequestId
    const docs = await Notification.find({
      recipientUserId: w.studentA1._id,
      clientRequestId: 'sec-idempotency-test-unique-key-42',
    }).byTenant(w.A._id);

    assert.equal(docs.length, 1);
  });
});
