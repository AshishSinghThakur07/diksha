/* global FormData, Blob */
// tests/api/studyMaterial.storage.test.js
// Sprint 04 — Module 21 Centralized File Storage & External Resource Integration Tests for StudyMaterial.

const { describe, it, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { PassThrough } = require('node:stream');
const db = require('../helpers/db');
const api = require('../helpers/api');
const { build } = require('../helpers/world');
const { src } = require('../helpers/server');

const File = src('models/File');
const StorageQuota = src('models/StorageQuota');
const Student = src('models/Student');
const StudyMaterial = src('models/StudyMaterial');
const User = src('models/User');
const { generateToken } = src('utils/jwt');
const cloudService = src('services/cloudinaryStorage.service');

const SAMPLE_PDF = Buffer.from('%PDF-1.4\n1 0 obj\n<< /Title (Module 22 Lecture PDF) >>\nendobj\n');

const uploadStudyMaterialFile = async (baseUrl, user, { buffer = SAMPLE_PDF, filename = 'lecture-notes.pdf', category = 'study_material' } = {}) => {
  const form = new FormData();
  form.append('file', new Blob([buffer], { type: 'application/pdf' }), filename);
  form.append('category', category);
  const res = await fetch(`${baseUrl}/api/files/upload`, {
    method: 'POST',
    headers: { Cookie: `token=${generateToken(String(user._id))}` },
    body: form,
  });
  return { status: res.status, body: await res.json().catch(() => null) };
};

let http;
let w;

describe('Module 22 Sprint 04 — Centralized Module 21 Storage & External URL Integration', () => {
  before(async () => {
    await db.connect();
    await db.syncIndexes(File, StorageQuota, Student, StudyMaterial, User);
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

    // Link studentA1 to a Student record in branch a1
    const stu = await Student.create({
      instituteId: w.A._id,
      branchId: w.a1._id,
      admissionNumber: 'ADM-2201',
      firstName: 'Aarav',
      lastName: 'Sharma',
      email: 'aarav@test.local',
    });
    await User.updateOne({ _id: w.studentA1._id }, { $set: { linkedStudentId: stu._id } });
  });

  it('links Module 21 Cloudinary files cleanly, blocks direct /api/files bypass for drafts, and unlocks signed access once published', async () => {
    cloudService.setCloudinaryClientForTest({
      uploader: {
        upload_stream: (opts, cb) => {
          const s = new PassThrough();
          s.on('finish', () =>
            cb(null, {
              public_id: `${opts.folder}/${opts.public_id}`,
              resource_type: opts.resource_type,
              format: 'pdf',
              version: 1,
              secure_url: 'https://res.cloudinary.com/diksha-cloud/raw/authenticated/v1/lecture.pdf',
              bytes: SAMPLE_PDF.length,
              type: opts.type,
            })
          );
          return s;
        },
        destroy: async () => ({ result: 'ok' }),
      },
      url: (publicId, opts) => `https://res.cloudinary.com/diksha-cloud/signed/${publicId}?sig=ok&type=${opts.type}`,
      utils: {
        private_download_url: (publicId, fmt, opts) =>
          `https://res.cloudinary.com/diksha-cloud/download/${publicId}.${fmt || 'pdf'}?exp=${opts.expires_at}`,
      },
    });

    const up = await uploadStudyMaterialFile(http.baseUrl, w.ownerA);
    assert.equal(up.status, 201);
    const fileId = up.body.data.file._id;

    // Create draft StudyMaterial linked to Module 21 file
    const matRes = await http.post('/api/study-materials', {
      as: w.ownerA,
      body: {
        title: 'Organic Chemistry Reaction Mechanisms',
        category: 'PDF Notes',
        materialType: 'file',
        fileId,
        audienceType: 'institute',
        status: 'draft',
      },
    });
    assert.equal(matRes.status, 201);
    const matId = matRes.body.data.material._id;
    assert.equal(matRes.body.data.material.file.originalName, 'lecture-notes.pdf');

    // Draft material blocks student BOTH on /api/study-materials/:id/access AND direct /api/files/:fileId/download
    const blockedMatAccess = await http.get(`/api/study-materials/${matId}/access`, { as: w.studentA1 });
    assert.equal(blockedMatAccess.status, 403);
    const blockedDirectFile = await http.get(`/api/files/${fileId}/download`, { as: w.studentA1 });
    assert.equal(blockedDirectFile.status, 403);

    // Deleting active linked Module 21 file returns 409 FILE_IN_USE
    const delFileBlocked = await http.delete(`/api/files/${fileId}`, { as: w.ownerA });
    assert.equal(delFileBlocked.status, 409);
    assert.equal(delFileBlocked.body.code, 'FILE_IN_USE');

    // Publish by updating/creating published -> now let's update status directly via StudyMaterial.updateOne until Sprint 06 endpoint? Wait: update via create or patch? Let's test via direct published material!
    await StudyMaterial.updateOne({ _id: matId }, { $set: { status: 'published', publishedAt: new Date() } }).byTenant(w.A._id);

    const allowedAccess = await http.get(`/api/study-materials/${matId}/access`, { as: w.studentA1 });
    assert.equal(allowedAccess.status, 200);
    assert.equal(allowedAccess.body.data.fileAccess.provider, 'cloudinary');
    assert.ok(allowedAccess.body.data.fileAccess.url.includes('https://res.cloudinary.com/'));

    const allowedDirect = await http.get(`/api/files/${fileId}/download`, { as: w.studentA1 });
    assert.equal(allowedDirect.status, 200);
    assert.equal(allowedDirect.headers.get('cache-control'), 'no-store');
    assert.equal(allowedDirect.headers.get('x-content-type-options'), 'nosniff');
  });

  it('rejects non-study_material category files and dangerous externalUrl schemes cleanly', async () => {
    const wrongCatUpload = await uploadStudyMaterialFile(http.baseUrl, w.ownerA, {
      category: 'general_document',
      filename: 'wrong-cat.pdf',
    });
    assert.equal(wrongCatUpload.status, 201);

    const rejectCat = await http.post('/api/study-materials', {
      as: w.ownerA,
      body: {
        title: 'Wrong Category File Link',
        materialType: 'file',
        fileId: wrongCatUpload.body.data.file._id,
      },
    });
    assert.equal(rejectCat.status, 400);
    assert.equal(rejectCat.body.code, 'INVALID_FILE_CATEGORY');

    const rejectXss = await http.post('/api/study-materials', {
      as: w.ownerA,
      body: {
        title: 'Unsafe JS Link',
        materialType: 'video_link',
        externalUrl: 'javascript:alert(document.cookie)',
      },
    });
    assert.equal(rejectXss.status, 400);
  });
});
