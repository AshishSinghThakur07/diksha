/* global FormData, Blob */
// tests/api/file.upload.test.js
// Sprint 04 — Upload Infrastructure, Magic-Byte Validation, Deduplication, Signed Direct Uploads & Rollback Tests.

const { describe, it, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { PassThrough } = require('node:stream');
const db = require('../helpers/db');
const api = require('../helpers/api');
const { build } = require('../helpers/world');
const { src } = require('../helpers/server');

const File = src('models/File');
const StorageQuota = src('models/StorageQuota');
const { generateToken } = src('utils/jwt');
const cloudService = src('services/cloudinaryStorage.service');

const VALID_PDF = Buffer.from('%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\n');
const VALID_PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d]);

const uploadMultipart = async (baseUrl, user, { buffer, filename, mimeType, fields = {} }) => {
  const form = new FormData();
  if (buffer !== null && buffer !== undefined) {
    form.append('file', new Blob([buffer], { type: mimeType || 'application/octet-stream' }), filename || 'file.bin');
  }
  for (const [k, v] of Object.entries(fields)) {
    if (v !== undefined && v !== null) form.append(k, String(v));
  }
  const res = await fetch(`${baseUrl}/api/files/upload`, {
    method: 'POST',
    headers: { Cookie: `token=${generateToken(String(user._id))}` },
    body: form,
  });
  const body = await res.json().catch(() => null);
  return { status: res.status, body };
};

let http;
let w;

