// server/src/config/cloudinary.js
// Backend-only Cloudinary configuration & environment validation (Module 21).
// API secrets stay strictly on the server and are never exposed to client responses or logs.

const { v2: cloudinary } = require('cloudinary');

const PLACEHOLDER_VALUES = new Set([
  '',
  'your-cloudinary-cloud-name',
  'your-cloudinary-api-key',
  'your-cloudinary-api-secret',
]);

const readCloudinaryEnv = (env = process.env) => {
  const cloudName = String(env.CLOUDINARY_CLOUD_NAME || '').trim();
  const apiKey = String(env.CLOUDINARY_API_KEY || '').trim();
  const apiSecret = String(env.CLOUDINARY_API_SECRET || '').trim();
  return { cloudName, apiKey, apiSecret };
};

const isCloudinaryConfigured = (env = process.env) => {
  const { cloudName, apiKey, apiSecret } = readCloudinaryEnv(env);
  if (
    PLACEHOLDER_VALUES.has(cloudName) ||
    PLACEHOLDER_VALUES.has(apiKey) ||
    PLACEHOLDER_VALUES.has(apiSecret)
  ) {
    return false;
  }
  return Boolean(cloudName && apiKey && apiSecret);
};

const validateCloudinaryEnv = (env = process.env) => {
  const { cloudName, apiKey, apiSecret } = readCloudinaryEnv(env);
  const missing = [];
  if (PLACEHOLDER_VALUES.has(cloudName)) missing.push('CLOUDINARY_CLOUD_NAME');
  if (PLACEHOLDER_VALUES.has(apiKey)) missing.push('CLOUDINARY_API_KEY');
  if (PLACEHOLDER_VALUES.has(apiSecret)) missing.push('CLOUDINARY_API_SECRET');

  return {
    configured: missing.length === 0,
    missing,
    cloudName: PLACEHOLDER_VALUES.has(cloudName) ? null : cloudName,
  };
};

const getConfiguredCloudinary = (env = process.env) => {
  const { cloudName, apiKey, apiSecret } = readCloudinaryEnv(env);
  if (!isCloudinaryConfigured(env)) {
    return null;
  }
  cloudinary.config({
    cloud_name: cloudName,
    api_key: apiKey,
    api_secret: apiSecret,
    secure: true,
  });
  return cloudinary;
};

module.exports = {
  readCloudinaryEnv,
  isCloudinaryConfigured,
  validateCloudinaryEnv,
  getConfiguredCloudinary,
};
