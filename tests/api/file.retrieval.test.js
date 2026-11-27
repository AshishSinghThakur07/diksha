/* global FormData, Blob */
// tests/api/file.retrieval.test.js
// Sprint 06 — Searchable File Listing, Scoped Visibility, Metadata Detail, Access URLs, Preview & Download Security Headers.

const { describe, it, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { PassThrough } = require('node:stream');
const db = require('../helpers/db');
const api = require('../helpers/api');
const { build } = require('../helpers/world');
const { createStudent, createMembership, User } = require('../helpers/factories');
const { src } = require('../helpers/server');

const Batch = src('models/Batch');
const File = src('models/File');
const StorageQuota = src('models/StorageQuota');
const { generateToken } = src('utils/jwt');
const cloudService = src('services/cloudinaryStorage.service');

const VALID_PDF = Buffer.from('%PDF-1.4\n1 0 obj\n<< /Title (Physics Notes) >>\nendobj\n');
const VALID_ZIP = Buffer.from([0x50, 0x4b, 0x03, 0x04, 0x14, 0x00, 0x00, 0x00, 0x64, 0x61, 0x74, 0x61]);

const uploadAs = async (baseUrl, user, { buffer, filename, mimeType, fields = {} }) => {
  const form = new FormData();
  form.append('file', new Blob([buffer], { type: mimeType }), filename);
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
let s1;
let s2;
let stu2User;
let batchA1;

describe('Module 21 Sprint 06 — File Retrieval, Preview & Secure Delivery', () => {
  before(async () => {
    await db.connect();
    await db.syncIndexes(File, StorageQuota, Batch);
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

    s1 = await createStudent(w.A._id, w.a1._id, { admissionNumber: 'RET-S1' });
    s2 = await createStudent(w.A._id, w.a2._id, { admissionNumber: 'RET-S2' });
    await User.updateOne({ _id: w.studentA1._id }, { $set: { linkedStudentId: s1._id } });

    stu2User = await User.create({
      instituteId: w.A._id,
      fullName: 'Retrieval Student 2',
      email: 'ret.s2@test.diksha',
      role: 'student',
      linkedStudentId: s2._id,
      status: 'active',
    });
    await createMembership(stu2User._id, w.A._id, 'STUDENT', [w.a2._id]);

    batchA1 = await Batch.create({
      instituteId: w.A._id,
      branchId: w.a1._id,
      name: 'Physics A1',
      batchCode: 'PHY-1',
      students: [{ studentId: s1._id }],
      createdBy: w.ownerA._id,
    });
  });

  it('supports search, category filtering, pagination, and enforces per-role listing isolation', async () => {
    await uploadAs(http.baseUrl, w.ownerA, {
      buffer: VALID_PDF,
      filename: 'optics-notes.pdf',
      mimeType: 'application/pdf',
      fields: {
        category: 'study_material',
        branchId: String(w.a1._id),
        resourceTypeRef: 'Batch',
        resourceId: String(batchA1._id),
        description: 'Wave optics handout',
      },
    });
    await uploadAs(http.baseUrl, w.ownerA, {
      buffer: VALID_PDF,
      filename: 'internal-audit.pdf',
      mimeType: 'application/pdf',
      fields: { category: 'general_document', branchId: String(w.a2._id), accessLevel: 'private' },
    });
    await uploadAs(http.baseUrl, stu2User, {
      buffer: VALID_PDF,
      filename: 'stu2-homework.pdf',
      mimeType: 'application/pdf',
      fields: { category: 'assignment', ownerType: 'student', ownerId: String(stu2User._id) },
    });

    // Institute owner sees all 3 files with pagination & search
    const ownerAll = await http.get('/api/files?limit=2&page=1', { as: w.ownerA });
    assert.equal(ownerAll.status, 200);
    assert.equal(ownerAll.body.data.files.length, 2);
    assert.equal(ownerAll.body.data.pagination.total, 3);
    assert.equal(ownerAll.body.data.pagination.pages, 2);

    const searchRes = await http.get('/api/files?search=optics&category=study_material', { as: w.ownerA });
    assert.equal(searchRes.status, 200);
    assert.equal(searchRes.body.data.files.length, 1);
    assert.equal(searchRes.body.data.files[0].originalName, 'optics-notes.pdf');
    assert.equal(searchRes.body.data.files[0].capabilities.canPreview, true);

    // Student 1 sees ONLY batch study material, NEVER Student 2's homework or private internal audit
    const stu1List = await http.get('/api/files', { as: w.studentA1 });
    assert.equal(stu1List.status, 200);
    assert.equal(stu1List.body.data.files.length, 1);
    assert.equal(stu1List.body.data.files[0].originalName, 'optics-notes.pdf');

    // Students cannot inspect soft_deleted files (403)
    const deletedQuery = await http.get('/api/files?status=soft_deleted', { as: w.studentA1 });
    assert.equal(deletedQuery.status, 403);
  });

  it('delivers binary preview/download with strict security headers, blocks unsupported zip preview, and issues fresh signed Cloudinary URLs', async () => {
    const pdfRes = await uploadAs(http.baseUrl, w.ownerA, {
      buffer: VALID_PDF,
      filename: 'chapter-notes.pdf',
      mimeType: 'application/pdf',
      fields: { category: 'study_material', branchId: String(w.a1._id), accessLevel: 'institute' },
    });
    const pdfId = pdfRes.body.data.file._id;

    const zipRes = await uploadAs(http.baseUrl, w.ownerA, {
      buffer: VALID_ZIP,
      filename: 'problem-set.zip',
      mimeType: 'application/zip',
      fields: { category: 'study_material', branchId: String(w.a1._id), accessLevel: 'institute' },
    });
    const zipId = zipRes.body.data.file._id;

    // 1. Metadata detail + cross-tenant 404
    const detail = await http.get(`/api/files/${pdfId}`, { as: w.studentA1 });
    assert.equal(detail.status, 200);
    assert.equal(detail.body.data.file.uploader.fullName, w.ownerA.fullName);
    assert.equal((await http.get(`/api/files/${pdfId}`, { as: w.ownerB })).status, 404);

    // 2. Access URL descriptor (DB mode)
    const accessInfo = await http.get(`/api/files/${pdfId}/access`, { as: w.studentA1 });
    assert.equal(accessInfo.status, 200);
    assert.equal(accessInfo.body.data.provider, 'mongodb');
    assert.equal(accessInfo.body.data.previewSupported, true);

    // 3. Inline PDF preview checks security headers & payload bytes
    const previewRes = await fetch(`${http.baseUrl}/api/files/${pdfId}/preview`, {
      headers: { Cookie: `token=${generateToken(String(w.studentA1._id))}` },
    });
    assert.equal(previewRes.status, 200);
    assert.equal(previewRes.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(previewRes.headers.get('cache-control'), 'no-store');
    assert.match(previewRes.headers.get('content-disposition'), /^inline;/);
    assert.match(previewRes.headers.get('content-security-policy'), /default-src 'none'/);
    const previewBuf = Buffer.from(await previewRes.arrayBuffer());
    assert.equal(Buffer.compare(previewBuf, VALID_PDF), 0);

    // 4. ZIP preview rejected cleanly as PREVIEW_UNSUPPORTED, while download streams exact bytes as attachment
    const badPrev = await http.get(`/api/files/${zipId}/preview`, { as: w.studentA1 });
    assert.equal(badPrev.status, 400);
    assert.equal(badPrev.body.code, 'PREVIEW_UNSUPPORTED');

    const dlRes = await fetch(`${http.baseUrl}/api/files/${zipId}/download`, {
      headers: { Cookie: `token=${generateToken(String(w.studentA1._id))}` },
    });
    assert.equal(dlRes.status, 200);
    assert.match(dlRes.headers.get('content-disposition'), /^attachment; filename="problem-set\.zip"/);
    assert.equal(dlRes.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(dlRes.headers.get('cache-control'), 'no-store');
    const dlBuf = Buffer.from(await dlRes.arrayBuffer());
    const expectedHash = crypto.createHash('sha256').update(VALID_ZIP).digest('hex');
    const actualHash = crypto.createHash('sha256').update(dlBuf).digest('hex');
    assert.equal(actualHash, expectedHash);

    // 5. Cloudinary asset re-issues fresh signed URLs without exposing secret
    cloudService.setCloudinaryClientForTest({
      __creds: { cloudName: 'diksha-cloud', apiKey: 'key_123', apiSecret: 'sec_999' },
      url: (publicId, opts) =>
        `https://res.cloudinary.com/diksha-cloud/${opts.resource_type}/${opts.type}/s--sig--/${publicId}?exp=${opts.expires_at}`,
      utils: {
        private_download_url: (publicId, _fmt, opts) =>
          `https://api.cloudinary.com/v1_1/diksha-cloud/raw/download?public_id=${encodeURIComponent(publicId)}&exp=${opts.expires_at}`,
      },
      uploader: {
        upload_stream: (opts, cb) => {
          const s = new PassThrough();
          s.on('finish', () =>
            cb(null, {
              public_id: `${opts.folder}/${opts.public_id}`,
              resource_type: opts.resource_type,
              format: 'pdf',
              version: 9,
              secure_url: 'https://res.cloudinary.com/diksha-cloud/raw/authenticated/v9/notes.pdf',
              bytes: VALID_PDF.length,
              type: opts.type,
            })
          );
          return s;
        },
      },
    });

    const cloudUp = await uploadAs(http.baseUrl, w.ownerA, {
      buffer: VALID_PDF,
      filename: 'cloud-notes.pdf',
      mimeType: 'application/pdf',
      fields: { category: 'study_material', accessLevel: 'institute' },
    });
    assert.equal(cloudUp.status, 201);
    const cloudId = cloudUp.body.data.file._id;

    const cloudAccess = await http.get(`/api/files/${cloudId}/access?expiresInSeconds=120`, { as: w.studentA1 });
    assert.equal(cloudAccess.status, 200);
    assert.equal(cloudAccess.body.data.provider, 'cloudinary');
    assert.ok(cloudAccess.body.data.url.startsWith('https://res.cloudinary.com/'));
    assert.ok(cloudAccess.body.data.expiresAt);

    const cloudDl = await http.get(`/api/files/${cloudId}/download?expiresInSeconds=90`, { as: w.studentA1 });
    assert.equal(cloudDl.status, 200);
    assert.equal(cloudDl.body.data.delivery, 'signed_url');
    assert.match(cloudDl.body.data.url, /api\.cloudinary\.com\/v1_1\/diksha-cloud\/raw\/download/);
  });
});
