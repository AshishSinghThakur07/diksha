// tests/api/notification.crud.test.js
// Module 25 Sprint 03 — Notification CRUD, Unread Counters, Preferences, Push & Staff Broadcast Tests.

const { describe, it, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const db = require('../helpers/db');
const api = require('../helpers/api');
const { build } = require('../helpers/world');
const { src } = require('../helpers/server');

const Notification = src('models/Notification');
const NotificationPreference = src('models/NotificationPreference');
const PushSubscription = src('models/PushSubscription');
const User = src('models/User');

let http;
let w;

describe('Module 25 Sprint 03 — Notification CRUD & Preferences APIs', () => {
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
  });

  it('supports staff broadcast, listing, unread counting, mark as read, mark all read, archiving, preferences, and push registration', async () => {
    // 1. Initial unread count should be 0
    const countRes0 = await http.get('/api/notifications/unread-count', { as: w.studentA1 });
    assert.equal(countRes0.status, 200);
    assert.equal(countRes0.body.data.unreadCount, 0);

    // 2. Student cannot send broadcast notifications (403 Forbidden)
    const unauthorizedSend = await http.post('/api/notifications/send', {
      as: w.studentA1,
      body: {
        recipientUserIds: [String(w.studentA1._id)],
        title: 'Spam from student',
        message: 'Should be denied',
      },
    });
    assert.equal(unauthorizedSend.status, 403);

    // 3. Staff (Tutor) sends broadcast notification to student
    const sendRes = await http.post('/api/notifications/send', {
      as: w.tutorA1,
      body: {
        recipientUserIds: [String(w.studentA1._id)],
        category: 'assignment',
        title: 'Calculus Quiz Announced',
        message: 'Prepare integration formulas for Monday test.',
        priority: 'urgent',
        link: '/dashboard/assignments',
        channels: ['in_app'],
        clientRequestId: 'send-test-01',
      },
    });
    assert.equal(sendRes.status, 201);
    assert.equal(sendRes.body.data.sentCount, 1);

    // 4. Student checks unread count -> 1
    const countRes1 = await http.get('/api/notifications/unread-count', { as: w.studentA1 });
    assert.equal(countRes1.status, 200);
    assert.equal(countRes1.body.data.unreadCount, 1);

    // 5. Student lists notifications
    const listRes1 = await http.get('/api/notifications?unreadOnly=true', { as: w.studentA1 });
    assert.equal(listRes1.status, 200);
    assert.equal(listRes1.body.data.length, 1);
    const notif1 = listRes1.body.data[0];
    assert.equal(notif1.title, 'Calculus Quiz Announced');
    assert.equal(notif1.read, false);
    assert.equal(notif1.priority, 'urgent');

    // 6. Student marks notification as read
    const readRes = await http.patch(`/api/notifications/${notif1._id}/read`, { as: w.studentA1 });
    assert.equal(readRes.status, 200);
    assert.equal(readRes.body.data.read, true);

    const countRes2 = await http.get('/api/notifications/unread-count', { as: w.studentA1 });
    assert.equal(countRes2.body.data.unreadCount, 0);

    // 7. Tutor sends 2 more notifications
    await http.post('/api/notifications/send', {
      as: w.tutorA1,
      body: {
        recipientUserIds: [String(w.studentA1._id)],
        category: 'announcement',
        title: 'Holiday on Friday',
        message: 'Institute closed for festival.',
      },
    });
    await http.post('/api/notifications/send', {
      as: w.tutorA1,
      body: {
        recipientUserIds: [String(w.studentA1._id)],
        category: 'study_material',
        title: 'New Physics Notes Available',
        message: 'Kinematics formula sheet uploaded.',
      },
    });

    const countRes3 = await http.get('/api/notifications/unread-count', { as: w.studentA1 });
    assert.equal(countRes3.body.data.unreadCount, 2);

    // 8. Student marks all as read
    const markAllRes = await http.post('/api/notifications/mark-all-read', { as: w.studentA1 });
    assert.equal(markAllRes.status, 200);
    assert.equal(markAllRes.body.data.modifiedCount, 2);

    const countRes4 = await http.get('/api/notifications/unread-count', { as: w.studentA1 });
    assert.equal(countRes4.body.data.unreadCount, 0);

    // 9. Student archives first notification
    const archiveRes = await http.patch(`/api/notifications/${notif1._id}/archive`, { as: w.studentA1 });
    assert.equal(archiveRes.status, 200);
    assert.equal(archiveRes.body.data.archived, true);

    // 10. Student deletes first notification
    const delRes = await http.delete(`/api/notifications/${notif1._id}`, { as: w.studentA1 });
    assert.equal(delRes.status, 200);
    assert.equal(delRes.body.data.success, true);

    // 11. Student reads preferences
    const prefRes1 = await http.get('/api/notifications/preferences', { as: w.studentA1 });
    assert.equal(prefRes1.status, 200);
    assert.equal(prefRes1.body.data.channels.inApp, true);
    assert.equal(prefRes1.body.data.quietHours.enabled, false);

    // 12. Student updates preferences
    const prefUpdateRes = await http.put('/api/notifications/preferences', {
      as: w.studentA1,
      body: {
        channels: { email: false },
        quietHours: {
          enabled: true,
          start: '23:00',
          end: '06:00',
          timezone: 'Asia/Kolkata',
        },
      },
    });
    assert.equal(prefUpdateRes.status, 200);
    assert.equal(prefUpdateRes.body.data.channels.email, false);
    assert.equal(prefUpdateRes.body.data.quietHours.enabled, true);

    // 13. Student registers push subscription
    const pushSubRes = await http.post('/api/notifications/push/subscribe', {
      as: w.studentA1,
      body: {
        endpoint: 'https://fcm.googleapis.com/fcm/send/test-sub-12345',
        keys: {
          p256dh: 'BNcRdreALRF8JxDe5SlZf_pmSmlBgvdElvdv6qhDb24V3b85uP35i',
          auth: 'tBHItJI5svbpez7KI4CCXg',
        },
        userAgent: 'Chrome 120 on Windows',
      },
    });
    assert.equal(pushSubRes.status, 200);
    assert.equal(pushSubRes.body.data.endpoint, 'https://fcm.googleapis.com/fcm/send/test-sub-12345');

    // 14. Student unsubscribes push
    const unsubRes = await http.post('/api/notifications/push/unsubscribe', {
      as: w.studentA1,
      body: {
        endpoint: 'https://fcm.googleapis.com/fcm/send/test-sub-12345',
      },
    });
    assert.equal(unsubRes.status, 200);
    assert.equal(unsubRes.body.data.success, true);
  });
});
