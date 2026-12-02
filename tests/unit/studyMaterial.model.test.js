// tests/unit/studyMaterial.model.test.js
// Sprint 02 — StudyMaterial schema invariants, URL sanitization, indexes & tenantScope enforcement.

const { describe, it, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const db = require('../helpers/db');
const { src, serverRequire } = require('../helpers/server');

const mongoose = serverRequire('mongoose');
const { createInstitute, createUser } = require('../helpers/factories');
const File = src('models/File');
const StudyMaterial = src('models/StudyMaterial');
const Institute = src('models/Institute');
const { TenantScopeError } = src('utils/schema/tenantScope');
const { MATERIAL_STATUS, MATERIAL_TYPES, AUDIENCE_TYPES, normalizeExternalUrl } = StudyMaterial;

const oid = () => new mongoose.Types.ObjectId();

describe('Module 22 Sprint 02 — StudyMaterial Model & Indexes', () => {
  before(async () => {
    await db.connect();
    await db.syncIndexes(StudyMaterial, Institute);
  });

  after(async () => {
    await db.disconnect();
  });

  beforeEach(async () => {
    await db.clear();
  });

  it('rejects unscoped queries via tenantScope plugin and builds all documented indexes', async () => {
    await assert.rejects(
      () => StudyMaterial.find({ status: 'published' }),
      (err) => err instanceof TenantScopeError
    );

    const indexes = await StudyMaterial.collection.indexes();
    const names = new Set(indexes.map((i) => i.name));
    for (const expected of [
      'idx_mat_inst_status_pub',
      'idx_mat_inst_subject',
      'idx_mat_inst_course',
      'idx_mat_inst_batch',
      'idx_mat_inst_session',
      'idx_mat_inst_category',
      'idx_mat_creator',
      'idx_mat_scheduled',
      'idx_mat_idempotency',
    ]) {
      assert.ok(names.has(expected), `Missing index ${expected}`);
    }
  });

  it('enforces safe external URL validation and rejects dangerous/credentialed URLs', async () => {
    assert.equal(normalizeExternalUrl('javascript:alert(1)').valid, false);
    assert.equal(normalizeExternalUrl('data:text/html,<script>').valid, false);
    assert.equal(normalizeExternalUrl('file:///etc/passwd').valid, false);
    assert.equal(normalizeExternalUrl('https://user:pass@example.com/notes').valid, false);
    assert.equal(normalizeExternalUrl('not-a-url').valid, false);

    const ok = normalizeExternalUrl('  https://youtu.be/dQw4w9WgXcQ  ');
    assert.equal(ok.valid, true);
    assert.equal(ok.url, 'https://youtu.be/dQw4w9WgXcQ');

    const instId = oid();
    const userId = oid();

    await assert.rejects(
      () =>
        StudyMaterial.create({
          instituteId: instId,
          createdBy: userId,
          title: 'XSS Link Attempt',
          materialType: MATERIAL_TYPES.EXTERNAL_LINK,
          externalUrl: 'javascript:alert(1)',
        }),
      /externalUrl/i
    );

    await assert.rejects(
      () =>
        StudyMaterial.create({
          instituteId: instId,
          createdBy: userId,
          title: 'Missing File Ref',
          materialType: MATERIAL_TYPES.FILE,
        }),
      /fileId/i
    );
  });

  it('validates audience scope invariants, deduplicates tags, and enforces clientRequestId idempotency', async () => {
    const { _id: instId } = await createInstitute();
    const { _id: userId } = await createUser(instId, 'teacher');
    const { _id: fileId } = await File.create({
      instituteId: instId, uploadedBy: userId, originalName: 'notes.pdf', storedName: 'notes.pdf',
      extension: 'pdf', mimeType: 'application/pdf', sizeBytes: 12, checksumSha256: '0'.repeat(64),
      category: 'study_material', storageProvider: 'cloudinary', publicId: 'notes', resourceType: 'raw',
    });

    await assert.rejects(
      () =>
        StudyMaterial.create({
          instituteId: instId,
          createdBy: userId,
          title: 'Batches Missing',
          materialType: MATERIAL_TYPES.FILE,
          fileId,
          audienceType: AUDIENCE_TYPES.BATCHES,
          batchIds: [],
        }),
      /batch/i
    );

    await assert.rejects(
      () =>
        StudyMaterial.create({
          instituteId: instId,
          createdBy: userId,
          title: 'Scheduled Missing Date',
          materialType: MATERIAL_TYPES.FILE,
          fileId,
          status: MATERIAL_STATUS.SCHEDULED,
        }),
      /scheduledAt/i
    );

    const created = await StudyMaterial.create({
      instituteId: instId,
      createdBy: userId,
      title: 'Electrostatics Chapter 1',
      materialType: MATERIAL_TYPES.FILE,
      fileId,
      tags: ['Physics', 'physics', ' JEE ', ''],
      clientRequestId: 'req-mat-1',
    });
    assert.deepEqual([...created.tags], ['physics', 'jee']);
    assert.equal(created.status, MATERIAL_STATUS.DRAFT);

    await assert.rejects(
      () =>
        StudyMaterial.create({
          instituteId: instId,
          createdBy: userId,
          title: 'Duplicate Request',
          materialType: MATERIAL_TYPES.FILE,
          fileId,
          clientRequestId: 'req-mat-1',
        }),
      (err) => err.code === 11000
    );
  });
});
