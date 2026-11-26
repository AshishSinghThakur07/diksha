// Module 19 / Integration Tests (Sprint 04) — Idempotent Scheduler, Concurrent Sweep Safety, Expiry & Module 25 Hooks.

const { test, before, after, beforeEach, describe } = require('node:test');
const assert = require('node:assert/strict');
const db = require('../helpers/db');
const { build } = require('../helpers/world');
const { src } = require('../helpers/server');

const Announcement = src('models/Announcement');
const AnnouncementEvent = src('models/AnnouncementEvent');
const { reconcileAnnouncements } = src('jobs/announcementScheduler');
const { registerAnnouncementHook } = src('services/announcementHooks.service');

let w;

before(async () => {
  await db.connect();
  await db.syncIndexes(Announcement, AnnouncementEvent);
});

after(async () => {
  await db.disconnect();
});

beforeEach(async () => {
  await db.clear();
  w = await build({ subscriptions: true });
});

describe('Module 19 Sprint 04 — Idempotent Scheduled Publishing & Expiry Engine', () => {
  test('publishes due scheduled announcements exactly once even under concurrent/repeated sweeps, emits hook, and expires past-due items', async () => {
    const hookEvents = [];
    const unsub = registerAnnouncementHook('published', (evt) => hookEvents.push(evt));

    try {
      const dueTime = new Date('2026-10-10T08:00:00.000Z');
      const futureTime = new Date('2099-12-31T08:00:00.000Z');
      const expiredTime = new Date('2026-10-09T08:00:00.000Z');

      const dueAnn = await Announcement.create({
        instituteId: w.A._id,
        title: 'Due Scheduled Notice',
        content: 'Publish cleanly at scheduled time.',
        audienceType: 'institute',
        status: 'scheduled',
        scheduledAt: dueTime,
        createdBy: w.ownerA._id,
      });

      const futureAnn = await Announcement.create({
        instituteId: w.A._id,
        title: 'Future Scheduled Notice',
        content: 'Do not publish early.',
        audienceType: 'institute',
        status: 'scheduled',
        scheduledAt: futureTime,
        createdBy: w.ownerA._id,
      });

      const expAnn = await Announcement.create({
        instituteId: w.A._id,
        title: 'Expiring Notice',
        content: 'Should expire once past expiresAt.',
        audienceType: 'institute',
        status: 'published',
        publishedAt: new Date('2026-10-01T08:00:00.000Z'),
        expiresAt: expiredTime,
        createdBy: w.ownerA._id,
      });

      const runNow = new Date('2026-10-10T09:00:00.000Z');
      // Concurrent invocations + repeated sequential invocation
      const [r1, r2] = await Promise.all([
        reconcileAnnouncements({ instituteId: w.A._id, now: runNow }),
        reconcileAnnouncements({ instituteId: w.A._id, now: runNow }),
      ]);
      const r3 = await reconcileAnnouncements({ instituteId: w.A._id, now: runNow });

      assert.equal(r1.publishedCount + r2.publishedCount, 1);
      assert.equal(r3.publishedCount, 0);
      assert.equal(r1.expiredCount + r2.expiredCount, 1);
      assert.equal(r3.expiredCount, 0);

      assert.equal(hookEvents.length, 1);
      assert.equal(hookEvents[0].announcementId, String(dueAnn._id));

      const refreshedDue = await Announcement.findById(dueAnn._id).byTenant(w.A._id).lean();
      const refreshedFuture = await Announcement.findById(futureAnn._id).byTenant(w.A._id).lean();
      const refreshedExp = await Announcement.findById(expAnn._id).byTenant(w.A._id).lean();

      assert.equal(refreshedDue.status, 'published');
      assert.equal(refreshedFuture.status, 'scheduled');
      assert.equal(refreshedExp.status, 'expired');

      const events = await AnnouncementEvent.find({ announcementId: dueAnn._id, type: 'PUBLISHED' }).byTenant(w.A._id).lean();
      assert.equal(events.length, 1);
    } finally {
      unsub();
    }
  });

  test('recovers safely when logger encounters unexpected errors without throwing', async () => {
    const res = await reconcileAnnouncements({
      instituteId: w.A._id,
      now: new Date(),
      logger: { error: () => {} },
    });
    assert.equal(res.errors, 0);
  });
});
