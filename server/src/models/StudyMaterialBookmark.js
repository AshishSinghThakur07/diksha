// server/src/models/StudyMaterialBookmark.js
// User-scoped, tenant-isolated study material bookmarks (Module 23).

const mongoose = require('mongoose');
const tenantScope = require('../utils/schema/tenantScope');

const studyMaterialBookmarkSchema = new mongoose.Schema(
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
  },
  {
    timestamps: true,
    collection: 'study_material_bookmarks',
  }
);

studyMaterialBookmarkSchema.index(
  { instituteId: 1, userId: 1, materialId: 1 },
  { unique: true, name: 'idx_sm_bookmark_unique' }
);
studyMaterialBookmarkSchema.index(
  { instituteId: 1, userId: 1, createdAt: -1 },
  { name: 'idx_sm_bookmark_user_recent' }
);

studyMaterialBookmarkSchema.plugin(tenantScope);

const StudyMaterialBookmark = mongoose.model('StudyMaterialBookmark', studyMaterialBookmarkSchema);

module.exports = StudyMaterialBookmark;
