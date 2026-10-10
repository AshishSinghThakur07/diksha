// server/scripts/reconcile-subscriptions.js
// Persists the lapses that time has already caused (trial ended, billing period ended, grace over, scheduled
// cancellation took effect). Idempotent: run it from a scheduler (e.g. hourly) or by hand.
//
// Access decisions do NOT depend on this job — the effective status is computed on every read — it only keeps the
// stored status, the history and (Sprint 06) the event log truthful.
//
//   node server/scripts/reconcile-subscriptions.js

const path = require('path');
const mongoose = require('mongoose');
const { reconcileSubscriptions } = require('../src/services/subscription.service');

module.exports = { reconcileSubscriptions };

if (require.main === module) {
  require('dotenv').config({ path: path.join(__dirname, '../.env') });
  (async () => {
    if (!process.env.MONGODB_URI) {
      console.error('MONGODB_URI not set. Copy server/.env.example to server/.env');
      process.exit(1);
    }
    await mongoose.connect(process.env.MONGODB_URI);
    const result = await reconcileSubscriptions();
    console.log('[reconcile-subscriptions]', result);
    await mongoose.connection.close();
  })().catch((err) => {
    console.error('[reconcile-subscriptions] failed:', err.message);
    process.exit(1);
  });
}
