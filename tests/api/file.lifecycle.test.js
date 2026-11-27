/* global FormData, Blob */
// tests/api/file.lifecycle.test.js
// Sprint 07 — Soft Delete, Restore, Active-Ref Guard, Replacement, Cloudinary Delete Failure Recovery & Orphan Cleanup.

const { describe, it, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { PassThrough } = require('node:stream');
const db = require('../helpers/db');
const api = require('../helpers/api');
const { build } = require('../helpers/world');
const { src } = require('../helpers/server');

const Announcement = src('models/Announcement');
const File = src('models/File');
const Institute = src('models/Institute');
const StorageQuota = src('models/StorageQuota');
const { generateToken } = src('utils/jwt');
const cloudService = src('services/cloudinaryStorage.service');

const PDF_V1 = Buffer.from('%PDF-1.4\n1 0 obj\n<< /Title (Version 1) >>\nendobj\n');
const PDF_V2 = Buffer.from('%PDF-1.4\n1 0 obj\n<< /Title (Version 2 Extended Notes) >>\nendobj\n');

const uploadAs = async (baseUrl, user, { path = '/api/files/upload', buffer = PDF_V1, filename = 'doc.pdf', mimeType = 'application/pdf', fields = {} }) => {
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

describe('Module 21 Sprint 07 — File Lifecycle, Deletion, Replacement & Orphan Cleanup', () => {
  before(async () => {
    await db.connect();
    await db.syncIndexes(File, StorageQuota, Announcement);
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

  it('soft-deletes cleanly, tracks trash quota, blocks restore if quota would overflow, and restores cleanly when space permits', async () => {
    const up = await uploadAs(http.baseUrl, w.ownerA, {
      buffer: PDF_V1,
      filename: 'syllabus.pdf',
      fields: { category: 'study_material', branchId: String(w.a1._id) },
    });
    assert.equal(up.status, 201);
    const fileId = up.body.data.file._id;

    // Soft delete moves file out of active list & into soft_deleted bucket
    const del = await http.delete(`/api/files/${fileId}`, { as: w.ownerA });
    assert.equal(del.status, 200);
    assert.equal(del.body.data.file.status, 'soft_deleted');

    const activeList = await http.get('/api/files', { as: w.ownerA });
    assert.equal(activeList.body.data.files.length, 0);

    const trashList = await http.get('/api/files?status=soft_deleted', { as: w.ownerA });
    assert.equal(trashList.body.data.files.length, 1);

    const qSoft = await StorageQuota.findOne({}).byTenant(w.A._id).lean();
    assert.equal(qSoft.usedBytes, 0);
    assert.equal(qSoft.softDeletedBytes, PDF_V1.length);

    // Lower institute quota below file size -> restore denied cleanly without mutating file
    await Institute.updateOne({ _id: w.A._id }, { $set: { 'settings.storageQuotaBytes': 10 } });
    const restoreBlocked = await http.post(`/api/files/${fileId}/restore`, { as: w.ownerA, body: {} });
    assert.equal(restoreBlocked.status, 403);
    assert.equal(restoreBlocked.body.code, 'STORAGE_QUOTA_EXCEEDED');

    // Raise quota back -> restore succeeds cleanly
    await Institute.updateOne({ _id: w.A._id }, { $set: { 'settings.storageQuotaBytes': 100 * 1024 * 1024 } });
    const restored = await http.post(`/api/files/${fileId}/restore`, { as: w.ownerA, body: {} });
    assert.equal(restored.status, 200);
    assert.equal(restored.body.data.file.status, 'active');

    const qRestored = await StorageQuota.findOne({}).byTenant(w.A._id).lean();
    assert.equal(qRestored.usedBytes, PDF_V1.length);
    assert.equal(qRestored.softDeletedBytes, 0);
  });

  it('replaces files safely without losing the original when invalid replacement fails, and protects active resource references', async () => {
    const up = await uploadAs(http.baseUrl, w.ownerA, {
      buffer: PDF_V1,
      filename: 'handout-v1.pdf',
      fields: { category: 'study_material', branchId: String(w.a1._id) },
    });
    const oldId = up.body.data.file._id;

    // Failed replacement (spoofed executable) leaves original untouched & active
    const badReplace = await uploadAs(http.baseUrl, w.ownerA, {
      path: `/api/files/${oldId}/replace`,
      buffer: Buffer.from('MZ\x90\x00'),
      filename: 'malware.exe',
      mimeType: 'application/x-msdownload',
    });
    assert.equal(badReplace.status, 400);
    assert.equal((await File.findOne({ _id: oldId }).byTenant(w.A._id)).status, 'active');

    // Valid replacement creates linked V2 & soft-retires V1
    const goodReplace = await uploadAs(http.baseUrl, w.ownerA, {
      path: `/api/files/${oldId}/replace`,
      buffer: PDF_V2,
      filename: 'handout-v2.pdf',
      fields: { description: 'Updated V2' },
    });
    assert.equal(goodReplace.status, 200);
    assert.equal(goodReplace.body.data.previousFileId, String(oldId));
    assert.equal(goodReplace.body.data.file.replacesFileId, String(oldId));
    const oldReloaded = await File.findOne({ _id: oldId }).byTenant(w.A._id);
    assert.equal(oldReloaded.status, 'soft_deleted');
    assert.equal(String(oldReloaded.replacedByFileId), String(goodReplace.body.data.file._id));

    // Active resource reference protection blocks deletion while Announcement references the file
    const annUp = await uploadAs(http.baseUrl, w.ownerA, {
      buffer: PDF_V1,
      filename: 'notice.pdf',
      fields: { category: 'announcement' },
    });
    const annFileId = annUp.body.data.file._id;
    const annDoc = await Announcement.create({
      instituteId: w.A._id,
      title: 'Exam Notice',
      content: 'Important exam dates attached',
      status: 'published',
      attachments: [
        {
          attachmentId: annFileId,
          originalName: 'notice.pdf',
          mimeType: 'application/pdf',
          sizeBytes: PDF_V1.length,
        },
      ],
      createdBy: w.ownerA._id,
    });
    await File.updateOne(
      { _id: annFileId },
      { $set: { resourceTypeRef: 'Announcement', resourceId: annDoc._id } }
    ).byTenant(w.A._id);

    const blockedDel = await http.delete(`/api/files/${annFileId}/permanent`, { as: w.ownerA });
    assert.equal(blockedDel.status, 409);
    assert.equal(blockedDel.body.code, 'FILE_IN_USE');
  });

  it('tracks failed Cloudinary permanent deletions cleanly, surfaces them in /orphans, and cleans up on retry & expired tickets', async () => {
    let shouldDestroyFail = true;
    const deletedPublicIds = [];

    cloudService.setCloudinaryClientForTest({
      __creds: { cloudName: 'diksha-cloud', apiKey: 'key_abc', apiSecret: 'sec_xyz' },
      utils: {
        api_sign_request: (p) => `sig_${p.public_id}_${p.timestamp}`,
      },
      uploader: {
        upload_stream: (opts, cb) => {
          const s = new PassThrough();
          s.on('finish', () =>
            cb(null, {
              public_id: `${opts.folder}/${opts.public_id}`,
              resource_type: opts.resource_type,
              format: 'pdf',
              version: 1,
              secure_url: 'https://res.cloudinary.com/diksha-cloud/raw/authenticated/v1/doc.pdf',
              bytes: PDF_V1.length,
              type: opts.type,
            })
          );
          return s;
        },
        destroy: async (publicId) => {
          if (shouldDestroyFail) return { result: 'error' };
          deletedPublicIds.push(publicId);
          return { result: 'ok' };
        },
      },
    });

    const cloudUp = await uploadAs(http.baseUrl, w.ownerA, {
      buffer: PDF_V1,
      filename: 'cloud-doc.pdf',
      fields: { category: 'study_material' },
    });
    assert.equal(cloudUp.status, 201);
    const cloudId = cloudUp.body.data.file._id;

    // 1. Failing Cloudinary destroy marks status='delete_failed' & fails cleanly (502) instead of lying
    const failPurge = await http.delete(`/api/files/${cloudId}/permanent`, { as: w.ownerA });
    assert.equal(failPurge.status, 502);
    assert.equal(failPurge.body.code, 'STORAGE_DELETE_FAILED');
    const failedDoc = await File.findOne({ _id: cloudId }).byTenant(w.A._id);
    assert.equal(failedDoc.status, 'delete_failed');
    assert.equal(failedDoc.purgeAttemptCount, 1);

    // 2. Also simulate an expired pending signed upload ticket
    const ticketRes = await http.post('/api/files/upload-signature', {
      as: w.ownerA,
      body: {
        category: 'study_material',
        originalName: 'abandoned.pdf',
        mimeType: 'application/pdf',
        sizeBytes: 2048,
      },
    });
    assert.equal(ticketRes.status, 201);
    const abandonedId = ticketRes.body.data.fileId;
    await File.updateOne(
      { _id: abandonedId },
      { $set: { uploadTicketExpiresAt: new Date(Date.now() - 60_000) } }
    ).byTenant(w.A._id);

    // 3. Orphan audit surfaces both delete_failed & expired_upload_ticket
    const audit = await http.get('/api/files/orphans', { as: w.ownerA });
    assert.equal(audit.status, 200);
    assert.equal(audit.body.data.counts.deleteFailed, 1);
    assert.equal(audit.body.data.counts.expiredTickets, 1);

    // 4. Restore Cloudinary health & run orphan cleanup -> purges both cleanly and zeros quota usage
    shouldDestroyFail = false;
    const dryRun = await http.post('/api/files/orphans/cleanup', {
      as: w.ownerA,
      body: { dryRun: true },
    });
    assert.equal(dryRun.status, 200);
    assert.equal(dryRun.body.data.inspected, 2);

    const cleanup = await http.post('/api/files/orphans/cleanup', {
      as: w.ownerA,
      body: { dryRun: false },
    });
    assert.equal(cleanup.status, 200);
    assert.equal(cleanup.body.data.cleaned, 2);
    assert.equal(cleanup.body.data.failed, 0);
    assert.equal(deletedPublicIds.length, 1);

    const qFinal = await StorageQuota.findOne({}).byTenant(w.A._id).lean();
    assert.equal(qFinal.usedBytes, 0);
    assert.equal(qFinal.softDeletedBytes, 0);
    assert.equal(qFinal.activeFileCount, 0);
    assert.equal(qFinal.softDeletedFileCount, 0);
  });
});
