// server/src/utils/jwt.js
// JWT token utilities

const jwt = require('jsonwebtoken');

/**
 * Generate JWT token
 * @param {string} userId - MongoDB ObjectId as string
 * @returns {string} Signed JWT
 */
const generateToken = (userId, issuedAtMs = Date.now()) => {
  return jwt.sign({ id: userId, issuedAtMs }, process.env.JWT_SECRET, {
    algorithm: 'HS256',
    expiresIn: '7d',
  });
};

/**
 * Set JWT as HTTP-only cookie
 * @param {object} res - Express response object
 * @param {string} token - JWT string
 */
const setTokenCookie = (res, token) => {
  const cookieOptions = {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    maxAge: 7 * 24 * 60 * 60 * 1000, // 7 days in ms
    path: '/',
  };
  res.cookie('token', token, cookieOptions);
};

/**
 * Clear the token cookie on logout
 * @param {object} res - Express response object
 */
const clearTokenCookie = (res) => {
  res.cookie('token', '', {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    expires: new Date(0),
    path: '/',
  });
};

module.exports = { generateToken, setTokenCookie, clearTokenCookie };
