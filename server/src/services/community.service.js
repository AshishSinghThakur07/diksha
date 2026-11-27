// server/src/services/community.service.js
// Core Batch Community management, chronological feed, post CRUD, pinning, locking, and attachment operations (Module 20).

const AcademicSession = require('../models/AcademicSession');
const Batch = require('../models/Batch');
const Branch = require('../models/Branch');
const Community = require('../models/Community');
const CommunityComment = require('../models/CommunityComment');
const CommunityModerationLog = require('../models/CommunityModerationLog');
const CommunityPost = require('../models/CommunityPost');
const CommunityReaction = require('../models/CommunityReaction');
const Tutor = require('../models/Tutor');
const User = require('../models/User');
const { COMMUNITY_STATUS } = Community;
const { COMMENT_STATUS } = CommunityComment;
const { POST_STATUS, REACTION_TYPES } = CommunityPost;
const { REPORT_REASONS } = require('../models/CommunityReport');
const { PERMISSIONS } = require('../authorization/permissions');
const { ROLES } = require('../authorization/roles');
const AppError = require('../utils/AppError');
const {
  assertBranchAdminHasGrant,
  computeCapabilities,
  ensureAccessibleBatchesHaveCommunities,
  loadInstituteCommunityPolicy,
  resolveCallerIdentityLinks,
  resolveCommunityAccess,
  sanitizeAuthor,
} = require('./communityMembership.service');
const {
  cleanupPostAttachments,
  deleteCommunityAttachmentRecord,
  getCommunityAttachmentForDownload,
  saveCommunityAttachment,
} = require('./communityAttachments.service');
const {
  parse,
  objectIdSchema,
  listCommunitiesQuerySchema,
  updateCommunitySchema,
  createPostSchema,
  updatePostSchema,
  deleteContentSchema,
  feedQuerySchema,
} = require('../validators/community.validator');

const escapeRegex = (str) => String(str).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const recordModerationLog = async ({
  instituteId,
  communityId,
  batchId,
  targetType,
  targetId,
  targetUserId = null,
  action,
  reason = '',
  access,
  meta = {},
}) => {
  await CommunityModerationLog.create({
    instituteId,
    communityId,
    batchId,
    targetType,
    targetId,
    targetUserId,
    action,
    reason,
    moderatorId: access.userId,
    moderatorRole: access.role,
    meta,
  });
};

const hydratePosts = async (access, posts, capabilities) => {
  if (!posts.length) return [];

  const postIds = posts.map((p) => p._id);
  const authorIds = [...new Set(posts.map((p) => String(p.authorId)).filter(Boolean))];

  const [authors, reactions] = await Promise.all([
    authorIds.length
      ? User.find({ _id: { $in: authorIds }, instituteId: access.instituteId })
          .select('fullName role profile.avatarUrl')
          .lean()
      : [],
    CommunityReaction.find({
      targetType: 'post',
      targetId: { $in: postIds },
      userId: access.userId,
    })
      .byTenant(access.instituteId)
      .select('targetId reactionType')
      .lean(),
  ]);

  const authorMap = new Map(authors.map((a) => [String(a._id), sanitizeAuthor(a)]));
  const myReactionMap = new Map(reactions.map((r) => [String(r.targetId), r.reactionType]));

  return posts.map((p) => {
    const isAuthor = String(p.authorId) === String(access.userId);
    const canEditContent =
      Boolean(p.status === POST_STATUS.ACTIVE) &&
      Boolean(capabilities.canPost || capabilities.canModerate) &&
      (capabilities.canModerate || (isAuthor && !p.isLocked));
    const canDeleteContent =
      Boolean(p.status === POST_STATUS.ACTIVE) &&
      (capabilities.canModerate || isAuthor);

    return {
      id: String(p._id),
      communityId: String(p.communityId),
      batchId: String(p.batchId),
      branchId: String(p.branchId),
      author: authorMap.get(String(p.authorId)) || sanitizeAuthor(null),
      title: p.title || '',
      content: p.content,
      postType: p.postType,
      attachments: (p.attachments || []).map((a) => ({
        attachmentId: String(a.attachmentId),
        originalName: a.originalName,
        mimeType: a.mimeType,
        sizeBytes: a.sizeBytes,
        uploadedAt: a.uploadedAt,
      })),
      status: p.status,
      isPinned: Boolean(p.isPinned),
      pinnedAt: p.pinnedAt || null,
      isLocked: Boolean(p.isLocked),
      lockedAt: p.lockedAt || null,
      editedAt: p.editedAt || null,
      commentCount: Number(p.commentCount || 0),
      reactionCounts: {
        like: Number(p.reactionCounts?.like || 0),
        helpful: Number(p.reactionCounts?.helpful || 0),
        celebrate: Number(p.reactionCounts?.celebrate || 0),
      },
      myReaction: myReactionMap.get(String(p._id)) || null,
      canEdit: canEditContent,
      canDelete: canDeleteContent,
      canPin: Boolean(capabilities.canPin),
      canLock: Boolean(capabilities.canModerate),
      canComment: Boolean(capabilities.canComment && !p.isLocked),
      canReact: Boolean(capabilities.canReact),
      canReport: Boolean(capabilities.canReport && !isAuthor),
      createdAt: p.createdAt,
      updatedAt: p.updatedAt,
    };
  });
};

