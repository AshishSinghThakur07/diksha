const mongoose = require('mongoose');
const { toCanonicalRole, ROLES } = require('../../authorization/roles');

const features = {
  '/api/timetables': 'classes',
  '/api/assessments': 'assessments',
  '/api/study-materials': 'learning',
  '/api/fees': 'fees',
};

function recordUsage(req, res, next) {
  const feature = features[req.baseUrl];
  if (feature && req.method === 'GET') {
    res.once('finish', () => {
      if (res.statusCode >= 300 || !req.user || toCanonicalRole(req.user.role) === ROLES.SUPER_ADMIN) return;
      mongoose.connection.pool.query(`WITH policy AS (
        SELECT collect_usage FROM platform_configuration WHERE singleton FOR SHARE
      ) INSERT INTO platform_usage_daily (usage_date, institute_id, feature)
      SELECT (now() AT TIME ZONE 'UTC')::date, $1, $2 FROM policy WHERE collect_usage
      ON CONFLICT DO NOTHING`, [String(req.user.instituteId), feature]).catch((error) => {
        console.error('[platform usage] Daily rollup unavailable', error.code || error.name);
      });
    });
  }
  next();
}

function startUsageRetention() {
  const prune = () => mongoose.connection.pool.query(
    "DELETE FROM platform_usage_daily WHERE usage_date < (now() AT TIME ZONE 'UTC')::date - 89"
  ).catch((error) => console.error('[platform usage] Retention cleanup unavailable', error.code || error.name));
  prune();
  const timer = setInterval(prune, 60 * 60 * 1000);
  timer.unref();
  return () => clearInterval(timer);
}

module.exports = { recordUsage, startUsageRetention };
