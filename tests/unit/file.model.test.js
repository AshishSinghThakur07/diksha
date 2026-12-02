// tests/unit/file.model.test.js
// Sprint 03 — File & StorageQuota Mongoose schema, constraints, indexes, and tenantScope tests.

const { describe, it, before, after, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');

const { mongoose, connect, clear, disconnect, syncIndexes } = require('../helpers/db');
const { src } = require('../helpers/server');

const { createInstitute, createUser } = require('../helpers/factories');

const File = src('models/File');
const StorageQuota = src('models/StorageQuota');
const Institute = src('models/Institute');

describe('Module 21 Sprint 03 — File & StorageQuota Database Models', () => {
  before(async () => {
    await connect();
    await syncIndexes(File, StorageQuota);
  });

  afterEach(async () => {
    await clear();
  });

  after(async () => {
    await disconnect();
  });

  it('creates valid File documents, serializes safely without private binary/URL leaks, and builds all compound indexes', async () => {
    const { _id: instId } = await createInstitute();
    const { _id: userId } = await createUser(instId, 'teacher');
    const digest = crypto.createHash('sha256').update(Buffer.from('hello-pdf')).digest('hex');

    const created = await File.create({
      instituteId: instId,
      uploadedBy: userId,
      originalName: 'notes.pdf',
      storedName: 'notes_abc.pdf',
      extension: 'pdf',
      mimeType: 'application/pdf',
      sizeBytes: 2048,
      checksumSha256: digest,
      category: 'study_material',
      storageProvider: 'cloudinary',
      folder: `diksha/${instId}/study_material/general`,
      publicId: `diksha/${instId}/study_material/general/notes_abc`,
      resourceType: 'raw',
      deliveryType: 'authenticated',
      secureUrl: 'https://res.cloudinary.com/demo/raw/authenticated/v1/notes_abc.pdf',
      accessLevel: 'restricted',
      status: 'active',
    });

    assert.equal(created.status, 'active');
    const serialized = created.toSafeJSON();
    assert.equal(serialized.secureUrl, undefined);
    assert.equal(serialized.binaryData, undefined);

    // Public branding assets keep their CDN URL safely in serialized output
    const logoFile = await File.create({
      instituteId: instId,
      uploadedBy: userId,
      originalName: 'logo.png',
      storedName: 'logo_xyz.png',
      extension: 'png',
      mimeType: 'image/png',
      sizeBytes: 1024,
      checksumSha256: digest,
      category: 'institute_branding',
      storageProvider: 'cloudinary',
      publicId: `diksha/${instId}/institute_branding/logo_xyz`,
      resourceType: 'image',
      deliveryType: 'upload',
      secureUrl: 'https://res.cloudinary.com/demo/image/upload/v1/logo_xyz.png',
      accessLevel: 'public_branding',
      status: 'active',
    });
    assert.equal(logoFile.toSafeJSON().secureUrl, 'https://res.cloudinary.com/demo/image/upload/v1/logo_xyz.png');

    // Verify compound indexes exist
    const indexes = await File.collection.indexes();
    const indexNames = indexes.map((i) => i.name);
    for (const expected of [
      'idx_file_inst_cat_status',
      'idx_file_inst_branch_status',
      'idx_file_resource',
      'idx_file_uploader',
      'idx_file_public_id',
      'idx_file_checksum',
      'idx_file_idempotency',
      'idx_file_lifecycle_cleanup',
    ]) {
      assert.ok(indexNames.includes(expected), `Missing index: ${expected}`);
    }
  });

  it('rejects invalid categories, invalid resourceId/None pairings, non-branding public access, and enforces tenantScope', async () => {
    const { _id: instA } = await createInstitute();
    const { _id: instB } = await createInstitute();
    const { _id: userId } = await createUser(instA, 'teacher');

    await assert.rejects(
      () =>
        File.create({
          instituteId: instA,
          uploadedBy: userId,
          originalName: 'bad.pdf',
          storedName: 'bad.pdf',
          extension: 'pdf',
          mimeType: 'application/pdf',
          sizeBytes: 100,
          category: 'invalid_category',
          publicId: 'bad/1',
        }),
      /ValidationError/
    );

    await assert.rejects(
      () =>
        File.create({
          instituteId: instA,
          uploadedBy: userId,
          originalName: 'orphan-ref.pdf',
          storedName: 'orphan-ref.pdf',
          extension: 'pdf',
          mimeType: 'application/pdf',
          sizeBytes: 100,
          category: 'study_material',
          publicId: 'bad/2',
          resourceTypeRef: 'None',
          resourceId: new mongoose.Types.ObjectId(),
        }),
      /resourceTypeRef is required/
    );

    await assert.rejects(
      () =>
        File.create({
          instituteId: instA,
          uploadedBy: userId,
          originalName: 'leak.pdf',
          storedName: 'leak.pdf',
          extension: 'pdf',
          mimeType: 'application/pdf',
          sizeBytes: 100,
          category: 'study_material',
          publicId: 'bad/3',
          accessLevel: 'public_branding',
        }),
      /public_branding access level is restricted/
    );

    await File.create({
      instituteId: instA,
      uploadedBy: userId,
      originalName: 'tenant-a.pdf',
      storedName: 'tenant-a.pdf',
      extension: 'pdf',
      mimeType: 'application/pdf',
      sizeBytes: 500,
      category: 'general_document',
      storageProvider: 'cloudinary',
      publicId: `diksha/${instA}/general_document/tenant-a`,
    });

    // Unscoped query MUST throw TenantScopeError (fail-closed)
    await assert.rejects(() => File.find({}), /TenantScopeError|byTenant/);

    // Cross-tenant query never leaks tenant A's record to tenant B
    const tenantBResults = await File.find({}).byTenant(instB);
    assert.equal(tenantBResults.length, 0);
  });

  it('maintains unique StorageQuota per institute and initializes category byte counters cleanly', async () => {
    const inst = await Institute.create({
      name: 'Quota Institute',
      slug: `quota-inst-${Date.now()}`,
      settings: { storageQuotaBytes: 50 * 1024 * 1024 },
    });
    const instId = inst._id;
    assert.equal(inst.settings.storageQuotaBytes, 50 * 1024 * 1024);

    const quota = await StorageQuota.create({
      instituteId: instId,
      quotaBytes: 50 * 1024 * 1024,
    });
    assert.equal(quota.usedBytes, 0);
    assert.equal(quota.categoryBytes.study_material, 0);
    assert.equal(quota.categoryBytes.announcement, 0);

    // Duplicate quota record for same institute must fail unique index
    await assert.rejects(
      () => StorageQuota.create({ instituteId: instId, quotaBytes: 100 }),
      (err) => err.code === 11000
    );

    // Tenant scope required on StorageQuota too
    await assert.rejects(() => StorageQuota.findOne({ instituteId: instId }), /TenantScopeError|byTenant/);
  });
});
