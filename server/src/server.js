// server/src/server.js
// HTTP server entry point

require('dotenv').config();

const app = require('./app');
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

const PORT = process.env.PORT || 5000;
const NODE_ENV = process.env.NODE_ENV || 'development';

const startServer = async () => {
  try {
    // 1. Connect to PostgreSQL and apply the schema
    const connection = await connectDB();
    const stopAnalyticsCacheExpiry = startAnalyticsCacheExpiry(connection.pool);
    const stopDomainChecks = startDomainChecks();
    const stopUsageRetention = startUsageRetention();

    // 2. Start idempotent scheduled announcement, study material, assignment, assessment, attempt-expiry & evaluation workers
    startAnnouncementScheduler();
    startStudyMaterialScheduler();
    startAssignmentScheduler();
    startAssessmentScheduler();
    startAttemptExpiryScheduler();
    startEvaluationScheduler();
    startFeeLateFeeScheduler();
    initNotificationHooks();

    // 3. Start HTTP server
    const server = app.listen(PORT, () => {
      console.log('');
      console.log('========================================');
      console.log('  DIKSHA API Server');
      console.log('========================================');
      console.log(`  Environment : ${NODE_ENV}`);
      console.log(`  Port        : ${PORT}`);
      console.log(`  URL         : http://localhost:${PORT}`);
      console.log(`  Health      : http://localhost:${PORT}/api/health`);
      console.log('========================================');
      console.log('');
    });

    // 4. Graceful shutdown handlers
    const shutdown = async (signal) => {
      console.log(`\n[Server] ${signal} received — shutting down gracefully...`);
      stopAnalyticsCacheExpiry();
      stopDomainChecks();
      stopUsageRetention();
      stopAnnouncementScheduler();
      stopStudyMaterialScheduler();
      stopAssignmentScheduler();
      stopAssessmentScheduler();
      stopAttemptExpiryScheduler();
      stopEvaluationScheduler();
      stopFeeLateFeeScheduler();
      server.close(async () => {
        await disconnectDB();
        console.log('[Server] HTTP server closed.');
        process.exit(0);
      });
    };

    process.on('SIGTERM', () => shutdown('SIGTERM'));
    process.on('SIGINT',  () => shutdown('SIGINT'));

  } catch (error) {
    console.error('[Server] Failed to start:', error.message);
    process.exit(1);
  }
};

startServer();