const listAccessibleCommunities = async (access, rawQuery = {}) => {
  if (access.role === ROLES.SUPER_ADMIN || !access.role) {
    throw AppError.forbidden('You do not have permission to access institute communities.');
  }

  assertBranchAdminHasGrant(access);
  const query = parse(listCommunitiesQuerySchema, rawQuery);
  const policy = await loadInstituteCommunityPolicy(access.instituteId);

  if (access.role === ROLES.PARENT && !policy.allowParentReadOnly) {
    return {
      communities: [],
      pagination: { page: 1, limit: query.limit, total: 0, pages: 1 },
      meta: {
        postTypes: policy.postTypes,
        reactionTypes: [...REACTION_TYPES],
        reportReasons: [...REPORT_REASONS],
        parentAccessDisabled: true,
      },
    };
  }

  const identity = await resolveCallerIdentityLinks(access);
  await ensureAccessibleBatchesHaveCommunities(access, identity);

  const and = [{ archivedAt: null }];
  if (query.branchId) and.push({ branchId: query.branchId });
  if (query.batchId) and.push({ batchId: query.batchId });
  if (query.status) and.push({ status: query.status });
  if (query.search) {
    const rx = new RegExp(escapeRegex(query.search), 'i');
    and.push({ $or: [{ title: rx }, { description: rx }] });
  }

  if (access.role === ROLES.BRANCH_ADMIN) {
    and.push({ branchId: { $in: [...access.branchGrants.keys()] } });
  } else if (access.role === ROLES.TUTOR) {
    const ids = [...identity.assignedBatchIds];
    if (!ids.length) {
      return {
        communities: [],
        pagination: { page: 1, limit: query.limit, total: 0, pages: 1 },
        meta: { postTypes: policy.postTypes, reactionTypes: [...REACTION_TYPES], reportReasons: [...REPORT_REASONS] },
      };
    }
    and.push({ batchId: { $in: ids } });
  } else if (access.role === ROLES.STUDENT) {
    const ids = [...identity.enrolledBatchIds];
    if (!ids.length) {
      return {
        communities: [],
        pagination: { page: 1, limit: query.limit, total: 0, pages: 1 },
        meta: { postTypes: policy.postTypes, reactionTypes: [...REACTION_TYPES], reportReasons: [...REPORT_REASONS] },
      };
    }
    and.push({ batchId: { $in: ids } });
  } else if (access.role === ROLES.PARENT) {
    const ids = [...identity.childBatchIds];
    if (!ids.length) {
      return {
        communities: [],
        pagination: { page: 1, limit: query.limit, total: 0, pages: 1 },
        meta: { postTypes: policy.postTypes, reactionTypes: [...REACTION_TYPES], reportReasons: [...REPORT_REASONS] },
      };
    }
    and.push({ batchId: { $in: ids }, 'settings.allowParentReadOnly': true });
  }

  const filter = and.length === 1 ? and[0] : { $and: and };
  const total = await Community.countDocuments(filter).byTenant(access.instituteId);
  const rows = await Community.find(filter)
    .byTenant(access.instituteId)
    .sort({ status: 1, updatedAt: -1 })
    .skip((query.page - 1) * query.limit)
    .limit(query.limit)
    .lean();

  if (!rows.length) {
    return {
      communities: [],
      pagination: { page: query.page, limit: query.limit, total, pages: Math.max(1, Math.ceil(total / query.limit)) },
      meta: { postTypes: policy.postTypes, reactionTypes: [...REACTION_TYPES], reportReasons: [...REPORT_REASONS] },
    };
  }

  const batchIds = rows.map((c) => c.batchId);
  const branchIds = [...new Set(rows.map((c) => String(c.branchId)))];
  const sessionIds = [...new Set(rows.map((c) => c.academicSessionId).filter(Boolean).map(String))];

  const [batches, branches, sessions] = await Promise.all([
    Batch.find({ _id: { $in: batchIds } }).byTenant(access.instituteId).select('name batchCode students tutors status').lean(),
    Branch.find({ _id: { $in: branchIds } }).byTenant(access.instituteId).select('name code status instituteId').lean(),
    sessionIds.length
      ? AcademicSession.find({ _id: { $in: sessionIds } }).byTenant(access.instituteId).select('name sessionCode status').lean()
      : [],
  ]);

  const batchMap = new Map(batches.map((b) => [String(b._id), b]));
  const branchMap = new Map(branches.map((b) => [String(b._id), b]));
  const sessionMap = new Map(sessions.map((s) => [String(s._id), s]));

  const communities = rows.map((c) => {
    const batch = batchMap.get(String(c.batchId));
    const branch = branchMap.get(String(c.branchId));
    const ses = c.academicSessionId ? sessionMap.get(String(c.academicSessionId)) : null;

    const capabilities = computeCapabilities({
      access,
      community: c,
      branch,
      isMemberModerator: access.role === ROLES.TUTOR && identity.assignedBatchIds.has(String(c.batchId)),
      isEnrolledStudent: access.role === ROLES.STUDENT && identity.enrolledBatchIds.has(String(c.batchId)),
      isParentReadOnly: access.role === ROLES.PARENT,
    });

    return {
      id: String(c._id),
      batchId: String(c.batchId),
      batch: batch
        ? {
            id: String(batch._id),
            name: batch.name,
            batchCode: batch.batchCode,
            studentCount: (batch.students || []).length,
            tutorCount: (batch.tutors || []).length,
            status: batch.status,
          }
        : null,
      branch: branch ? { id: String(branch._id), name: branch.name, code: branch.code, status: branch.status } : null,
      academicSession: ses ? { id: String(ses._id), name: ses.name, sessionCode: ses.sessionCode, status: ses.status } : null,
      title: c.title,
      description: c.description || '',
      guidelines: c.guidelines || '',
      pinnedGuidelines: Boolean(c.pinnedGuidelines),
      status: c.status,
      settings: c.settings,
      postCount: Number(c.postCount || 0),
      capabilities,
      updatedAt: c.updatedAt,
      createdAt: c.createdAt,
    };
  });

  return {
    communities,
    pagination: {
      page: query.page,
      limit: query.limit,
      total,
      pages: Math.max(1, Math.ceil(total / query.limit)),
    },
    meta: {
      postTypes: policy.postTypes,
      reactionTypes: [...REACTION_TYPES],
      reportReasons: [...REPORT_REASONS],
    },
  };
};

