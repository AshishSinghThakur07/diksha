// server/src/models/StudyMaterialAccessLog.js
// Tracks recently accessed study materials per authenticated user & institute (Module 23).

const mongoose = require('mongoose');
const tenantScope = require('../utils/schema/tenantScope');

const studyMaterialAccessLogSchema = new mongoose.Schema(
  {
    instituteId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Institute',
      required: [true, 'Institute ID is required'],
      immutable: true,
    },
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'User ID is required'],
      immutable: true,
    },
    materialId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'StudyMaterial',
      required: [true, 'Material ID is required'],
      immutable: true,
    },
    lastAccessedAt: {
      type: Date,
      required: true,
      default: Date.now,
    },
    accessCount: {
      type: Number,
      required: true,
      default: 1,
      min: 1,
    },
  },
  {
    timestamps: true,
    collection: 'study_material_access_logs',
  }
);

studyMaterialAccessLogSchema.index(
  { instituteId: 1, userId: 1, materialId: 1 },
  { unique: true, name: 'idx_sm_access_unique' }
);
studyMaterialAccessLogSchema.index(
  { instituteId: 1, userId: 1, lastAccessedAt: -1 },
  { name: 'idx_sm_access_recent' }
);

studyMaterialAccessLogSchema.plugin(tenantScope);

const StudyMaterialAccessLog = mongoose.model('StudyMaterialAccessLog', studyMaterialAccessLogSchema);

module.exports = StudyMaterialAccessLog;
