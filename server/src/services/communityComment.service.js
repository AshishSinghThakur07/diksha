// server/src/services/communityComment.service.js
// Comments & strictly 1-level controlled reply workflows for Batch Communities (Module 20).

const Community = require('../models/Community');
const CommunityComment = require('../models/CommunityComment');
const CommunityPost = require('../models/CommunityPost');
const CommunityReaction = require('../models/CommunityReaction');
const User = require('../models/User');
const { COMMUNITY_STATUS } = Community;
const { COMMENT_STATUS } = CommunityComment;
const { POST_STATUS } = CommunityPost;
const { PERMISSIONS } = require('../authorization/permissions');
const AppError = require('../utils/AppError');
const { resolveCommunityAccess, sanitizeAuthor } = require('./communityMembership.service');
const { recordModerationLog } = require('./community.service');
const {
  parse,
  objectIdSchema,
  createCommentSchema,
  updateCommentSchema,
  deleteContentSchema,
  commentListQuerySchema,
} = require('../validators/community.validator');

const formatCommentDTO = (c, { access, authorMap, myReactionMap, capabilities, postLocked, replies = [] }) => {
  const isAuthor = String(c.authorId) === String(access.userId);
  const active = c.status === COMMENT_STATUS.ACTIVE;
  return {
    id: String(c._id),
    communityId: String(c.communityId),
    postId: String(c.postId),
    parentCommentId: c.parentCommentId ? String(c.parentCommentId) : null,
    author: authorMap.get(String(c.authorId)) || sanitizeAuthor(null),
    content: c.content,
    status: c.status,
    editedAt: c.editedAt || null,
    replyCount: Number(c.replyCount || 0),
    reactionCounts: {
      like: Number(c.reactionCounts?.like || 0),
      helpful: Number(c.reactionCounts?.helpful || 0),
      celebrate: Number(c.reactionCounts?.celebrate || 0),
    },
    myReaction: myReactionMap.get(String(c._id)) || null,
    canEdit: Boolean(active && !postLocked && (capabilities.canComment || capabilities.canModerate) && (capabilities.canModerate || isAuthor)),
    canDelete: Boolean(active && (capabilities.canModerate || isAuthor)),
    canReact: Boolean(active && capabilities.canReact),
    canReport: Boolean(active && capabilities.canReport && !isAuthor),
    replies,
    createdAt: c.createdAt,
    updatedAt: c.updatedAt,
  };
};

const syncPostAndParentCounts = async ({ instituteId, postId, parentCommentId = null }) => {
  const activePostComments = await CommunityComment.countDocuments({
    postId,
    status: COMMENT_STATUS.ACTIVE,
  }).byTenant(instituteId);
  await CommunityPost.updateOne(
    { _id: postId },
    { $set: { commentCount: activePostComments } },
    { timestamps: false }
  ).byTenant(instituteId);

  if (parentCommentId) {
    const activeReplies = await CommunityComment.countDocuments({
      parentCommentId,
      status: COMMENT_STATUS.ACTIVE,
    }).byTenant(instituteId);
    await CommunityComment.updateOne(
      { _id: parentCommentId },
      { $set: { replyCount: activeReplies } },
      { timestamps: false }
    ).byTenant(instituteId);
  }
};

const listComments = async (access, communityId, postId, rawQuery = {}) => {
  const { community, capabilities } = await resolveCommunityAccess(access, communityId, PERMISSIONS.COMMUNITY_READ);
  parse(objectIdSchema, postId);
  const query = parse(commentListQuerySchema, rawQuery);

  const post = await CommunityPost.findOne({ _id: postId, communityId: community._id, status: POST_STATUS.ACTIVE })
    .byTenant(access.instituteId)
    .select('_id isLocked commentCount')
    .lean();
  if (!post) throw AppError.notFound('Post not found.');

  const baseFilter = { postId: post._id, communityId: community._id, parentCommentId: null, status: COMMENT_STATUS.ACTIVE };
  const total = await CommunityComment.countDocuments(baseFilter).byTenant(access.instituteId);
  const topComments = await CommunityComment.find(baseFilter)
    .byTenant(access.instituteId)
    .sort({ createdAt: 1 })
    .skip((query.page - 1) * query.limit)
    .limit(query.limit)
    .lean();

  if (!topComments.length) {
    return {
      comments: [],
      pagination: { page: query.page, limit: query.limit, total, pages: Math.max(1, Math.ceil(total / query.limit)) },
      postCommentCount: Number(post.commentCount || 0),
    };
  }

  const topIds = topComments.map((c) => c._id);
  const replyDocs = await CommunityComment.find({
    postId: post._id,
    communityId: community._id,
    parentCommentId: { $in: topIds },
    status: COMMENT_STATUS.ACTIVE,
  })
    .byTenant(access.instituteId)
    .sort({ createdAt: 1 })
    .lean();

  const allDocs = [...topComments, ...replyDocs];
  const authorIds = [...new Set(allDocs.map((c) => String(c.authorId)).filter(Boolean))];
  const allCommentIds = allDocs.map((c) => c._id);

  const [authors, myReactions] = await Promise.all([
    authorIds.length
      ? User.find({ _id: { $in: authorIds }, instituteId: access.instituteId })
          .select('fullName role profile.avatarUrl')
          .lean()
      : [],
    CommunityReaction.find({
      targetType: 'comment',
      targetId: { $in: allCommentIds },
      userId: access.userId,
    })
      .byTenant(access.instituteId)
      .select('targetId reactionType')
      .lean(),
  ]);

  const authorMap = new Map(authors.map((a) => [String(a._id), sanitizeAuthor(a)]));
  const myReactionMap = new Map(myReactions.map((r) => [String(r.targetId), r.reactionType]));

  const repliesByParent = new Map();
  for (const r of replyDocs) {
    const key = String(r.parentCommentId);
    const list = repliesByParent.get(key) || [];
    list.push(
      formatCommentDTO(r, {
        access,
        authorMap,
        myReactionMap,
        capabilities,
        postLocked: Boolean(post.isLocked),
      })
    );
    repliesByParent.set(key, list);
  }

  const comments = topComments.map((c) =>
    formatCommentDTO(c, {
      access,
      authorMap,
      myReactionMap,
      capabilities,
      postLocked: Boolean(post.isLocked),
      replies: repliesByParent.get(String(c._id)) || [],
    })
  );

  return {
    comments,
    pagination: {
      page: query.page,
      limit: query.limit,
      total,
      pages: Math.max(1, Math.ceil(total / query.limit)),
    },
    postCommentCount: Number(post.commentCount || 0),
  };
};