const getCommunityDetails = async (access, communityId) => {
  const { community, batch, branch, policy, capabilities } = await resolveCommunityAccess(
    access,
    communityId,
    PERMISSIONS.COMMUNITY_READ
  );

  const tutorIds = (batch.tutors || []).map((t) => t.tutorId);
  const [tutors, session] = await Promise.all([
    tutorIds.length
      ? Tutor.find({ _id: { $in: tutorIds }, archivedAt: null })
          .byTenant(access.instituteId)
          .select('firstName middleName lastName specialization')
          .lean()
      : [],
    community.academicSessionId
      ? AcademicSession.findOne({ _id: community.academicSessionId })
          .byTenant(access.instituteId)
          .select('name sessionCode status')
          .lean()
      : null,
  ]);

  return {
    community: {
      id: String(community._id),
      batchId: String(community.batchId),
      batch: {
        id: String(batch._id),
        name: batch.name,
        batchCode: batch.batchCode,
        studentCount: (batch.students || []).length,
        tutorCount: tutors.length,
        tutors: tutors.map((t) => ({
          id: String(t._id),
          fullName: [t.firstName, t.middleName, t.lastName].filter(Boolean).join(' ').trim(),
          specialization: t.specialization || '',
        })),
      },
      branch: { id: String(branch._id), name: branch.name, code: branch.code, status: branch.status },
      academicSession: session
        ? { id: String(session._id), name: session.name, sessionCode: session.sessionCode, status: session.status }
        : null,
      title: community.title,
      description: community.description || '',
      guidelines: community.guidelines || '',
      pinnedGuidelines: Boolean(community.pinnedGuidelines),
      status: community.status,
      settings: community.settings,
      postCount: Number(community.postCount || 0),
      capabilities,
      createdAt: community.createdAt,
      updatedAt: community.updatedAt,
    },
    meta: {
      postTypes: policy.postTypes,
      reactionTypes: [...REACTION_TYPES],
      reportReasons: [...REPORT_REASONS],
    },
  };
};

