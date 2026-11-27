// server/src/services/cloudinaryStorage.service.js
// Centralized, tenant-folder-isolated Cloudinary operations: signed direct uploads,
// buffer upload streams with timeouts, authenticated signed delivery URLs, deletions & pings (Module 21).

const crypto = require('crypto');
const path = require('path');
const {
  getConfiguredCloudinary,
  isCloudinaryConfigured: isCloudinaryEnvConfigured,
  readCloudinaryEnv,
  validateCloudinaryEnv,
} = require('../config/cloudinary');
const AppError = require('../utils/AppError');

const DEFAULT_UPLOAD_TIMEOUT_MS = 25000;
const DEFAULT_SIGNED_URL_TTL_SECONDS = 300; // 5 minutes for restricted access URLs

let testClientOverride = null;

const setCloudinaryClientForTest = (client) => {
  testClientOverride = client || null;
};

const isCloudinaryConfigured = (env = process.env) =>
  Boolean(testClientOverride || isCloudinaryEnvConfigured(env));

const resolveClient = (env = process.env) => {
  if (testClientOverride) return testClientOverride;
  return getConfiguredCloudinary(env);
};

const assertConfigured = (env = process.env) => {
  const client = resolveClient(env);
  if (!client) {
    throw new AppError(503, 'Cloud file storage is not configured on this server.', {
      code: 'STORAGE_PROVIDER_UNCONFIGURED',
    });
  }
  return client;
};

const sanitizeSegment = (value = 'general') =>
  String(value || 'general')
    .replace(/[^a-zA-Z0-9_-]/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 64) || 'general';

const buildCloudinaryFolder = ({ instituteId, category = 'general_document', resourceScope = 'shared' }) =>
  `diksha/${sanitizeSegment(String(instituteId))}/${sanitizeSegment(category)}/${sanitizeSegment(resourceScope)}`;

const buildCloudinaryPublicId = ({ originalName = 'file' }) => {
  const base = path
    .basename(String(originalName || 'file'), path.extname(String(originalName || '')))
    .replace(/[^a-zA-Z0-9_-]/g, '_')
    .replace(/_+/g, '_')
    .slice(0, 48) || 'asset';
  const suffix = crypto.randomBytes(6).toString('hex');
  return `${base}_${Date.now()}_${suffix}`;
};

const resolveCloudinaryResourceType = (mimeType = '') => {
  const m = String(mimeType || '').toLowerCase();
  if (m.startsWith('image/')) return 'image';
  return 'raw';
};

const mapProviderError = (err, fallbackMessage = 'Cloud storage operation failed.') => {
  if (err instanceof AppError) return err;
  const httpCode = Number(err?.http_code || err?.statusCode || 0);
  const rawMsg = String(err?.message || '').toLowerCase();

  if (rawMsg.includes('timeout') || rawMsg.includes('etimedout') || err?.code === 'ETIMEDOUT' || httpCode === 499 || httpCode === 504) {
    return new AppError(504, 'File storage request timed out. Please try again.', {
      code: 'STORAGE_TIMEOUT',
    });
  }
  if (rawMsg.includes('file size too large') || httpCode === 413) {
    return new AppError(413, 'File exceeds provider maximum allowed upload size.', {
      code: 'FILE_TOO_LARGE',
    });
  }
  return new AppError(502, fallbackMessage, {
    code: 'STORAGE_PROVIDER_ERROR',
  });
};

const generateSignedUploadParams = ({
  instituteId,
  category = 'general_document',
  resourceScope = 'shared',
  originalName = 'upload',
  resourceType = 'raw',
  deliveryType = 'authenticated',
  ttlSeconds = DEFAULT_SIGNED_URL_TTL_SECONDS,
  env = process.env,
}) => {
  const client = assertConfigured(env);
  const { cloudName, apiKey, apiSecret } = testClientOverride?.__creds || readCloudinaryEnv(env);
  const timestamp = Math.floor(Date.now() / 1000);
  const folder = buildCloudinaryFolder({ instituteId, category, resourceScope });
  const publicId = buildCloudinaryPublicId({ originalName });

  const paramsToSign = {
    folder,
    public_id: publicId,
    timestamp,
    type: deliveryType,
  };

  const signature = client.utils.api_sign_request(paramsToSign, apiSecret);

  return {
    cloudName,
    apiKey,
    timestamp,
    signature,
    folder,
    publicId,
    fullPublicId: `${folder}/${publicId}`,
    resourceType,
    type: deliveryType,
    uploadUrl: `https://api.cloudinary.com/v1_1/${encodeURIComponent(cloudName)}/${encodeURIComponent(resourceType)}/upload`,
    expiresAt: new Date((timestamp + Math.min(900, Math.max(60, ttlSeconds))) * 1000).toISOString(),
  };
};

