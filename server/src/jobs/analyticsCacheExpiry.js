const INTERVAL_MS = 60_000;

async function expireAnalyticsCache(pool) {
  for (const table of ['student_analytics_snapshots', 'batch_analytics_snapshots']) {
    await pool.query(
      `WITH expired AS (
         SELECT id FROM ${table} WHERE expires_at <= now()
         ORDER BY expires_at LIMIT 1000 FOR UPDATE SKIP LOCKED
       )
       DELETE FROM ${table} cache USING expired WHERE cache.id = expired.id`,
    );
  }
}

function startAnalyticsCacheExpiry(pool) {
  let timer;
  let stopped = false;
  async function sweep() {
    try {
      await expireAnalyticsCache(pool);
    } catch (error) {
      console.error('[Analytics] Cache expiry failed:', error.message);
    } finally {
      if (!stopped) timer = setTimeout(sweep, INTERVAL_MS).unref();
    }
  }
  timer = setTimeout(sweep, INTERVAL_MS).unref();
  return () => {
    stopped = true;
    clearTimeout(timer);
  };
}

module.exports = { expireAnalyticsCache, startAnalyticsCacheExpiry };
