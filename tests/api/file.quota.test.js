/* global FormData, Blob */
// tests/api/file.quota.test.js
// Sprint 08 — Institute Storage Quota Usage Analytics, Platform Quota Guard, Concurrent Race Protection & Reconciliation.

const { describe, it, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { PassThrough } = require('node:stream');
const db = require('../helpers/db');
const api = require('../helpers/api');
const { build } = require('../helpers/world');
const { src } = require('../helpers/server');

const File = src('models/File');
const Institute = src('models/Institute');
const StorageQuota = src('models/StorageQuota');
const { generateToken } = src('utils/jwt');
const cloudService = src('services/cloudinaryStorage.service');

const makePdfOfSize = (totalBytes, marker = 'A') => {
  const header = Buffer.from(`%PDF-1.4\n%${marker}\n`);
  const padLen = Math.max(0, totalBytes - header.length);
  return Buffer.concat([header, Buffer.alloc(padLen, 0x20)]);
};

const uploadAs = async (baseUrl, user, { buffer, filename = 'doc.pdf', fields = {} }) => {
  const form = new FormData();
  form.append('file', new Blob([buffer], { type: 'application/pdf' }), filename);
  for (const [k, v] of Object.entries(fields)) {
    if (v !== undefined && v !== null) form.append(k, String(v));
  }
  const res = await fetch(`${baseUrl}/api/files/upload`, {
    method: 'POST',
    headers: { Cookie: `token=${generateToken(String(user._id))}` },
    body: form,
  });
  return { status: res.status, body: await res.json().catch(() => null) };
};

let http;
let w;

describe('Module 21 Sprint 08 — Institute Storage Quotas & Concurrent Tracking', () => {
  before(async () => {
    await db.connect();
    await db.syncIndexes(File, StorageQuota, Institute);
    http = await api.start();
  });

  after(async () => {
    cloudService.setCloudinaryClientForTest(null);
    await http.stop();
    await db.disconnect();
  });

  beforeEach(async () => {
    cloudService.setCloudinaryClientForTest(null);
    await db.clear();
    w = await build({ subscriptions: true });
  });

  it('enforces role visibility on /api/files/usage and protects settings.storageQuotaBytes as platform-only', async () => {
    const pdf = makePdfOfSize(128, '1');
    await uploadAs(http.baseUrl, w.ownerA, {
      buffer: pdf,
      filename: 'guide.pdf',
      fields: { category: 'study_material', branchId: String(w.a1._id) },
    });

    // Allowed: Institute Admin, Branch Admin, Super Admin (targeting institute via header)
    const ownerUsage = await http.get('/api/files/usage', { as: w.ownerA });
    assert.equal(ownerUsage.status, 200);
    assert.equal(ownerUsage.body.data.usage.usedBytes, 128);
    assert.equal(ownerUsage.body.data.usage.activeFileCount, 1);
    assert.equal(ownerUsage.body.data.usage.categoryBytes.study_material, 128);

    const branchUsage = await http.get('/api/files/usage', { as: w.adminA1 });
    assert.equal(branchUsage.status, 200);
    assert.equal(branchUsage.body.data.usage.branchBreakdown.length, 1);

    const superUsage = await http.get('/api/files/usage', {
      as: w.superAdmin,
      headers: { 'X-Institute-Id': String(w.A._id) },
    });
    assert.equal(superUsage.status, 200);
    assert.equal(superUsage.body.data.usage.usedBytes, 128);

    // Denied for Student, Tutor, Parent
    assert.equal((await http.get('/api/files/usage', { as: w.studentA1 })).status, 403);
    assert.equal((await http.get('/api/files/usage', { as: w.tutorA1 })).status, 403);
    assert.equal((await http.get('/api/files/usage', { as: w.parentA1 })).status, 403);

    // Non-platform owner cannot self-upgrade settings.storageQuotaBytes
    const tamper = await http.put(`/api/institutes/${w.A._id}`, {
      as: w.ownerA,
      body: { settings: { storageQuotaBytes: 9999999999 } },
    });
    assert.equal(tamper.status, 400);

    // Super Admin can raise institute quota cleanly
    const superSet = await http.put(`/api/institutes/${w.A._id}`, {
      as: w.superAdmin,
      headers: { 'X-Institute-Id': String(w.A._id) },
      body: { settings: { storageQuotaBytes: 500 * 1024 } },
    });
    assert.equal(superSet.status, 200);
    assert.equal(superSet.body.data.institute.settings.storageQuotaBytes, 500 * 1024);
  });

  it('prevents quota overrun under 10 simultaneous uploads via atomic conditional reservation', async () => {
    const fileSize = 120;
    const quotaLimit = 300; // Fits at most 2 * 120 = 240 bytes; 3rd (360) MUST fail!
    await Institute.updateOne({ _id: w.A._id }, { $set: { 'settings.storageQuotaBytes': quotaLimit } });

    const burst = Array.from({ length: 10 }, (_, idx) =>
      uploadAs(http.baseUrl, w.ownerA, {
        buffer: makePdfOfSize(fileSize, String(idx)),
        filename: `burst-${idx}.pdf`,
        fields: { category: 'general_document' },
      })
    );

    const results = await Promise.all(burst);
    const successes = results.filter((r) => r.status === 201);
    const failures = results.filter((r) => r.status === 403 && r.body?.code === 'STORAGE_QUOTA_EXCEEDED');

    assert.equal(successes.length, 2, `Expected 2 successes under 300-byte quota, got ${successes.length}`);
    assert.equal(failures.length, 8);

    const quota = await StorageQuota.findOne({}).byTenant(w.A._id).lean();
    assert.equal(quota.usedBytes, 240);
    assert.equal(quota.activeFileCount, 2);
    assert.ok(quota.usedBytes <= quotaLimit);
  });

  it('rolls back reserved quota when Cloudinary upload fails mid-burst and reconciles usage drift accurately', async () => {
    cloudService.setCloudinaryClientForTest({
      __creds: { cloudName: 'diksha-cloud', apiKey: 'k', apiSecret: 's' },
      uploader: {
        upload_stream: (_opts, cb) => {
          const s = new PassThrough();
          s.on('finish', () => cb({ http_code: 502, message: 'Cloudinary transient upstream fault' }));
          return s;
        },
      },
    });

    const failedBurst = await Promise.all([
      uploadAs(http.baseUrl, w.ownerA, { buffer: makePdfOfSize(150, 'x'), filename: 'fail1.pdf', fields: { category: 'general_document' } }),
      uploadAs(http.baseUrl, w.ownerA, { buffer: makePdfOfSize(150, 'y'), filename: 'fail2.pdf', fields: { category: 'general_document' } }),
    ]);

    assert.ok(failedBurst.every((r) => r.status === 502 && r.body.code === 'STORAGE_PROVIDER_ERROR'));
    const qAfterFail = await StorageQuota.findOne({}).byTenant(w.A._id).lean();
    assert.equal(qAfterFail.usedBytes, 0);
    assert.equal(qAfterFail.activeFileCount, 0);

    // Switch back to healthy local fallback, upload 1 file, simulate drift, and run reconcile
    cloudService.setCloudinaryClientForTest(null);
    const ok = await uploadAs(http.baseUrl, w.ownerA, {
      buffer: makePdfOfSize(200, 'ok'),
      filename: 'ok.pdf',
      fields: { category: 'announcement' },
    });
    assert.equal(ok.status, 201);

    await StorageQuota.updateOne({}, { $set: { usedBytes: 99999, activeFileCount: 42 } }).byTenant(w.A._id);
    const rec = await http.post('/api/files/usage/reconcile', { as: w.ownerA, body: {} });
    assert.equal(rec.status, 200);
    assert.equal(rec.body.data.usage.usedBytes, 200);
    assert.equal(rec.body.data.usage.activeFileCount, 1);
    assert.equal(rec.body.data.usage.categoryBytes.announcement, 200);
    assert.ok(rec.body.data.usage.lastReconciledAt);
  });
});
