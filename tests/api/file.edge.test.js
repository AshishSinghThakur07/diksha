/* global FormData, Blob */
// tests/api/file.edge.test.js
// Sprint 10 — Hardening Edge Case Tests for Module 21 File Management & Storage System.

const { describe, it, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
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

const makePdfOfSize = (totalBytes, marker = 'EDGE') => {
  const header = Buffer.from(`%PDF-1.4\n%${marker}\n`);
  if (totalBytes <= header.length) return header.subarray(0, totalBytes);
  return Buffer.concat([header, Buffer.alloc(totalBytes - header.length, 0x20)]);
};

const uploadMultipart = async (
  baseUrl,
  user,
  { path = '/api/files/upload', buffer, filename = 'edge.pdf', mimeType = 'application/pdf', fields = {} }
) => {
  const form = new FormData();
  form.append('file', new Blob([buffer], { type: mimeType }), filename);
  for (const [k, v] of Object.entries(fields)) {
    if (v !== undefined && v !== null) form.append(k, String(v));
  }
  const res = await fetch(`${baseUrl}${path}`, {
    method: 'POST',
    headers: { Cookie: `token=${generateToken(String(user._id))}` },
    body: form,
  });
  return { status: res.status, body: await res.json().catch(() => null) };
};

let http;
let w;

describe('Module 21 Sprint 10 — Edge Cases, Multer Boundary & Lifecycle Hardening', () => {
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

  it('enforces per-institute settings.fileMaxUploadBytes override cleanly', async () => {
    await Institute.updateOne(
      { _id: w.A._id },
      { $set: { 'settings.fileMaxUploadBytes': 1024 } }
    );

    // 2 KB PDF exceeds the 1 KB institute override even though general_document global cap is 10 MB
    const big = makePdfOfSize(2048, 'CAP');
    const res = await uploadMultipart(http.baseUrl, w.ownerA, {
      buffer: big,
      filename: 'too-big-for-inst.pdf',
      fields: { category: 'general_document' },
    });

    assert.equal(res.status, 413);
    assert.equal(res.body.code, 'FILE_TOO_LARGE');

    // Within 1 KB cap succeeds
    const small = makePdfOfSize(512, 'OK');
    const ok = await uploadMultipart(http.baseUrl, w.ownerA, {
      buffer: small,
      filename: 'within-cap.pdf',
      fields: { category: 'general_document' },
    });
    assert.equal(ok.status, 201);
  });

  it('allows SUPER_ADMIN cross-institute usage read via X-Institute-Id while blocking cross-tenant browsing', async () => {
    const sample = makePdfOfSize(256, 'SUPER');
    await uploadMultipart(http.baseUrl, w.ownerA, {
      buffer: sample,
      filename: 'notes.pdf',
      fields: { category: 'study_material', branchId: String(w.a1._id) },
    });

    const usageRes = await http.get('/api/files/usage', {
      as: w.superAdmin,
      headers: { 'X-Institute-Id': String(w.A._id) },
    });
    assert.equal(usageRes.status, 200);
    assert.equal(usageRes.body.data.usage.instituteId, String(w.A._id));
    assert.equal(usageRes.body.data.usage.usedBytes, 256);

    // SUPER_ADMIN is forbidden from browsing private institute file listings even with X-Institute-Id
    const listRes = await http.get('/api/files', {
      as: w.superAdmin,
      headers: { 'X-Institute-Id': String(w.A._id) },
    });
    assert.equal(listRes.status, 403);
  });

  it('replaces an active Cloudinary-backed file atomically and soft-retires the old version', async () => {
    const v1 = makePdfOfSize(180, 'V1');
    const v2 = makePdfOfSize(240, 'V2');

    cloudService.setCloudinaryClientForTest({
      uploader: {
        upload_stream: (opts, cb) => {
          const s = new PassThrough();
          const chunks = [];
          s.on('data', (c) => chunks.push(c));
          s.on('finish', () => {
            const total = Buffer.concat(chunks).length;
            cb(null, {
              public_id: `${opts.folder}/${opts.public_id}`,
              resource_type: opts.resource_type,
              format: 'pdf',
              version: total > 200 ? 2 : 1,
              secure_url: `https://res.cloudinary.com/diksha-cloud/raw/authenticated/v1/${opts.public_id}.pdf`,
              bytes: total,
              type: opts.type,
            });
          });
          return s;
        },
        destroy: async () => ({ result: 'ok' }),
      },
    });

    const first = await uploadMultipart(http.baseUrl, w.ownerA, {
      buffer: v1,
      filename: 'handbook-v1.pdf',
      fields: { category: 'study_material', branchId: String(w.a1._id) },
    });
    assert.equal(first.status, 201);
    const oldId = first.body.data.file._id;

    const replaced = await uploadMultipart(http.baseUrl, w.ownerA, {
      path: `/api/files/${oldId}/replace`,
      buffer: v2,
      filename: 'handbook-v2.pdf',
      fields: { description: 'Updated v2 handbook' },
    });
    assert.equal(replaced.status, 200);
    assert.equal(replaced.body.data.previousFileId, String(oldId));
    assert.equal(replaced.body.data.file.storageProvider, 'cloudinary');
    assert.equal(String(replaced.body.data.file.replacesFileId), String(oldId));
    assert.equal(replaced.body.data.file.sizeBytes, v2.length);

    const oldDoc = await File.findOne({ _id: oldId }).byTenant(w.A._id).lean();
    assert.equal(oldDoc.status, 'soft_deleted');
    assert.equal(String(oldDoc.replacedByFileId), String(replaced.body.data.file._id));

    const quota = await StorageQuota.findOne({}).byTenant(w.A._id).lean();
    assert.equal(quota.usedBytes, v2.length);
    assert.equal(quota.softDeletedBytes, v1.length);
  });

  it('detects and purges expired soft_deleted files (restoreExpiresAt < now) via orphan cleanup', async () => {
    const sample = makePdfOfSize(140, 'EXPIRE');
    const up = await uploadMultipart(http.baseUrl, w.ownerA, {
      buffer: sample,
      filename: 'temp.pdf',
      fields: { category: 'general_document' },
    });
    assert.equal(up.status, 201);
    const fileId = up.body.data.file._id;

    const del = await http.delete(`/api/files/${fileId}`, { as: w.ownerA });
    assert.equal(del.status, 200);

    // Backdate restoreExpiresAt past retention deadline
    await File.updateOne(
      { _id: fileId },
      { $set: { restoreExpiresAt: new Date(Date.now() - 86400_000) } }
    ).byTenant(w.A._id);

    const audit = await http.get('/api/files/orphans', { as: w.ownerA });
    assert.equal(audit.status, 200);
    assert.equal(audit.body.data.counts.expiredSoftDeletes, 1);
    assert.equal(audit.body.data.orphans[0].orphanReason, 'expired_soft_delete');

    const cleanup = await http.post('/api/files/orphans/cleanup', {
      as: w.ownerA,
      body: { dryRun: false, includeSoftDeletedExpired: true },
    });
    assert.equal(cleanup.status, 200);
    assert.equal(cleanup.body.data.cleaned, 1);

    const purged = await File.findOne({ _id: fileId }).byTenant(w.A._id).lean();
    assert.equal(purged.status, 'deleted');
    const q = await StorageQuota.findOne({}).byTenant(w.A._id).lean();
    assert.equal(q.softDeletedBytes, 0);
    assert.equal(q.softDeletedFileCount, 0);
  });

  it('tracks checksumSha256 accurately and permits identical-content uploads without duplicate blocking', async () => {
    const payload = makePdfOfSize(300, 'SHA256-TEST');
    const expectedHash = crypto.createHash('sha256').update(payload).digest('hex');

    const up1 = await uploadMultipart(http.baseUrl, w.ownerA, {
      buffer: payload,
      filename: 'copy1.pdf',
      fields: { category: 'study_material' },
    });
    const up2 = await uploadMultipart(http.baseUrl, w.ownerA, {
      buffer: payload,
      filename: 'copy2.pdf',
      fields: { category: 'study_material' },
    });

    assert.equal(up1.status, 201);
    assert.equal(up2.status, 201);
    assert.notEqual(up1.body.data.file._id, up2.body.data.file._id);
    assert.equal(up1.body.data.file.checksumSha256, expectedHash);
    assert.equal(up2.body.data.file.checksumSha256, expectedHash);
  });

  it('rejects uploads exceeding Multer 10 MB hard boundary with 413 FILE_TOO_LARGE before service layer', async () => {
    const over10Mb = makePdfOfSize(10 * 1024 * 1024 + 1024, 'HUGE');
    const res = await uploadMultipart(http.baseUrl, w.ownerA, {
      buffer: over10Mb,
      filename: 'over-limit.pdf',
      fields: { category: 'study_material' },
    });

    assert.equal(res.status, 413);
    assert.equal(res.body.code, 'FILE_TOO_LARGE');
  });
});
