const { createHmac } = require('node:crypto');
const mongoose = require('mongoose');
const AppError = require('../utils/AppError');

const windowSeconds = 15 * 60;
const accountLimit = 12;
const addressLimit = 60;

function rateLimitAuth(action, { account = true } = {}) {
  return async (req, res, next) => {
    try {
      const scoped = req.customDomain?.instituteId || '';
      const hash = (kind, value) => createHmac('sha256', process.env.JWT_SECRET)
        .update(JSON.stringify([action, kind, kind === 'account' ? scoped : '', value])).digest('hex');
      const limits = new Map([[hash('address', req.ip || 'unknown'), addressLimit]]);
      if (account && typeof req.body?.email === 'string') {
        limits.set(hash('account', req.body.email.trim().toLowerCase().slice(0, 254)), accountLimit);
      }
      const { rows } = await mongoose.connection.pool.query(`INSERT INTO auth_rate_limits AS current
        (bucket_key, request_count, expires_at) SELECT key, 1, now() + $2 * interval '1 second'
        FROM unnest($1::text[]) AS keys(key) ORDER BY key
        ON CONFLICT (bucket_key) DO UPDATE SET
          request_count = CASE WHEN current.expires_at <= now() THEN 1 ELSE least(current.request_count + 1, 10000) END,
          expires_at = CASE WHEN current.expires_at <= now() THEN EXCLUDED.expires_at ELSE current.expires_at END
        RETURNING bucket_key, request_count, expires_at`, [[...limits.keys()], windowSeconds]);
      const blocked = rows.filter((row) => row.request_count > limits.get(row.bucket_key));
      if (!blocked.length) return next();
      const delay = Math.max(1, ...blocked.map((row) => Math.ceil((new Date(row.expires_at).getTime() - Date.now()) / 1000)));
      res.set('Retry-After', String(delay));
      next(new AppError(429, 'Too many requests. Wait before trying again.', { code: 'RATE_LIMITED' }));
    } catch (error) { next(error); }
  };
}

module.exports = { rateLimitAuth };
