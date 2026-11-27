// server/src/models/CommunityReaction.js
// Scalable user reactions collection for posts & comments (Module 20).
// Separate collection with unique compound constraint avoids unbounded embedded reaction arrays.

const mongoose = require('mongoose');
const tenantScope = require('../utils/schema/tenantScope');
const { REACTION_TYPES } = require('./CommunityPost');

const REACTION_TARGET_TYPES = Object.freeze(['post', 'comment']);

const communityReactionSchema = new mongoose.Schema(
  {
    instituteId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Institute',
      required: true,
      immutable: true,
    },
    communityId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Community',
      required: true,
      immutable: true,
    },
    batchId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Batch',
      required: true,
      immutable: true,
    },
    targetType: {
      type: String,
      enum: REACTION_TARGET_TYPES,
      required: true,
      immutable: true,
    },
    targetId: {
      type: mongoose.Schema.Types.ObjectId,
      required: true,
      immutable: true,
    },
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      immutable: true,
    },
    reactionType: {
      type: String,
      enum: REACTION_TYPES,
      required: true,
    },
  },
  {
    timestamps: true,
    collection: 'community_reactions',
  }
);

communityReactionSchema.index(
  { instituteId: 1, targetType: 1, targetId: 1, userId: 1 },
  { unique: true, name: 'idx_comm_reaction_unique' }
);
communityReactionSchema.index(
  { instituteId: 1, targetType: 1, targetId: 1, reactionType: 1 },
  { name: 'idx_comm_reaction_counts' }
);

communityReactionSchema.plugin(tenantScope);

const CommunityReaction = mongoose.model('CommunityReaction', communityReactionSchema);

module.exports = CommunityReaction;
module.exports.REACTION_TARGET_TYPES = REACTION_TARGET_TYPES;
module.exports.REACTION_TYPES = REACTION_TYPES;