const uploadBufferToCloudinary = async ({
  buffer,
  instituteId,
  category = 'general_document',
  resourceScope = 'shared',
  originalName = 'file',
  mimeType = 'application/octet-stream',
  deliveryType = 'authenticated',
  timeoutMs = DEFAULT_UPLOAD_TIMEOUT_MS,
  env = process.env,
}) => {
  if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
    throw AppError.badRequest('Empty file buffer cannot be uploaded.', { code: 'ATTACHMENT_MISSING' });
  }

  const client = assertConfigured(env);
  const folder = buildCloudinaryFolder({ instituteId, category, resourceScope });
  const publicId = buildCloudinaryPublicId({ originalName });
  const resourceType = resolveCloudinaryResourceType(mimeType);

  return new Promise((resolve, reject) => {
    let settled = false;
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      reject(
        new AppError(504, 'File upload timed out while communicating with cloud storage.', {
          code: 'STORAGE_TIMEOUT',
        })
      );
    }, timeoutMs);

    const stream = client.uploader.upload_stream(
      {
        folder,
        public_id: publicId,
        resource_type: resourceType,
        type: deliveryType,
        use_filename: false,
        overwrite: false,
      },
      (err, result) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        if (err) {
          reject(mapProviderError(err, 'Cloud storage upload failed.'));
          return;
        }
        if (!result || !result.public_id) {
          reject(new AppError(502, 'Storage provider returned incomplete upload metadata.', { code: 'STORAGE_PROVIDER_ERROR' }));
          return;
        }
        resolve({
          publicId: result.public_id,
          resourceType: result.resource_type || resourceType,
          format: result.format || path.extname(originalName).replace('.', '').toLowerCase(),
          version: result.version || null,
          secureUrl: result.secure_url || '',
          bytes: Number(result.bytes || buffer.length),
          deliveryType: result.type || deliveryType,
        });
      }
    );

    stream.on('error', (streamErr) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      reject(mapProviderError(streamErr, 'Cloud storage stream failed.'));
    });

    stream.end(buffer);
  });
};

const deleteAssetFromCloudinary = async ({
  publicId,
  resourceType = 'raw',
  deliveryType = 'authenticated',
  env = process.env,
}) => {
  if (!publicId) {
    throw AppError.badRequest('Asset public ID is required for deletion.', { code: 'INVALID_ASSET_REFERENCE' });
  }
  const client = assertConfigured(env);

  try {
    const res = await client.uploader.destroy(publicId, {
      resource_type: resourceType,
      type: deliveryType,
      invalidate: true,
    });
    const outcome = String(res?.result || '').toLowerCase();
    if (outcome === 'ok' || outcome === 'not found') {
      return { deleted: true, result: outcome };
    }
    throw new AppError(502, `Cloud storage returned unexpected delete outcome "${outcome || 'unknown'}".`, {
      code: 'STORAGE_DELETE_FAILED',
    });
  } catch (err) {
    throw mapProviderError(err, 'Failed to delete asset from cloud storage.');
  }
};

const generateSignedDeliveryUrl = ({
  publicId,
  resourceType = 'raw',
  format = '',
  deliveryType = 'authenticated',
  expiresInSeconds = DEFAULT_SIGNED_URL_TTL_SECONDS,
  attachmentFilename = null,
  env = process.env,
}) => {
  const client = assertConfigured(env);
  const clampedTtl = Math.min(900, Math.max(30, Number(expiresInSeconds) || DEFAULT_SIGNED_URL_TTL_SECONDS));
  const expiresAtUnix = Math.floor(Date.now() / 1000) + clampedTtl;

  if (deliveryType === 'upload') {
    const url = client.url(publicId, {
      resource_type: resourceType,
      type: 'upload',
      secure: true,
    });
    return { url, expiresAt: null };
  }

  // Signed time-limited private delivery for authenticated restricted assets
  if (attachmentFilename) {
    const url = client.utils.private_download_url(publicId, format || undefined, {
      resource_type: resourceType,
      type: deliveryType,
      expires_at: expiresAtUnix,
      attachment: true,
    });
    return { url, expiresAt: new Date(expiresAtUnix * 1000).toISOString() };
  }

  const url = client.url(publicId, {
    resource_type: resourceType,
    type: deliveryType,
    sign_url: true,
    secure: true,
    expires_at: expiresAtUnix,
  });
  return { url, expiresAt: new Date(expiresAtUnix * 1000).toISOString() };
};

const checkProviderConnectivity = async (env = process.env) => {
  const diag = validateCloudinaryEnv(env);
  if (!diag.configured && !testClientOverride) {
    return {
      provider: 'cloudinary',
      configured: false,
      reachable: false,
      missingEnv: diag.missing,
    };
  }
  const client = resolveClient(env);
  try {
    const ping = await client.api.ping();
    return {
      provider: 'cloudinary',
      configured: true,
      reachable: ping?.status === 'ok',
      cloudName: diag.cloudName || 'configured',
    };
  } catch (err) {
    return {
      provider: 'cloudinary',
      configured: true,
      reachable: false,
      error: mapProviderError(err).message,
    };
  }
};

module.exports = {
  DEFAULT_UPLOAD_TIMEOUT_MS,
  DEFAULT_SIGNED_URL_TTL_SECONDS,
  isCloudinaryConfigured,
  validateCloudinaryEnv,
  buildCloudinaryFolder,
  buildCloudinaryPublicId,
  resolveCloudinaryResourceType,
  generateSignedUploadParams,
  uploadBufferToCloudinary,
  deleteAssetFromCloudinary,
  generateSignedDeliveryUrl,
  checkProviderConnectivity,
  setCloudinaryClientForTest,
};