const createComment = async (access, communityId, postId, rawBody) => {
  const { community, capabilities } = await resolveCommunityAccess(access, communityId, PERMISSIONS.COMMUNITY_COMMENT);
  parse(objectIdSchema, postId);
  const input = parse(createCommentSchema, rawBody);

  if (community.status !== COMMUNITY_STATUS.ACTIVE) {
    throw AppError.conflict('Comments are disabled because this community is locked or inactive.', {
      code: community.status === COMMUNITY_STATUS.LOCKED ? 'COMMUNITY_LOCKED' : 'COMMUNITY_INACTIVE',
    });
  }
  if (!capabilities.canComment) {
    throw AppError.forbidden('Commenting is disabled in this batch community.', { code: 'COMMENTS_DISABLED' });
  }

  const post = await CommunityPost.findOne({ _id: postId, communityId: community._id, status: POST_STATUS.ACTIVE })
    .byTenant(access.instituteId)
    .select('_id isLocked')
    .lean();
  if (!post) throw AppError.notFound('Post not found.');
  if (post.isLocked && !capabilities.canModerate) {
    throw AppError.conflict('This discussion thread is locked.', { code: 'DISCUSSION_LOCKED' });
  }

  let parentComment = null;
  if (input.parentCommentId) {
    if (!capabilities.canReply) {
      throw AppError.forbidden('Replies are disabled in this community.', { code: 'REPLIES_DISABLED' });
    }
    parentComment = await CommunityComment.findOne({
      _id: input.parentCommentId,
      postId: post._id,
      communityId: community._id,
      status: COMMENT_STATUS.ACTIVE,
    })
      .byTenant(access.instituteId)
      .select('_id parentCommentId')
      .lean();
    if (!parentComment) {
      throw AppError.notFound('Parent comment not found in this post.');
    }
    if (parentComment.parentCommentId !== null) {
      throw AppError.badRequest('Replies are limited to one level inside discussion threads.', {
        code: 'MAX_COMMENT_DEPTH_EXCEEDED',
      });
    }
  }

  const hydrateSingleComment = async (commentDoc, deduplicated = false) => {
    const author = await User.findOne({ _id: commentDoc.authorId, instituteId: access.instituteId })
      .select('fullName role profile.avatarUrl')
      .lean();
    const authorMap = new Map(author ? [[String(author._id), sanitizeAuthor(author)]] : []);
    return {
      comment: formatCommentDTO(commentDoc, {
        access,
        authorMap,
        myReactionMap: new Map(),
        capabilities,
        postLocked: Boolean(post.isLocked),
      }),
      deduplicated,
    };
  };

  if (input.clientRequestId) {
    const existing = await CommunityComment.findOne({
      postId: post._id,
      authorId: access.userId,
      clientRequestId: input.clientRequestId,
    })
      .byTenant(access.instituteId)
      .lean();
    if (existing) {
      return hydrateSingleComment(existing, true);
    }
  }

  let doc;
  try {
    doc = await CommunityComment.create({
      instituteId: access.instituteId,
      communityId: community._id,
      batchId: community.batchId,
      postId: post._id,
      authorId: access.userId,
      authorRole: access.role,
      parentCommentId: parentComment ? parentComment._id : null,
      content: input.content,
      clientRequestId: input.clientRequestId || null,
      createdBy: access.userId,
      updatedBy: access.userId,
    });
  } catch (err) {
    if (err && err.code === 11000 && input.clientRequestId) {
      const existing = await CommunityComment.findOne({
        postId: post._id,
        authorId: access.userId,
        clientRequestId: input.clientRequestId,
      })
        .byTenant(access.instituteId)
        .lean();
      if (existing) return hydrateSingleComment(existing, true);
    }
    throw err;
  }

  await syncPostAndParentCounts({
    instituteId: access.instituteId,
    postId: post._id,
    parentCommentId: parentComment?._id || null,
  });

  return hydrateSingleComment(doc.toObject(), false);
};

