// server/src/services/communityReaction.service.js
// Atomic, concurrency-safe reaction upserts, switches & removals for posts/comments (Module 20).

const Community = require('../models/Community');
const CommunityComment = require('../models/CommunityComment');
const CommunityPost = require('../models/CommunityPost');
const CommunityReaction = require('../models/CommunityReaction');
const { COMMUNITY_STATUS } = Community;
const { COMMENT_STATUS } = CommunityComment;
const { POST_STATUS } = CommunityPost;
const { PERMISSIONS } = require('../authorization/permissions');
const AppError = require('../utils/AppError');
const { resolveCommunityAccess } = require('./communityMembership.service');
const {
  parse,
  reactionUpsertSchema,
  reactionDeleteQuerySchema,
} = require('../validators/community.validator');

const resolveReactionTarget = async ({ instituteId, communityId, targetType, targetId }) => {
  if (targetType === 'post') {
    const post = await CommunityPost.findOne({ _id: targetId, communityId, status: POST_STATUS.ACTIVE })
      .byTenant(instituteId)
      .select('_id reactionCounts')
      .lean();
    if (!post) throw AppError.notFound('Post not found.');
    return { Model: CommunityPost, doc: post };
  }

  const comment = await CommunityComment.findOne({ _id: targetId, communityId, status: COMMENT_STATUS.ACTIVE })
    .byTenant(instituteId)
    .select('_id reactionCounts')
    .lean();
  if (!comment) throw AppError.notFound('Comment not found.');
  return { Model: CommunityComment, doc: comment };
};

const readFreshReactionCounts = async ({ instituteId, Model, targetId }) => {
  const fresh = await Model.findOne({ _id: targetId }).byTenant(instituteId).select('reactionCounts').lean();
  return {
    like: Math.max(0, Number(fresh?.reactionCounts?.like || 0)),
    helpful: Math.max(0, Number(fresh?.reactionCounts?.helpful || 0)),
    celebrate: Math.max(0, Number(fresh?.reactionCounts?.celebrate || 0)),
  };
};

const applyReactionSwitch = async ({ instituteId, Model, baseFilter, targetId, nextReaction }) => {
  // new: false returns previous reaction atomically so exactly one transition decrements old and increments new
  const previous = await CommunityReaction.findOneAndUpdate(
    baseFilter,
    { $set: { reactionType: nextReaction } },
    { new: false }
  )
    .byTenant(instituteId)
    .select('reactionType')
    .lean();

  if (previous && previous.reactionType !== nextReaction) {
    await Model.updateOne(
      { _id: targetId },
      {
        $inc: {
          [`reactionCounts.${previous.reactionType}`]: -1,
          [`reactionCounts.${nextReaction}`]: 1,
        },
      },
      { timestamps: false }
    ).byTenant(instituteId);
  }
  return Boolean(previous);
};

const upsertReaction = async (access, communityId, rawBody) => {
  const { community, capabilities } = await resolveCommunityAccess(access, communityId, PERMISSIONS.COMMUNITY_REACT);
  const input = parse(reactionUpsertSchema, rawBody);

  if (community.status !== COMMUNITY_STATUS.ACTIVE) {
    throw AppError.conflict('Reactions are disabled because this community is locked or inactive.', {
      code: community.status === COMMUNITY_STATUS.LOCKED ? 'COMMUNITY_LOCKED' : 'COMMUNITY_INACTIVE',
    });
  }
  if (!capabilities.canReact) {
    throw AppError.forbidden('Reactions are disabled in this community.', { code: 'REACTIONS_DISABLED' });
  }

  const { Model, doc } = await resolveReactionTarget({
    instituteId: access.instituteId,
    communityId: community._id,
    targetType: input.targetType,
    targetId: input.targetId,
  });

  const baseFilter = {
    targetType: input.targetType,
    targetId: doc._id,
    userId: access.userId,
  };

  // Try atomic switch first when document already exists
  const updatedExisting = await applyReactionSwitch({
    instituteId: access.instituteId,
    Model,
    baseFilter,
    targetId: doc._id,
    nextReaction: input.reactionType,
  });

  if (!updatedExisting) {
    try {
      await CommunityReaction.create({
        instituteId: access.instituteId,
        communityId: community._id,
        batchId: community.batchId,
        targetType: input.targetType,
        targetId: doc._id,
        userId: access.userId,
        reactionType: input.reactionType,
      });
      await Model.updateOne(
        { _id: doc._id },
        { $inc: { [`reactionCounts.${input.reactionType}`]: 1 } },
        { timestamps: false }
      ).byTenant(access.instituteId);
    } catch (err) {
      // Simultaneous first-insert race resolves atomically via linearizable findOneAndUpdate switch
      if (err && err.code === 11000) {
        await applyReactionSwitch({
          instituteId: access.instituteId,
          Model,
          baseFilter,
          targetId: doc._id,
          nextReaction: input.reactionType,
        });
      } else {
        throw err;
      }
    }
  }

  const reactionCounts = await readFreshReactionCounts({
    instituteId: access.instituteId,
    Model,
    targetId: doc._id,
  });

  return {
    targetType: input.targetType,
    targetId: String(doc._id),
    myReaction: input.reactionType,
    reactionCounts,
  };
};

const removeReaction = async (access, communityId, rawInput) => {
  const { community, capabilities } = await resolveCommunityAccess(access, communityId, PERMISSIONS.COMMUNITY_REACT);
  const input = parse(reactionDeleteQuerySchema, rawInput);

  if (community.status !== COMMUNITY_STATUS.ACTIVE) {
    throw AppError.conflict('Reactions cannot be changed while community is locked or inactive.', {
      code: community.status === COMMUNITY_STATUS.LOCKED ? 'COMMUNITY_LOCKED' : 'COMMUNITY_INACTIVE',
    });
  }
  if (!capabilities.canReact) {
    throw AppError.forbidden('Reactions are disabled in this community.', { code: 'REACTIONS_DISABLED' });
  }

  const { Model, doc } = await resolveReactionTarget({
    instituteId: access.instituteId,
    communityId: community._id,
    targetType: input.targetType,
    targetId: input.targetId,
  });

  const removed = await CommunityReaction.findOneAndDelete({
    targetType: input.targetType,
    targetId: doc._id,
    userId: access.userId,
  })
    .byTenant(access.instituteId)
    .select('reactionType')
    .lean();

  if (removed?.reactionType) {
    await Model.updateOne(
      { _id: doc._id },
      { $inc: { [`reactionCounts.${removed.reactionType}`]: -1 } },
      { timestamps: false }
    ).byTenant(access.instituteId);
  }

  const reactionCounts = await readFreshReactionCounts({
    instituteId: access.instituteId,
    Model,
    targetId: doc._id,
  });

  return {
    targetType: input.targetType,
    targetId: String(doc._id),
    myReaction: null,
    reactionCounts,
  };
};

module.exports = {
  upsertReaction,
  removeReaction,
};
