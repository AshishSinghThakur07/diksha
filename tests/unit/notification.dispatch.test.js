// tests/unit/notification.dispatch.test.js
// Module 25 Sprint 05 — Web Push & Email Multi-Channel Dispatch Unit Tests.

const { describe, it, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const db = require('../helpers/db');
const { build } = require('../helpers/world');
const { src } = require('../helpers/server');

const PushSubscription = src('models/PushSubscription');
const NotificationPreference = src('models/NotificationPreference');
const Notification = src('models/Notification');
const User = src('models/User');

const { dispatchPushNotification, setPushTransport } = src('services/pushNotification.service');
const { dispatchEmailNotification, setEmailTransport } = src('services/emailNotification.service');
const { createNotification } = src('services/notification.service');

let w;

describe('Module 25 Sprint 05 — Multi-Channel Push & Email Dispatchers', () => {
  before(async () => {
    await db.connect();
    await db.syncIndexes(PushSubscription, NotificationPreference, Notification, User);
  });

  after(async () => {
    await db.disconnect();
  });

  beforeEach(async () => {
    await db.clear();
    w = await build({ subscriptions: true });
  });

  it('dispatches Web Push payload and automatically purges expired 410 subscriptions', async () => {
    // Register 2 push subscriptions for student: one active, one expired
    await PushSubscription.create({
      instituteId: w.A._id,
      userId: w.studentA1._id,
      endpoint: 'https://push.example.com/active-device',
      keys: { p256dh: 'active-key', auth: 'active-auth' },
    });

    await PushSubscription.create({
      instituteId: w.A._id,
      userId: w.studentA1._id,
      endpoint: 'https://push.example.com/expired-device',
      keys: { p256dh: 'expired-key', auth: 'expired-auth' },
    });

    const pushed = [];
    const restorePush = setPushTransport(async (sub, payload) => {
      if (sub.endpoint.includes('expired')) {
        const err = new Error('Subscription expired');
        err.statusCode = 410;
        throw err;
      }
      pushed.push({ endpoint: sub.endpoint, payload });
    });

    try {
      const result = await dispatchPushNotification(w.A._id, w.studentA1._id, {
        title: 'New Class Added',
        message: 'Mathematics class scheduled at 4 PM.',
        link: '/dashboard/timetables',
        priority: 'normal',
      });

      assert.equal(result.deliveredCount, 1);
      assert.equal(pushed.length, 1);
      assert.equal(pushed[0].payload.title, 'New Class Added');
      assert.equal(pushed[0].payload.actionUrl, '/dashboard/timetables');

      // Expired subscription should have been automatically pruned
      const remaining = await PushSubscription.find({ userId: w.studentA1._id }).byTenant(w.A._id);
      assert.equal(remaining.length, 1);
      assert.equal(remaining[0].endpoint, 'https://push.example.com/active-device');
    } finally {
      restorePush();
    }
  });

  it('dispatches email notifications and honors preference channel toggles', async () => {
    const emails = [];
    const restoreEmail = setEmailTransport(async (payload) => {
      emails.push(payload);
    });

    try {
      // 1. Direct email dispatch
      const res1 = await dispatchEmailNotification(w.A._id, w.studentA1._id, {
        title: 'Fee Receipt Generated',
        message: 'Invoice #1002 has been cleared.',
        category: 'system',
        priority: 'normal',
        link: '/dashboard/fees',
      });

      assert.equal(res1.success, true);
      assert.equal(emails.length, 1);
      assert.match(emails[0].subject, /Fee Receipt Generated/);
      assert.equal(emails[0].to, w.studentA1.email);

      // 2. Integration via createNotification with preference disabling email
      await NotificationPreference.create({
        instituteId: w.A._id,
        userId: w.studentA1._id,
        channels: { inApp: true, push: false, email: false },
      });

      emails.length = 0;
      await createNotification(w.A._id, {
        recipientUserId: w.studentA1._id,
        title: 'Daily Attendance Report',
        message: 'Student marked present.',
        channels: ['in_app', 'email'],
      });

      // Email should be suppressed because preference email is false
      assert.equal(emails.length, 0);
    } finally {
      restoreEmail();
    }
  });
});