const updateComment = async (access, communityId, commentId, rawBody) => {
  const { community, capabilities } = await resolveCommunityAccess(access, communityId, PERMISSIONS.COMMUNITY_COMMENT);
  parse(objectIdSchema, commentId);
  const input = parse(updateCommentSchema, rawBody);

  const comment = await CommunityComment.findOne({ _id: commentId, communityId: community._id }).byTenant(
    access.instituteId
  );
  if (!comment || comment.status !== COMMENT_STATUS.ACTIVE) {
    throw AppError.notFound('Comment not found.');
  }

  const post = await CommunityPost.findOne({ _id: comment.postId, status: POST_STATUS.ACTIVE })
    .byTenant(access.instituteId)
    .select('_id isLocked')
    .lean();
  if (!post) throw AppError.notFound('Comment not found.');

  if ((post.isLocked || community.status !== COMMUNITY_STATUS.ACTIVE) && !capabilities.canModerate) {
    throw AppError.conflict('Comments inside a locked discussion cannot be edited.', { code: 'DISCUSSION_LOCKED' });
  }

  const isAuthor = String(comment.authorId) === String(access.userId);
  if (!isAuthor && !capabilities.canModerate) {
    throw AppError.forbidden('You can only edit your own comments.');
  }

  if (input.expectedUpdatedAt) {
    const expectedMs = new Date(input.expectedUpdatedAt).getTime();
    const actualMs = new Date(comment.updatedAt).getTime();
    if (Number.isNaN(expectedMs) || expectedMs !== actualMs) {
      throw AppError.conflict('This comment was modified concurrently. Refresh before saving.', {
        code: 'CONCURRENT_MODIFICATION',
      });
    }
  }

  comment.content = input.content;
  comment.editedAt = new Date();
  comment.updatedBy = access.userId;
  await comment.save();

  const author = await User.findOne({ _id: comment.authorId, instituteId: access.instituteId })
    .select('fullName role profile.avatarUrl')
    .lean();
  const authorMap = new Map(author ? [[String(author._id), sanitizeAuthor(author)]] : []);
  return {
    comment: formatCommentDTO(comment.toObject(), {
      access,
      authorMap,
      myReactionMap: new Map(),
      capabilities,
      postLocked: Boolean(post.isLocked),
    }),
  };
};

const deleteComment = async (access, communityId, commentId, rawBody = {}) => {
  const { community, capabilities } = await resolveCommunityAccess(access, communityId, PERMISSIONS.COMMUNITY_COMMENT);
  parse(objectIdSchema, commentId);
  const input = parse(deleteContentSchema, rawBody);

  const comment = await CommunityComment.findOne({ _id: commentId, communityId: community._id }).byTenant(
    access.instituteId
  );
  if (!comment || comment.status !== COMMENT_STATUS.ACTIVE) {
    throw AppError.notFound('Comment not found.');
  }

  const isAuthor = String(comment.authorId) === String(access.userId);
  if (!isAuthor && !capabilities.canModerate) {
    throw AppError.forbidden('You do not have permission to delete this comment.');
  }

  const now = new Date();
  const reason = input.reason || (isAuthor ? 'Deleted by author' : 'Removed by moderator');
  comment.status = COMMENT_STATUS.REMOVED;
  comment.removedAt = now;
  comment.removedBy = access.userId;
  comment.removalReason = reason;
  comment.updatedBy = access.userId;
  await comment.save();

  // If top-level comment removed, also remove direct 1-level child replies cleanly
  if (!comment.parentCommentId) {
    await CommunityComment.updateMany(
      { parentCommentId: comment._id, status: COMMENT_STATUS.ACTIVE },
      { $set: { status: COMMENT_STATUS.REMOVED, removedAt: now, removedBy: access.userId, removalReason: 'Parent comment removed' } }
    ).byTenant(access.instituteId);
  }

  await syncPostAndParentCounts({
    instituteId: access.instituteId,
    postId: comment.postId,
    parentCommentId: comment.parentCommentId,
  });

  await recordModerationLog({
    instituteId: access.instituteId,
    communityId: community._id,
    batchId: community.batchId,
    targetType: 'comment',
    targetId: comment._id,
    targetUserId: comment.authorId,
    action: 'COMMENT_REMOVED',
    reason,
    access,
    meta: { removedByAuthor: isAuthor },
  });

  return { removed: true, commentId: String(comment._id), postId: String(comment.postId) };
};

module.exports = {
  listComments,
  createComment,
  updateComment,
  deleteComment,
};