const updateCommunitySettings = async (access, communityId, rawBody) => {
  const { community } = await resolveCommunityAccess(access, communityId, PERMISSIONS.COMMUNITY_MANAGE);
  const input = parse(updateCommunitySchema, rawBody);

  const doc = await Community.findOne({ _id: community._id }).byTenant(access.instituteId);
  if (!doc) throw AppError.notFound('Community not found.');

  const prevStatus = doc.status;
  let rulesChanged = false;
  let settingsChanged = false;

  if (input.title !== undefined) doc.title = input.title;
  if (input.description !== undefined) doc.description = input.description;
  if (input.guidelines !== undefined && input.guidelines !== doc.guidelines) {
    doc.guidelines = input.guidelines;
    rulesChanged = true;
  }
  if (input.pinnedGuidelines !== undefined) {
    doc.pinnedGuidelines = input.pinnedGuidelines;
    rulesChanged = true;
  }
  if (input.academicSessionId !== undefined) {
    if (input.academicSessionId) {
      const ses = await AcademicSession.exists({ _id: input.academicSessionId }).byTenant(access.instituteId);
      if (!ses) throw AppError.notFound('Academic session not found.');
    }
    doc.academicSessionId = input.academicSessionId;
  }
  if (input.status !== undefined) doc.status = input.status;
  if (input.settings) {
    doc.settings = { ...(doc.settings?.toObject ? doc.settings.toObject() : doc.settings), ...input.settings };
    settingsChanged = true;
  }
  doc.updatedBy = access.userId;

  await doc.save();

  if (input.status !== undefined && input.status !== prevStatus) {
    const action =
      input.status === COMMUNITY_STATUS.LOCKED
        ? 'COMMUNITY_LOCKED'
        : prevStatus === COMMUNITY_STATUS.LOCKED && input.status === COMMUNITY_STATUS.ACTIVE
          ? 'COMMUNITY_UNLOCKED'
          : 'COMMUNITY_STATUS_CHANGED';
    await recordModerationLog({
      instituteId: access.instituteId,
      communityId: doc._id,
      batchId: doc.batchId,
      targetType: 'community',
      targetId: doc._id,
      action,
      access,
      meta: { previousStatus: prevStatus, nextStatus: doc.status },
    });
  }
  if (rulesChanged) {
    await recordModerationLog({
      instituteId: access.instituteId,
      communityId: doc._id,
      batchId: doc.batchId,
      targetType: 'community',
      targetId: doc._id,
      action: 'RULES_UPDATED',
      access,
    });
  }
  if (settingsChanged) {
    await recordModerationLog({
      instituteId: access.instituteId,
      communityId: doc._id,
      batchId: doc.batchId,
      targetType: 'community',
      targetId: doc._id,
      action: 'SETTINGS_UPDATED',
      access,
    });
  }

  return getCommunityDetails(access, String(doc._id));
};

