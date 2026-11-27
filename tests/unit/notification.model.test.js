// tests/unit/notification.model.test.js
// Module 25 Sprint 02 — Notification, Preference & PushSubscription Models & RBAC.

const { describe, it, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const db = require('../helpers/db');
const { src, serverRequire } = require('../helpers/server');
const mongoose = serverRequire('mongoose');

const Notification = src('models/Notification');
const NotificationPreference = src('models/NotificationPreference');
const PushSubscription = src('models/PushSubscription');
const { NOTIFICATION, roleHasPermission } = src('authorization/permissions');
const { ROLES } = src('authorization/roles');

describe('Module 25 Sprint 02 — Notification Models & RBAC', () => {
  before(async () => {
    await db.connect();
    await db.syncIndexes(Notification, NotificationPreference, PushSubscription);
  });

  after(async () => {
    await db.disconnect();
  });

  beforeEach(async () => {
    await db.clear();
  });

  it('enforces tenantScope, unique preference/push indexes, idempotency, and role permissions', async () => {
    // 1. tenantScope enforcement
    await assert.rejects(() => Notification.find({}), /TenantScopeError|without a valid tenant/i);
    await assert.rejects(() => NotificationPreference.find({}), /TenantScopeError|without a valid tenant/i);
    await assert.rejects(() => PushSubscription.find({}), /TenantScopeError|without a valid tenant/i);

    const instId = new mongoose.Types.ObjectId();
    const userId = new mongoose.Types.ObjectId();

    // 2. Notification creation & defaults
    const notif = await Notification.create({
      instituteId: instId,
      recipientUserId: userId,
      category: Notification.NOTIFICATION_CATEGORY.ASSIGNMENT,
      title: 'Physics Homework Due Soon',
      message: 'Assignment chapter 4 due tomorrow.',
      priority: Notification.NOTIFICATION_PRIORITY.URGENT,
      clientRequestId: 'req-unique-123',
    });

    assert.equal(notif.read, false);
    assert.equal(notif.archived, false);
    assert.deepEqual(notif.channels, ['in_app']);
    assert.equal(notif.priority, 'urgent');

    // Idempotency: duplicate clientRequestId for same user rejected
    await assert.rejects(
      () =>
        Notification.create({
          instituteId: instId,
          recipientUserId: userId,
          category: Notification.NOTIFICATION_CATEGORY.ASSIGNMENT,
          title: 'Duplicate Notice',
          message: 'Should be rejected',
          clientRequestId: 'req-unique-123',
        }),
      (err) => err && err.code === 11000
    );

    // 3. NotificationPreference defaults & compound unique
    const pref = await NotificationPreference.create({
      instituteId: instId,
      userId,
    });

    assert.equal(pref.channels.inApp, true);
    assert.equal(pref.channels.push, true);
    assert.equal(pref.channels.email, true);
    assert.equal(pref.categories.assignment, true);
    assert.equal(pref.quietHours.enabled, false);

    // Duplicate preference for same (instituteId, userId) rejected
    await assert.rejects(
      () =>
        NotificationPreference.create({
          instituteId: instId,
          userId,
        }),
      (err) => err && err.code === 11000
    );

    // 4. PushSubscription creation & compound unique
    const pushSub = await PushSubscription.create({
      instituteId: instId,
      userId,
      endpoint: 'https://push.example.com/sub/12345',
      keys: {
        p256dh: 'sample-p256dh-key-base64',
        auth: 'sample-auth-key-base64',
      },
      userAgent: 'Mozilla/5.0 PWA',
    });

    assert.ok(pushSub._id);

    // Duplicate push subscription for same endpoint rejected
    await assert.rejects(
      () =>
        PushSubscription.create({
          instituteId: instId,
          userId,
          endpoint: 'https://push.example.com/sub/12345',
          keys: {
            p256dh: 'another-key',
            auth: 'another-auth',
          },
        }),
      (err) => err && err.code === 11000
    );

    // 5. RBAC matrix verification
    assert.equal(roleHasPermission(ROLES.SUPER_ADMIN, NOTIFICATION.NOTIFICATION_READ), true);
    assert.equal(roleHasPermission(ROLES.SUPER_ADMIN, NOTIFICATION.NOTIFICATION_SEND), true);
    assert.equal(roleHasPermission(ROLES.INSTITUTE_ADMIN, NOTIFICATION.NOTIFICATION_READ), true);
    assert.equal(roleHasPermission(ROLES.INSTITUTE_ADMIN, NOTIFICATION.NOTIFICATION_SEND), true);
    assert.equal(roleHasPermission(ROLES.TUTOR, NOTIFICATION.NOTIFICATION_READ), true);
    assert.equal(roleHasPermission(ROLES.TUTOR, NOTIFICATION.NOTIFICATION_SEND), true);
    assert.equal(roleHasPermission(ROLES.STUDENT, NOTIFICATION.NOTIFICATION_READ), true);
    assert.equal(roleHasPermission(ROLES.STUDENT, NOTIFICATION.NOTIFICATION_MANAGE), true);
    assert.equal(roleHasPermission(ROLES.STUDENT, NOTIFICATION.NOTIFICATION_SEND), false);
    assert.equal(roleHasPermission(ROLES.PARENT, NOTIFICATION.NOTIFICATION_READ), true);
    assert.equal(roleHasPermission(ROLES.PARENT, NOTIFICATION.NOTIFICATION_MANAGE), true);
    assert.equal(roleHasPermission(ROLES.PARENT, NOTIFICATION.NOTIFICATION_SEND), false);
  });
});
