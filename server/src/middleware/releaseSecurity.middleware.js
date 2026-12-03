const { randomUUID } = require('node:crypto');
const AppError = require('../utils/AppError');

const safeMethods = new Set(['GET', 'HEAD', 'OPTIONS']);

function releaseSecurity(req, res, next) {
  req.requestId = randomUUID();
  res.set({
    'X-Request-Id': req.requestId,
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'SAMEORIGIN',
    'Referrer-Policy': 'no-referrer',
    'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
  });
  if (process.env.NODE_ENV === 'production') {
    res.set('Strict-Transport-Security', 'max-age=31536000');
  }
  if (!safeMethods.has(req.method) && !req.get('Origin') && req.get('Sec-Fetch-Site') === 'cross-site') {
    return next(AppError.forbidden());
  }
  next();
}

module.exports = releaseSecurity;
