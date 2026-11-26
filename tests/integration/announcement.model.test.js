// Module 19 / Integration Tests — Announcement, AnnouncementReceipt, AnnouncementEvent & AnnouncementAttachment schema integrity.

const { test, before, after, beforeEach, describe } = require('node:test');
const assert = require('node:assert/strict');
const db = require('../helpers/db');
const { build } = require('../helpers/world');
const { src } = require('../helpers/server');

const Announcement = src('models/Announcement');
const AnnouncementReceipt = src('models/AnnouncementReceipt');
const AnnouncementEvent = src('models/AnnouncementEvent');
const AnnouncementAttachment = src('models/AnnouncementAttachment');

let w;

before(async () => {
  await db.connect();
  await db.syncIndexes(Announcement, AnnouncementReceipt, AnnouncementEvent, AnnouncementAttachment);
});

after(async () => {
  await db.disconnect();
});

beforeEach(async () => {
  await db.clear();
  w = await build({ subscriptions: true });
});

describe('Module 19 — Announcement database integrity, indexes, tenantScope & appendOnly', () => {
  test('validates announcement status/date/audience invariants cleanly', async () => {
    // Scheduled without scheduledAt -> rejected
    await assert.rejects(() =>
      Announcement.create({
        instituteId: w.A._id,
        title: 'Missing schedule timestamp',
        content: 'Needs scheduledAt',
        status: 'scheduled',
        audienceType: 'institute',
        createdBy: w.ownerA._id,
      })
    );

    // expiresAt before scheduledAt -> rejected
    await assert.rejects(() =>
      Announcement.create({
        instituteId: w.A._id,
        title: 'Invalid expiry window',
        content: 'Expiry before schedule',
        status: 'scheduled',
        scheduledAt: new Date('2026-12-10T10:00:00.000Z'),
        expiresAt: new Date('2026-12-09T10:00:00.000Z'),
        audienceType: 'institute',
        createdBy: w.ownerA._id,
      })
    );

    // Batches audience without batch IDs -> rejected
    await assert.rejects(() =>
      Announcement.create({
        instituteId: w.A._id,
        title: 'Missing batch targets',
        content: 'Batch array empty',
        audienceType: 'batches',
        targetBatchIds: [],
        createdBy: w.ownerA._id,
      })
    );

    // Valid announcement creates cleanly and syncs compound indexes
    const doc = await Announcement.create({
      instituteId: w.A._id,
      title: 'Exam Schedule Out',
      description: 'Check revised dates',
      content: 'Mid-term exams begin next Monday.',
      category: 'Examination Notice',
      priority: 'high',
      audienceType: 'institute',
      status: 'published',
      publishedAt: new Date('2026-11-27T00:00:00.000Z'),
      requiresAcknowledgement: true,
      createdBy: w.ownerA._id,
    });
    assert.ok(doc._id);
    assert.equal(doc.requiresAcknowledgement, true);

    const indexes = await Announcement.collection.indexes();
    const names = indexes.map((i) => i.name);
    for (const n of ['idx_ann_institute_feed', 'idx_ann_scheduled_due', 'idx_ann_expires_due', 'idx_ann_target_batches']) {
      assert.ok(names.includes(n), `Missing index ${n}`);
    }
  });

  test('enforces AnnouncementReceipt uniqueness, AnnouncementEvent appendOnly immutability, and tenantScope across models', async () => {
    const ann = await Announcement.create({
      instituteId: w.A._id,
      title: 'Holiday Notice',
      content: 'Institute closed tomorrow.',
      audienceType: 'institute',
      status: 'published',
      publishedAt: new Date(),
      createdBy: w.ownerA._id,
    });

    await AnnouncementReceipt.create({
      instituteId: w.A._id,
      announcementId: ann._id,
      userId: w.studentA1._id,
      status: 'viewed',
    });

    // Duplicate (instituteId, announcementId, userId) receipt rejected by idx_ann_receipt_unique
    await assert.rejects(
      () =>
        AnnouncementReceipt.create({
          instituteId: w.A._id,
          announcementId: ann._id,
          userId: w.studentA1._id,
          status: 'acknowledged',
        }),
      (err) => err && err.code === 11000
    );

    const ev = await AnnouncementEvent.create({
      instituteId: w.A._id,
      announcementId: ann._id,
      type: 'CREATED',
      actorId: w.ownerA._id,
      actorRole: 'INSTITUTE_ADMIN',
      nextStatus: 'published',
    });

    await assert.rejects(() =>
      AnnouncementEvent.updateOne({ _id: ev._id }, { $set: { note: 'Tampered' } }).byTenant(w.A._id)
    );
    await assert.rejects(() => AnnouncementEvent.deleteOne({ _id: ev._id }).byTenant(w.A._id));

    // Unscoped tenant queries reject immediately on all 4 models
    for (const Model of [Announcement, AnnouncementReceipt, AnnouncementEvent, AnnouncementAttachment]) {
      await assert.rejects(() => Model.find({}));
    }
  });
});
