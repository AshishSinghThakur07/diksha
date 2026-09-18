// server/src/utils/crypto.js
// Cryptographic utilities for password reset tokens

const crypto = require('crypto');
const bcrypt = require('bcryptjs');

/**
 * Generate a secure random reset token
 * Returns the raw token (to send to user) and the hashed version (to store in DB)
 */
const generateResetToken = async () => {
  const rawToken = crypto.randomBytes(32).toString('hex');
  const hashedToken = await bcrypt.hash(rawToken, 10);
  return { rawToken, hashedToken };
};

/**
 * Verify a raw token against its hashed version
 */
const verifyResetToken = async (rawToken, hashedToken) => {
  return bcrypt.compare(rawToken, hashedToken);
};

module.exports = { generateResetToken, verifyResetToken };
