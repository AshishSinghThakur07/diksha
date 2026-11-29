// server/src/models/BatchAnalyticsSnapshot.js
// Precomputed, tenant-scoped TTL cache snapshot for Batch Analytics (Module 35).

const mongoose = require('mongoose');
const tenantScope = require('../utils/schema/tenantScope');

const batchAnalyticsSnapshotSchema = new mongoose.Schema(
  {
    instituteId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Institute',
      required: true,
      immutable: true,
    },
    batchId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Batch',
      required: true,
      immutable: true,
    },
    scopeKey: {
      type: String,
      required: true,
      trim: true,
      maxlength: 256,
    },
    payload: {
      type: mongoose.Schema.Types.Mixed,
      required: true,
    },
    computedAt: {
      type: Date,
      required: true,
      default: () => new Date(),
    },
    expiresAt: {
      type: Date,
      required: true,
    },
  },
  {
    timestamps: false,
    collection: 'batch_analytics_snapshots',
  }
);

batchAnalyticsSnapshotSchema.index(
  { instituteId: 1, batchId: 1, scopeKey: 1 },
  { unique: true, name: 'idx_banalytics_unique_scope' }
);
batchAnalyticsSnapshotSchema.index(
  { expiresAt: 1 },
  { expireAfterSeconds: 0, name: 'idx_banalytics_ttl' }
);

batchAnalyticsSnapshotSchema.plugin(tenantScope);

const BatchAnalyticsSnapshot = mongoose.model('BatchAnalyticsSnapshot', batchAnalyticsSnapshotSchema);

module.exports = BatchAnalyticsSnapshot;
