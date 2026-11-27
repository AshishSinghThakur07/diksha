// server/src/models/StorageQuota.js
// Concurrency-safe per-institute storage quota & category usage tracking (Module 21).

const mongoose = require('mongoose');
const tenantScope = require('../utils/schema/tenantScope');
const { FILE_CATEGORIES } = require('./File');

const DEFAULT_QUOTA_MB = 100;

const buildCategoryBytesFields = () => {
  const fields = {};
  for (const cat of FILE_CATEGORIES) {
    fields[cat] = { type: Number, required: true, default: 0, min: 0 };
  }
  return fields;
};

const storageQuotaSchema = new mongoose.Schema(
  {
    instituteId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Institute',
      required: true,
      immutable: true,
    },
    quotaBytes: {
      type: Number,
      required: true,
      default: DEFAULT_QUOTA_MB * 1024 * 1024,
      min: 0,
    },
    usedBytes: {
      type: Number,
      required: true,
      default: 0,
      min: 0,
    },
    softDeletedBytes: {
      type: Number,
      required: true,
      default: 0,
      min: 0,
    },
    activeFileCount: {
      type: Number,
      required: true,
      default: 0,
      min: 0,
    },
    softDeletedFileCount: {
      type: Number,
      required: true,
      default: 0,
      min: 0,
    },
    categoryBytes: {
      type: new mongoose.Schema(buildCategoryBytesFields(), { _id: false }),
      default: () => ({}),
    },
    lastReconciledAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
    collection: 'storage_quotas',
  }
);

storageQuotaSchema.index(
  { instituteId: 1 },
  { unique: true, name: 'idx_quota_inst_unique' }
);

storageQuotaSchema.plugin(tenantScope);

const StorageQuota = mongoose.model('StorageQuota', storageQuotaSchema);

module.exports = StorageQuota;
module.exports.DEFAULT_QUOTA_MB = DEFAULT_QUOTA_MB;