const getCommunityFeed = async (access, communityId, rawQuery = {}) => {
  const { community, capabilities } = await resolveCommunityAccess(access, communityId, PERMISSIONS.COMMUNITY_READ);
  const query = parse(feedQuerySchema, rawQuery);

  const and = [{ communityId: community._id, status: POST_STATUS.ACTIVE }];
  if (query.postType) and.push({ postType: query.postType });
  if (query.authorId) and.push({ authorId: query.authorId });
  if (query.pinnedOnly) and.push({ isPinned: true });
  if (query.search) {
    const rx = new RegExp(escapeRegex(query.search), 'i');
    and.push({ $or: [{ title: rx }, { content: rx }, { postType: rx }] });
  }

  const filter = and.length === 1 ? and[0] : { $and: and };
  const total = await CommunityPost.countDocuments(filter).byTenant(access.instituteId);
  const rows = await CommunityPost.find(filter)
    .byTenant(access.instituteId)
    .sort({ isPinned: -1, pinnedAt: -1, createdAt: -1 })
    .skip((query.page - 1) * query.limit)
    .limit(query.limit)
    .lean();

  const posts = await hydratePosts(access, rows, capabilities);

  return {
    posts,
    pagination: {
      page: query.page,
      limit: query.limit,
      total,
      pages: Math.max(1, Math.ceil(total / query.limit)),
    },
    capabilities,
  };
};

const getPostById = async (access, communityId, postId) => {
  const { community, capabilities } = await resolveCommunityAccess(access, communityId, PERMISSIONS.COMMUNITY_READ);
  parse(objectIdSchema, postId);

  const post = await CommunityPost.findOne({ _id: postId, communityId: community._id, status: POST_STATUS.ACTIVE })
    .byTenant(access.instituteId)
    .lean();
  if (!post) throw AppError.notFound('Post not found.');

  const [hydrated] = await hydratePosts(access, [post], capabilities);
  return { post: hydrated, capabilities };
};

const createPost = async (access, communityId, rawBody) => {
  const { community, policy, capabilities } = await resolveCommunityAccess(access, communityId, PERMISSIONS.COMMUNITY_POST);
  const input = parse(createPostSchema, rawBody);

  if (community.status !== COMMUNITY_STATUS.ACTIVE) {
    throw AppError.conflict(
      community.status === COMMUNITY_STATUS.LOCKED
        ? 'Community discussions are locked by a teacher or administrator.'
        : 'This community is currently inactive.',
      { code: community.status === COMMUNITY_STATUS.LOCKED ? 'COMMUNITY_LOCKED' : 'COMMUNITY_INACTIVE' }
    );
  }
  if (!capabilities.canPost) {
    throw AppError.forbidden('Student posting is currently disabled in this community.', {
      code: 'STUDENT_POSTS_DISABLED',
    });
  }
  if (!policy.postTypes.includes(input.postType)) {
    throw AppError.badRequest(`Unsupported post type "${input.postType}".`, { code: 'INVALID_POST_TYPE' });
  }
  if (input.isPinned) {
    if (!capabilities.canPin) {
      throw AppError.forbidden('Only assigned teachers or administrators can pin posts.', { code: 'PIN_FORBIDDEN' });
    }
    const currentPinned = await CommunityPost.countDocuments({
      communityId: community._id,
      status: POST_STATUS.ACTIVE,
      isPinned: true,
    }).byTenant(access.instituteId);
    const limit = community.settings?.maxPinnedPosts || 3;
    if (currentPinned >= limit) {
      throw AppError.conflict(`Pin limit of ${limit} posts reached. Unpin an older post first.`, {
        code: 'PIN_LIMIT_REACHED',
      });
    }
  }

  // Idempotency deduplication when retried with clientRequestId
  if (input.clientRequestId) {
    const existing = await CommunityPost.findOne({
      communityId: community._id,
      authorId: access.userId,
      clientRequestId: input.clientRequestId,
    })
      .byTenant(access.instituteId)
      .lean();
    if (existing) {
      const [hydratedExisting] = await hydratePosts(access, [existing], capabilities);
      return { post: hydratedExisting, deduplicated: true };
    }
  }

  let doc;
  try {
    doc = await CommunityPost.create({
      instituteId: access.instituteId,
      communityId: community._id,
      batchId: community.batchId,
      branchId: community.branchId,
      authorId: access.userId,
      authorRole: access.role,
      title: input.title || '',
      content: input.content,
      postType: input.postType,
      isPinned: Boolean(input.isPinned),
      pinnedAt: input.isPinned ? new Date() : null,
      pinnedBy: input.isPinned ? access.userId : null,
      clientRequestId: input.clientRequestId || null,
      createdBy: access.userId,
      updatedBy: access.userId,
    });
  } catch (err) {
    if (err && err.code === 11000 && input.clientRequestId) {
      const existing = await CommunityPost.findOne({
        communityId: community._id,
        authorId: access.userId,
        clientRequestId: input.clientRequestId,
      })
        .byTenant(access.instituteId)
        .lean();
      if (existing) {
        const [hydratedExisting] = await hydratePosts(access, [existing], capabilities);
        return { post: hydratedExisting, deduplicated: true };
      }
    }
    throw err;
  }

  await Community.updateOne(
    { _id: community._id },
    { $inc: { postCount: 1 } },
    { timestamps: false }
  ).byTenant(access.instituteId);
  const [hydrated] = await hydratePosts(access, [doc.toObject()], capabilities);
  return { post: hydrated, deduplicated: false };
};

