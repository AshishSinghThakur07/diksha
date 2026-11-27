// Module 21 / Unit Tests — Sprint 02 Cloudinary Config, Signing, Upload Streams, Deletion, Signed URLs & Failure Handling.

const { test, describe, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const { PassThrough } = require('stream');
const path = require('path');
const { v2: realCloudinary } = require(
  require.resolve('cloudinary', { paths: [path.resolve(__dirname, '../../server/node_modules')] })
);
const { src } = require('../helpers/server');

const cloudinaryConfig = src('config/cloudinary');
const cloudService = src('services/cloudinaryStorage.service');

afterEach(() => {
  cloudService.setCloudinaryClientForTest(null);
});

describe('Module 21 Sprint 02 — Cloudinary Backend Foundation', () => {
  test('validates environment variables and rejects placeholder credentials cleanly without exposing secrets', () => {
    const emptyDiag = cloudinaryConfig.validateCloudinaryEnv({});
    assert.equal(emptyDiag.configured, false);
    assert.deepEqual(emptyDiag.missing, [
      'CLOUDINARY_CLOUD_NAME',
      'CLOUDINARY_API_KEY',
      'CLOUDINARY_API_SECRET',
    ]);

    const placeholderDiag = cloudinaryConfig.validateCloudinaryEnv({
      CLOUDINARY_CLOUD_NAME: 'your-cloudinary-cloud-name',
      CLOUDINARY_API_KEY: 'your-cloudinary-api-key',
      CLOUDINARY_API_SECRET: 'your-cloudinary-api-secret',
    });
    assert.equal(placeholderDiag.configured, false);

    const validEnv = {
      CLOUDINARY_CLOUD_NAME: 'diksha-cloud',
      CLOUDINARY_API_KEY: '1234567890',
      CLOUDINARY_API_SECRET: 'super_secret_key_not_exposed',
    };
    assert.equal(cloudinaryConfig.isCloudinaryConfigured(validEnv), true);
    assert.equal(cloudinaryConfig.validateCloudinaryEnv(validEnv).cloudName, 'diksha-cloud');
    assert.equal(cloudinaryConfig.validateCloudinaryEnv(validEnv).apiSecret, undefined);
  });

  test('generates tenant-scoped folder paths and official SHA-1 Cloudinary upload signatures without leaking apiSecret', () => {
    const folder = cloudService.buildCloudinaryFolder({
      instituteId: 'inst_001/../bad',
      category: 'study_material',
      resourceScope: 'batch-101',
    });
    assert.equal(folder, 'diksha/inst_001____bad/study_material/batch-101');
    assert.equal(cloudService.resolveCloudinaryResourceType('image/png'), 'image');
    assert.equal(cloudService.resolveCloudinaryResourceType('application/pdf'), 'raw');

    const env = {
      CLOUDINARY_CLOUD_NAME: 'diksha-demo',
      CLOUDINARY_API_KEY: '999888777',
      CLOUDINARY_API_SECRET: 'top-secret-test-value',
    };
    const signed = cloudService.generateSignedUploadParams({
      instituteId: '64a100000000000000000001',
      category: 'study_material',
      resourceScope: 'batch-a1',
      originalName: 'Physics Notes.pdf',
      resourceType: 'raw',
      env,
    });

    assert.equal(signed.cloudName, 'diksha-demo');
    assert.equal(signed.apiKey, '999888777');
    assert.equal(signed.apiSecret, undefined);
    assert.equal(signed.api_secret, undefined);
    assert.ok(signed.signature && /^[a-f0-9]{40}$/.test(signed.signature));
    assert.match(signed.folder, /^diksha\/64a100000000000000000001\/study_material\/batch-a1$/);
    assert.match(signed.uploadUrl, /https:\/\/api\.cloudinary\.com\/v1_1\/diksha-demo\/raw\/upload/);
  });

  test('uploads buffers cleanly, classifies provider timeouts/failures, deletes assets safely & issues time-bound signed URLs', async () => {
    const fakeCreds = { cloudName: 'test-cloud', apiKey: '111', apiSecret: 'sec-222' };
    realCloudinary.config({
      cloud_name: fakeCreds.cloudName,
      api_key: fakeCreds.apiKey,
      api_secret: fakeCreds.apiSecret,
      secure: true,
    });

    let lastUploadArgs = null;
    cloudService.setCloudinaryClientForTest({
      __creds: fakeCreds,
      utils: realCloudinary.utils,
      url: realCloudinary.url.bind(realCloudinary),
      api: {
        ping: async () => ({ status: 'ok' }),
      },
      uploader: {
        upload_stream: (opts, cb) => {
          lastUploadArgs = opts;
          const pt = new PassThrough();
          pt.on('finish', () =>
            cb(null, {
              public_id: `${opts.folder}/${opts.public_id}`,
              resource_type: opts.resource_type,
              type: opts.type,
              format: 'pdf',
              version: 1700000001,
              secure_url: `https://res.cloudinary.com/test-cloud/raw/authenticated/${opts.folder}/${opts.public_id}`,
              bytes: 128,
            })
          );
          return pt;
        },
        destroy: async (publicId) => ({ result: publicId.includes('fail') ? 'error' : 'ok' }),
      },
    });

    const ping = await cloudService.checkProviderConnectivity();
    assert.equal(ping.configured, true);
    assert.equal(ping.reachable, true);

    const uploaded = await cloudService.uploadBufferToCloudinary({
      buffer: Buffer.from('%PDF-1.4\nhello world'),
      instituteId: '64a100000000000000000001',
      category: 'announcement',
      resourceScope: 'ann-1',
      originalName: 'notice.pdf',
      mimeType: 'application/pdf',
    });
    assert.equal(lastUploadArgs.resource_type, 'raw');
    assert.equal(lastUploadArgs.type, 'authenticated');
    assert.match(uploaded.publicId, /^diksha\/64a100000000000000000001\/announcement\/ann-1\/notice_/);

    const signedUrl = cloudService.generateSignedDeliveryUrl({
      publicId: uploaded.publicId,
      resourceType: 'raw',
      format: 'pdf',
      deliveryType: 'authenticated',
      expiresInSeconds: 180,
      attachmentFilename: 'notice.pdf',
    });
    assert.match(signedUrl.url, /^https:\/\/api\.cloudinary\.com/);
    assert.ok(signedUrl.expiresAt);

    // Valid delete returns ok; failed remote delete throws STORAGE_DELETE_FAILED / STORAGE_PROVIDER_ERROR rather than lying
    const delOk = await cloudService.deleteAssetFromCloudinary({
      publicId: uploaded.publicId,
      resourceType: 'raw',
    });
    assert.equal(delOk.deleted, true);

    await assert.rejects(
      () => cloudService.deleteAssetFromCloudinary({ publicId: 'diksha/fail-id', resourceType: 'raw' }),
      (err) => err.statusCode === 502 && err.errorCode === 'STORAGE_DELETE_FAILED'
    );

    // Provider upload timeout maps cleanly to 504 STORAGE_TIMEOUT
    cloudService.setCloudinaryClientForTest({
      __creds: fakeCreds,
      uploader: {
        upload_stream: () => new PassThrough(), // never invokes callback -> triggers timeoutMs
      },
    });
    await assert.rejects(
      () =>
        cloudService.uploadBufferToCloudinary({
          buffer: Buffer.from('%PDF-1.4'),
          instituteId: '64a100000000000000000001',
          timeoutMs: 25,
        }),
      (err) => err.statusCode === 504 && err.errorCode === 'STORAGE_TIMEOUT'
    );
  });
});
