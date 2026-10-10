// server/src/utils/crypto.js
// Cryptographic utilities for password reset tokens
//
// A reset token is 256 bits of CSPRNG output, so it cannot be guessed and does not need a slow
// password hash. Only its SHA-256 digest is stored, and the user is looked up BY that digest
// (indexed, O(1)). The previous design stored a bcrypt hash, which made the owner impossible to
// find without loading every pending user and bcrypt-comparing in a loop (slow + a DoS vector).

const crypto = require('crypto');

/**
 * Deterministic digest of a raw reset token — the value stored in `User.passwordResetToken`.
 * @param {string} rawToken
 * @returns {string} hex SHA-256
 */
const hashResetToken = (rawToken) =>
  crypto.createHash('sha256').update(String(rawToken)).digest('hex');

/**
 * Generate a secure random reset token.
 * Returns the raw token (sent to the user, never stored) and its digest (stored in the DB).
 */
const generateResetToken = () => {
  const rawToken = crypto.randomBytes(32).toString('hex');
  return { rawToken, hashedToken: hashResetToken(rawToken) };
};

module.exports = { generateResetToken, hashResetToken };