const updatePost = async (access, communityId, postId, rawBody) => {
  const input = parse(updatePostSchema, rawBody);
  const requiredPerm =
    input.isPinned !== undefined && input.content === undefined && input.title === undefined && input.postType === undefined && input.isLocked === undefined
      ? PERMISSIONS.COMMUNITY_PIN
      : input.isLocked !== undefined && input.content === undefined && input.title === undefined && input.postType === undefined && input.isPinned === undefined
        ? PERMISSIONS.COMMUNITY_MODERATE
        : PERMISSIONS.COMMUNITY_POST;

  const { community, policy, capabilities } = await resolveCommunityAccess(access, communityId, requiredPerm);
  parse(objectIdSchema, postId);

  const post = await CommunityPost.findOne({ _id: postId, communityId: community._id }).byTenant(access.instituteId);
  if (!post || post.status !== POST_STATUS.ACTIVE) {
    throw AppError.notFound('Post not found.');
  }

  if (input.expectedUpdatedAt) {
    const expectedMs = new Date(input.expectedUpdatedAt).getTime();
    const actualMs = new Date(post.updatedAt).getTime();
    if (Number.isNaN(expectedMs) || expectedMs !== actualMs) {
      throw AppError.conflict('This post was modified concurrently. Refresh before saving.', {
        code: 'CONCURRENT_MODIFICATION',
      });
    }
  }

  const isAuthor = String(post.authorId) === String(access.userId);
  const editsContent = input.title !== undefined || input.content !== undefined || input.postType !== undefined;

  if (editsContent) {
    if (!isAuthor && !capabilities.canModerate) {
      throw AppError.forbidden('Only the post author or a moderator can edit this post.');
    }
    if ((post.isLocked || community.status !== COMMUNITY_STATUS.ACTIVE) && !capabilities.canModerate) {
      throw AppError.conflict('Locked discussions cannot be edited.', { code: 'DISCUSSION_LOCKED' });
    }
    if (input.postType !== undefined && !policy.postTypes.includes(input.postType)) {
      throw AppError.badRequest(`Unsupported post type "${input.postType}".`, { code: 'INVALID_POST_TYPE' });
    }

    post.editHistory.push({
      editedAt: new Date(),
      editedBy: access.userId,
      previousTitle: (post.title || '').slice(0, 200),
      previousContentSnippet: (post.content || '').slice(0, 500),
    });
    if (input.title !== undefined) post.title = input.title;
    if (input.content !== undefined) post.content = input.content;
    if (input.postType !== undefined) post.postType = input.postType;
    post.editedAt = new Date();
  }

  if (input.isPinned !== undefined && input.isPinned !== post.isPinned) {
    if (!capabilities.canPin) {
      throw AppError.forbidden('Only assigned teachers or administrators can pin or unpin posts.', { code: 'PIN_FORBIDDEN' });
    }
    if (input.isPinned) {
      const currentPinned = await CommunityPost.countDocuments({
        communityId: community._id,
        status: POST_STATUS.ACTIVE,
        isPinned: true,
        _id: { $ne: post._id },
      }).byTenant(access.instituteId);
      const limit = community.settings?.maxPinnedPosts || 3;
      if (currentPinned >= limit) {
        throw AppError.conflict(`Pin limit of ${limit} posts reached. Unpin an older post first.`, {
          code: 'PIN_LIMIT_REACHED',
        });
      }
      post.isPinned = true;
      post.pinnedAt = new Date();
      post.pinnedBy = access.userId;
      await recordModerationLog({
        instituteId: access.instituteId,
        communityId: community._id,
        batchId: community.batchId,
        targetType: 'post',
        targetId: post._id,
        targetUserId: post.authorId,
        action: 'POST_PINNED',
        access,
      });
    } else {
      post.isPinned = false;
      post.pinnedAt = null;
      post.pinnedBy = null;
      await recordModerationLog({
        instituteId: access.instituteId,
        communityId: community._id,
        batchId: community.batchId,
        targetType: 'post',
        targetId: post._id,
        targetUserId: post.authorId,
        action: 'POST_UNPINNED',
        access,
      });
    }
  }

  if (input.isLocked !== undefined && input.isLocked !== post.isLocked) {
    if (!capabilities.canModerate) {
      throw AppError.forbidden('Only assigned teachers or administrators can lock discussions.', {
        code: 'MODERATE_FORBIDDEN',
      });
    }
    post.isLocked = input.isLocked;
    post.lockedAt = input.isLocked ? new Date() : null;
    post.lockedBy = input.isLocked ? access.userId : null;
    await recordModerationLog({
      instituteId: access.instituteId,
      communityId: community._id,
      batchId: community.batchId,
      targetType: 'post',
      targetId: post._id,
      targetUserId: post.authorId,
      action: input.isLocked ? 'POST_LOCKED' : 'POST_UNLOCKED',
      access,
    });
  }

  post.updatedBy = access.userId;
  await post.save();

  const [hydrated] = await hydratePosts(access, [post.toObject()], capabilities);
  return { post: hydrated };
};

