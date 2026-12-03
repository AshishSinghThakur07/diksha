// server/src/server.js
// HTTP server entry point

require('dotenv').config();

const { startAnalyticsCacheExpiry } = require('./jobs/analyticsCacheExpiry');
const { startDomainChecks } = require('./services/platform/domains');
const { startUsageRetention } = require('./services/platform/usage');
const { connectDB, disconnectDB } = require('./config/database');
const { startAnnouncementScheduler, stopAnnouncementScheduler } = require('./jobs/announcementScheduler');
const { startStudyMaterialScheduler, stopStudyMaterialScheduler } = require('./jobs/studyMaterialScheduler');
const { startAssignmentScheduler, stopAssignmentScheduler } = require('./jobs/assignmentScheduler');
const { startAssessmentScheduler, stopAssessmentScheduler } = require('./jobs/assessmentScheduler');
const { startAttemptExpiryScheduler, stopAttemptExpiryScheduler } = require('./jobs/attemptExpiryScheduler');
const { startEvaluationScheduler, stopEvaluationScheduler } = require('./jobs/evaluationScheduler');
const { startFeeLateFeeScheduler, stopFeeLateFeeScheduler } = require('./jobs/feeLateFeeScheduler');
const { initNotificationHooks } = require('./services/notificationDispatcher.service');

const { startAuthThrottleRetention, startDrain } = require('./services/operationsStatus');
const { validateRuntime } = require('./config/runtime');
const { event } = require('./utils/operationalLog');

const schedulers = [
  [startAnnouncementScheduler, stopAnnouncementScheduler],
  [startStudyMaterialScheduler, stopStudyMaterialScheduler],
  [startAssignmentScheduler, stopAssignmentScheduler],
  [startAssessmentScheduler, stopAssessmentScheduler],
  [startAttemptExpiryScheduler, stopAttemptExpiryScheduler],
  [startEvaluationScheduler, stopEvaluationScheduler],
  [startFeeLateFeeScheduler, stopFeeLateFeeScheduler],
];

async function startServer() {
  const config = validateRuntime();
  const app = require('./app');
  const connection = await connectDB();
  const stopWorkers = [];
  if (process.env.DIKSHA_WORKERS !== 'false') {
    for (const [start, stop] of schedulers) {
      start();
      stopWorkers.push(stop);
    }
    stopWorkers.push(startAnalyticsCacheExpiry(connection.pool), startDomainChecks(), startUsageRetention(), startAuthThrottleRetention());
  }
  initNotificationHooks();

  const server = app.listen(config.port, () => event('info', 'server.listening', { port: config.port, environment: config.environment }));
  server.headersTimeout = 15000;
  server.requestTimeout = 120000;
  let stopping = false;
  const shutdown = (signal, exitCode = 0) => {
    if (stopping) return;
    stopping = true;
    startDrain();
    event('info', 'server.draining', { signal });
    for (const stop of stopWorkers) stop?.();
    const deadline = setTimeout(() => {
      event('error', 'server.shutdown_timeout');
      server.closeAllConnections();
      process.exit(1);
    }, 25000);
    deadline.unref();
    server.close(async () => {
      try {
        await disconnectDB();
        clearTimeout(deadline);
        event('info', 'server.stopped');
        process.exitCode = exitCode;
      } catch {
        clearTimeout(deadline);
        event('error', 'server.database_shutdown_failed');
        process.exit(1);
      }
    });
    server.closeIdleConnections();
  };

  process.once('SIGTERM', () => shutdown('SIGTERM'));
  process.once('SIGINT', () => shutdown('SIGINT'));
  server.on('error', (error) => {
    event('error', 'server.listen_failed', { code: error.code || 'UNKNOWN' });
    shutdown('listen_error', 1);
  });
}

startServer().catch((error) => {
  event('error', 'server.start_failed', { code: error.code || 'INVALID_STARTUP_CONFIGURATION' });
  process.exit(1);
});
