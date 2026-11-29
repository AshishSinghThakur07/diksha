// server/src/models/StudentAnalyticsSnapshot.js
// Precomputed, tenant-scoped TTL cache snapshot for Student Performance Analytics (Module 34).

const mongoose = require('mongoose');
const tenantScope = require('../utils/schema/tenantScope');

const studentAnalyticsSnapshotSchema = new mongoose.Schema(
  {
    instituteId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Institute',
      required: true,
      immutable: true,
    },
    studentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Student',
      required: true,
      immutable: true,
    },
    scopeKey: {
      type: String,
      required: true,
      trim: true,
      maxlength: 200,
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
    collection: 'student_analytics_snapshots',
  }
);

studentAnalyticsSnapshotSchema.index(
  { instituteId: 1, studentId: 1, scopeKey: 1 },
  { unique: true, name: 'idx_sanalytics_unique_scope' }
);
studentAnalyticsSnapshotSchema.index(
  { expiresAt: 1 },
  { expireAfterSeconds: 0, name: 'idx_sanalytics_ttl' }
);

studentAnalyticsSnapshotSchema.plugin(tenantScope);

const StudentAnalyticsSnapshot = mongoose.model('StudentAnalyticsSnapshot', studentAnalyticsSnapshotSchema);

module.exports = StudentAnalyticsSnapshot;