const deletePost = async (access, communityId, postId, rawBody = {}) => {
  const { community, capabilities } = await resolveCommunityAccess(access, communityId, PERMISSIONS.COMMUNITY_POST);
  parse(objectIdSchema, postId);
  const input = parse(deleteContentSchema, rawBody);

  const post = await CommunityPost.findOne({ _id: postId, communityId: community._id }).byTenant(access.instituteId);
  if (!post || post.status !== POST_STATUS.ACTIVE) {
    throw AppError.notFound('Post not found.');
  }

  const isAuthor = String(post.authorId) === String(access.userId);
  if (!isAuthor && !capabilities.canModerate) {
    throw AppError.forbidden('You do not have permission to remove this post.');
  }

  post.status = POST_STATUS.REMOVED;
  post.isPinned = false;
  post.pinnedAt = null;
  post.removedAt = new Date();
  post.removedBy = access.userId;
  post.removalReason = input.reason || (isAuthor ? 'Deleted by author' : 'Removed by moderator');
  post.updatedBy = access.userId;
  await post.save();

  await Promise.all([
    CommunityComment.updateMany(
      { postId: post._id, status: COMMENT_STATUS.ACTIVE },
      { $set: { status: COMMENT_STATUS.REMOVED, removedAt: new Date(), removedBy: access.userId } }
    ).byTenant(access.instituteId),
    Community.updateOne(
      { _id: community._id, postCount: { $gt: 0 } },
      { $inc: { postCount: -1 } },
      { timestamps: false }
    ).byTenant(access.instituteId),
    cleanupPostAttachments({ instituteId: access.instituteId, postId: post._id }),
  ]);

  await recordModerationLog({
    instituteId: access.instituteId,
    communityId: community._id,
    batchId: community.batchId,
    targetType: 'post',
    targetId: post._id,
    targetUserId: post.authorId,
    action: 'POST_REMOVED',
    reason: post.removalReason,
    access,
    meta: { removedByAuthor: isAuthor },
  });

  return { removed: true, postId: String(post._id) };
};

