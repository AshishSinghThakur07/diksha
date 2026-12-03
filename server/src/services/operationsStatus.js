const mongoose = require('mongoose');
const noStore = require('../middleware/noStore');
const { event } = require('../utils/operationalLog');

let draining = false;
const started = Date.now();
const totals = { completed: 0, failed: 0, limited: 0, inFlight: 0 };

function track(_req, res, next) {
  totals.inFlight += 1;
  res.once('finish', () => {
    totals.completed += 1;
    if (res.statusCode >= 500) totals.failed += 1;
    if (res.statusCode === 429) totals.limited += 1;
  });
  res.once('close', () => { totals.inFlight -= 1; });
  next();
}

function startDrain() { draining = true; }

function live(req, res) {
  noStore(req, res, () => {});
  res.json({ success: true });
}

async function ready(req, res) {
  noStore(req, res, () => {});
  try {
    if (draining || mongoose.connection.readyState !== 1) return res.status(503).json({ success: false });
    await mongoose.connection.pool.query({ text: 'SELECT 1', query_timeout: 2000 });
    res.json({ success: true });
  } catch {
    res.status(503).json({ success: false });
  }
}

function metrics() {
  const pool = mongoose.connection.connectionPool;
  return {
    uptimeSeconds: Math.floor((Date.now() - started) / 1000),
    draining,
    requests: { ...totals },
    postgres: { total: pool?.totalCount || 0, idle: pool?.idleCount || 0, waiting: pool?.waitingCount || 0 },
  };
}

function startAuthThrottleRetention() {
  const prune = () => mongoose.connection.pool.query(`DELETE FROM auth_rate_limits WHERE bucket_key IN (
    SELECT bucket_key FROM auth_rate_limits WHERE expires_at <= now() ORDER BY expires_at LIMIT 50000
  )`);
  const timer = setInterval(() => prune().catch((error) => {
    event('warn', 'auth.throttle_cleanup_failed', { code: error.code || 'UNKNOWN' });
  }), 15 * 60 * 1000);
  timer.unref();
  return () => clearInterval(timer);
}

module.exports = { track, startDrain, live, ready, metrics, startAuthThrottleRetention };