describe('Module 21 Sprint 04 — Upload Infrastructure & Validation', () => {
  before(async () => {
    await db.connect();
    await db.syncIndexes(File, StorageQuota);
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

  it('returns supported categories and limits from GET /api/files/meta cleanly', async () => {
    const res = await http.get('/api/files/meta', { as: w.ownerA });
    assert.equal(res.status, 200);
    assert.ok(Array.isArray(res.body.data.categories));
    const names = res.body.data.categories.map((c) => c.category);
    assert.ok(names.includes('study_material'));
    assert.ok(names.includes('institute_branding'));
    assert.equal(typeof res.body.data.cloudinaryConfigured, 'boolean');
  });

  it('validates multipart uploads, sanitizes path traversal filenames, stores private DB fallback when unconfigured, and deduplicates clientRequestId', async () => {
    const reqKey = 'req-upload-unique-001';
    const up = await uploadMultipart(http.baseUrl, w.ownerA, {
      buffer: VALID_PDF,
      filename: '..\\..\\secret<alert>.pdf',
      mimeType: 'application/pdf',
      fields: {
        category: 'study_material',
        description: 'Algebra notes',
        branchId: String(w.a1._id),
        clientRequestId: reqKey,
      },
    });

    assert.equal(up.status, 201);
    assert.equal(up.body.data.deduplicated, false);
    const saved = up.body.data.file;
    assert.equal(saved.storageProvider, 'mongodb');
    assert.equal(saved.originalName, 'secret_alert_.pdf');
    assert.equal(saved.status, 'active');
    assert.equal(saved.accessLevel, 'restricted');
    assert.equal(saved.secureUrl, undefined);
    assert.equal(saved.binaryData, undefined);
    assert.match(saved.checksumSha256, /^[a-f0-9]{64}$/);

    // Duplicate retry with same clientRequestId returns existing file without counting quota twice
    const dup = await uploadMultipart(http.baseUrl, w.ownerA, {
      buffer: VALID_PDF,
      filename: 'retry.pdf',
      mimeType: 'application/pdf',
      fields: { category: 'study_material', clientRequestId: reqKey },
    });
    assert.equal(dup.status, 200);
    assert.equal(dup.body.data.deduplicated, true);
    assert.equal(String(dup.body.data.file._id), String(saved._id));

    const quota = await StorageQuota.findOne({}).byTenant(w.A._id).lean();
    assert.equal(quota.activeFileCount, 1);
    assert.equal(quota.usedBytes, VALID_PDF.length);
  });

  it('rejects dangerous files, spoofed magic bytes, category size breaches, and mass assignment with quota rollback', async () => {
    // 1. Dangerous executable / HTML / SVG
    const exeRes = await uploadMultipart(http.baseUrl, w.ownerA, {
      buffer: Buffer.from('MZ\x90\x00\x03\x00'),
      filename: 'payload.exe',
      mimeType: 'application/x-msdownload',
      fields: { category: 'study_material' },
    });
    assert.equal(exeRes.status, 400);
    assert.equal(exeRes.body.code, 'DANGEROUS_FILE_TYPE');

    const svgRes = await uploadMultipart(http.baseUrl, w.ownerA, {
      buffer: Buffer.from('<svg onload="alert(1)"></svg>'),
      filename: 'xss.svg',
      mimeType: 'image/svg+xml',
      fields: { category: 'institute_branding' },
    });
    assert.equal(svgRes.status, 400);
    assert.equal(svgRes.body.code, 'DANGEROUS_FILE_TYPE');

    // 2. Spoofed MIME/magic bytes (MZ/text disguised as .pdf)
    const fakePdf = await uploadMultipart(http.baseUrl, w.ownerA, {
      buffer: Buffer.from('definitely not a real pdf'),
      filename: 'fake.pdf',
      mimeType: 'application/pdf',
      fields: { category: 'study_material' },
    });
    assert.equal(fakePdf.status, 400);
    assert.equal(fakePdf.body.code, 'INVALID_FILE_SIGNATURE');

    // 3. Category policy disallowing PDF under profile_avatar
    const wrongCat = await uploadMultipart(http.baseUrl, w.ownerA, {
      buffer: VALID_PDF,
      filename: 'doc.pdf',
      mimeType: 'application/pdf',
      fields: { category: 'profile_avatar' },
    });
    assert.equal(wrongCat.status, 400);
    assert.equal(wrongCat.body.code, 'CATEGORY_FILE_TYPE_FORBIDDEN');

    // 4. Category size limit exceeded (> 2 MB avatar limit)
    const oversizedAvatar = Buffer.concat([VALID_PNG, Buffer.alloc(2 * 1024 * 1024 + 512, 0xaa)]);
    const tooBig = await uploadMultipart(http.baseUrl, w.ownerA, {
      buffer: oversizedAvatar,
      filename: 'huge-avatar.png',
      mimeType: 'image/png',
      fields: { category: 'profile_avatar' },
    });
    assert.equal(tooBig.status, 413);
    assert.equal(tooBig.body.code, 'FILE_TOO_LARGE');

    // 5. Mass assignment rejection (instituteId in multipart metadata)
    const massAssign = await uploadMultipart(http.baseUrl, w.ownerA, {
      buffer: VALID_PNG,
      filename: 'logo.png',
      mimeType: 'image/png',
      fields: { category: 'institute_branding', instituteId: String(w.B._id) },
    });
    assert.equal(massAssign.status, 400);
    assert.equal(massAssign.body.code, 'VALIDATION_ERROR');

    // Quota remains untouched at 0 after all rejected uploads
    const quota = await StorageQuota.findOne({}).byTenant(w.A._id).lean();
    assert.equal(quota?.usedBytes || 0, 0);
  });

  it('orchestrates Cloudinary direct signed upload ticket + completion safely and blocks forged publicId / oversized completion', async () => {
    const destroyedIds = [];
    cloudService.setCloudinaryClientForTest({
      __creds: { cloudName: 'diksha-cloud', apiKey: 'key_abc', apiSecret: 'secret_xyz' },
      utils: {
        api_sign_request: (params) => `sig_${params.public_id}_${params.timestamp}`,
      },
      uploader: {
        upload_stream: (opts, cb) => {
          const stream = new PassThrough();
          stream.on('finish', () => {
            cb(null, {
              public_id: `${opts.folder}/${opts.public_id}`,
              resource_type: opts.resource_type,
              format: 'png',
              version: 1001,
              secure_url: `https://res.cloudinary.com/diksha-cloud/image/upload/v1001/${opts.folder}/${opts.public_id}.png`,
              bytes: VALID_PNG.length,
              type: opts.type,
            });
          });
          return stream;
        },
        destroy: async (publicId) => {
          destroyedIds.push(publicId);
          return { result: 'ok' };
        },
      },
    });

    // 1. Proxied upload through mocked Cloudinary
    const proxied = await uploadMultipart(http.baseUrl, w.ownerA, {
      buffer: VALID_PNG,
      filename: 'brand.png',
      mimeType: 'image/png',
      fields: { category: 'institute_branding', accessLevel: 'public_branding' },
    });
    assert.equal(proxied.status, 201);
    assert.equal(proxied.body.data.file.storageProvider, 'cloudinary');
    assert.ok(proxied.body.data.file.secureUrl.startsWith('https://res.cloudinary.com/'));

    // 2. Direct signed upload signature + completion
    const sigRes = await http.post('/api/files/upload-signature', {
      as: w.ownerA,
      body: {
        category: 'study_material',
        originalName: 'chapter1.pdf',
        mimeType: 'application/pdf',
        sizeBytes: 4096,
      },
    });
    assert.equal(sigRes.status, 201);
    const { fileId, uploadParams } = sigRes.body.data;
    assert.equal(uploadParams.apiSecret, undefined);
    assert.match(uploadParams.fullPublicId, /^diksha\//);

    // Tampered publicId must be rejected cleanly
    const forged = await http.post('/api/files/complete-upload', {
      as: w.ownerA,
      body: { fileId, publicId: 'diksha/other-tenant/hijack' },
    });
    assert.equal(forged.status, 403);
    assert.equal(forged.body.code, 'INVALID_UPLOAD_TICKET');

    // Legitimate completion transitions ticket to active
    const doneRes = await http.post('/api/files/complete-upload', {
      as: w.ownerA,
      body: {
        fileId,
        publicId: uploadParams.fullPublicId,
        version: '2026',
        bytes: 4096,
      },
    });
    assert.equal(doneRes.status, 200);
    assert.equal(doneRes.body.data.file.status, 'active');

    // Oversized completion attempt cancels asset remotely & rolls back quota
    const oversizedSig = await http.post('/api/files/upload-signature', {
      as: w.ownerA,
      body: {
        category: 'study_material',
        originalName: 'small.pdf',
        mimeType: 'application/pdf',
        sizeBytes: 1000,
      },
    });
    assert.equal(oversizedSig.status, 201);
    const oversizedDone = await http.post('/api/files/complete-upload', {
      as: w.ownerA,
      body: {
        fileId: oversizedSig.body.data.fileId,
        publicId: oversizedSig.body.data.uploadParams.fullPublicId,
        bytes: 5000000,
      },
    });
    assert.equal(oversizedDone.status, 413);
    assert.equal(oversizedDone.body.code, 'UPLOAD_SIZE_MISMATCH');
    assert.ok(destroyedIds.includes(oversizedSig.body.data.uploadParams.fullPublicId));
  });
});
