const mongoose = require('mongoose');
const { logEvent } = require('./audit');

async function readConfiguration() {
  const { rows: [row] } = await mongoose.connection.pool.query(
    'SELECT domain_challenge_hours AS "domainChallengeHours", collect_usage AS "collectUsage" FROM platform_configuration');
  return row || { domainChallengeHours: 72, collectUsage: false };
}

function writeConfiguration(instituteId, actor, { domainChallengeHours, collectUsage, reason }) {
  return mongoose.connection.runTransaction(async (client) => {
    await client.query('SELECT singleton FROM platform_configuration FOR UPDATE');
    const previous = await readConfiguration();
    const { rows: [configuration] } = await client.query(`INSERT INTO platform_configuration (singleton, domain_challenge_hours, collect_usage)
      VALUES (true, $1, $2) ON CONFLICT (singleton) DO UPDATE SET domain_challenge_hours = EXCLUDED.domain_challenge_hours,
      collect_usage = EXCLUDED.collect_usage RETURNING domain_challenge_hours AS "domainChallengeHours", collect_usage AS "collectUsage"`,
    [domainChallengeHours, collectUsage]);
    if (previous.domainChallengeHours !== domainChallengeHours || previous.collectUsage !== collectUsage) {
      await logEvent(client, instituteId, actor, 'platform.configuration_updated', { previous, configuration, reason });
    }
    if (!collectUsage) await client.query('DELETE FROM platform_usage_daily');
    return configuration;
  });
}

module.exports = { readConfiguration, writeConfiguration };