const uploadPostAttachment = async (access, communityId, postId, file) => {
  const { community, capabilities } = await resolveCommunityAccess(access, communityId, PERMISSIONS.COMMUNITY_POST);
  parse(objectIdSchema, postId);

  if (community.status !== COMMUNITY_STATUS.ACTIVE) {
    throw AppError.conflict('Cannot upload attachments to an inactive or locked community.', {
      code: 'COMMUNITY_LOCKED',
    });
  }
  if (!capabilities.canAttach) {
    throw AppError.forbidden('Attachments are disabled or not permitted for your account in this community.', {
      code: 'ATTACHMENTS_FORBIDDEN',
    });
  }

  const post = await CommunityPost.findOne({ _id: postId, communityId: community._id, status: POST_STATUS.ACTIVE }).byTenant(
    access.instituteId
  );
  if (!post) throw AppError.notFound('Post not found.');

  const isAuthor = String(post.authorId) === String(access.userId);
  if (!isAuthor && !capabilities.canModerate) {
    throw AppError.forbidden('Only the post author or a moderator can upload attachments.');
  }

  const ref = await saveCommunityAttachment({
    instituteId: access.instituteId,
    communityId: community._id,
    batchId: community.batchId,
    postId: post._id,
    userId: access.userId,
    file,
  });

  post.attachments.push(ref);
  post.updatedBy = access.userId;
  await post.save();

  return ref;
};

const downloadPostAttachment = async (access, communityId, attachmentId) => {
  const { community } = await resolveCommunityAccess(access, communityId, PERMISSIONS.COMMUNITY_READ);
  parse(objectIdSchema, attachmentId);

  const attachment = await getCommunityAttachmentForDownload({
    instituteId: access.instituteId,
    communityId: community._id,
    attachmentId,
  });

  // Never serve files belonging to removed posts
  const postActive = await CommunityPost.exists({
    _id: attachment.postId,
    communityId: community._id,
    status: POST_STATUS.ACTIVE,
  }).byTenant(access.instituteId);

  if (!postActive) {
    throw AppError.notFound('Attachment not found.');
  }

  return attachment;
};

const deletePostAttachment = async (access, communityId, postId, attachmentId) => {
  const { community, capabilities } = await resolveCommunityAccess(access, communityId, PERMISSIONS.COMMUNITY_POST);
  parse(objectIdSchema, postId);
  parse(objectIdSchema, attachmentId);

  const post = await CommunityPost.findOne({ _id: postId, communityId: community._id, status: POST_STATUS.ACTIVE }).byTenant(
    access.instituteId
  );
  if (!post) throw AppError.notFound('Post not found.');

  const isAuthor = String(post.authorId) === String(access.userId);
  if (!isAuthor && !capabilities.canModerate) {
    throw AppError.forbidden('Only the post author or a moderator can remove attachments.');
  }

  const removed = await deleteCommunityAttachmentRecord({
    instituteId: access.instituteId,
    postId: post._id,
    attachmentId,
  });
  if (!removed) throw AppError.notFound('Attachment not found.');

  post.attachments = post.attachments.filter((a) => String(a.attachmentId) !== String(attachmentId));
  post.updatedBy = access.userId;
  await post.save();

  await recordModerationLog({
    instituteId: access.instituteId,
    communityId: community._id,
    batchId: community.batchId,
    targetType: 'attachment',
    targetId: attachmentId,
    targetUserId: post.authorId,
    action: 'ATTACHMENT_REMOVED',
    access,
  });

  return { removed: true, attachmentId: String(attachmentId) };
};

module.exports = {
  recordModerationLog,
  hydratePosts,
  listAccessibleCommunities,
  getCommunityDetails,
  updateCommunitySettings,
  getCommunityFeed,
  getPostById,
  createPost,
  updatePost,
  deletePost,
  uploadPostAttachment,
  downloadPostAttachment,
  deletePostAttachment,
};
