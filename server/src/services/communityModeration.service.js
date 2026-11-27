// server/src/services/communityModeration.service.js
// Reporting, moderation queue review, content removal, author warning & audit logs for Batch Communities (Module 20).

const Community = require('../models/Community');
const CommunityComment = require('../models/CommunityComment');
const CommunityModerationLog = require('../models/CommunityModerationLog');
const CommunityPost = require('../models/CommunityPost');
const CommunityReport = require('../models/CommunityReport');
const User = require('../models/User');
const { COMMUNITY_STATUS } = Community;
const { COMMENT_STATUS } = CommunityComment;
const { POST_STATUS } = CommunityPost;
const { REPORT_STATUS } = CommunityReport;
const { PERMISSIONS } = require('../authorization/permissions');
const AppError = require('../utils/AppError');
const { resolveCommunityAccess, sanitizeAuthor } = require('./communityMembership.service');
const { recordModerationLog } = require('./community.service');
const { cleanupPostAttachments } = require('./communityAttachments.service');
const {
  parse,
  objectIdSchema,
  createReportSchema,
  moderationQueueQuerySchema,
  reviewReportSchema,
} = require('../validators/community.validator');

const resolveReportTarget = async ({ instituteId, communityId, targetType, targetId }) => {
  if (targetType === 'post') {
    const post = await CommunityPost.findOne({ _id: targetId, communityId, status: POST_STATUS.ACTIVE })
      .byTenant(instituteId)
      .select('_id authorId title content')
      .lean();
    if (!post) throw AppError.notFound('Target post not found.');
    const snippet = [post.title, post.content].filter(Boolean).join(': ').slice(0, 280);
    return { targetAuthorId: post.authorId, targetSnippet: snippet, doc: post };
  }

  const comment = await CommunityComment.findOne({ _id: targetId, communityId, status: COMMENT_STATUS.ACTIVE })
    .byTenant(instituteId)
    .select('_id authorId content postId parentCommentId')
    .lean();
  if (!comment) throw AppError.notFound('Target comment not found.');
  return { targetAuthorId: comment.authorId, targetSnippet: (comment.content || '').slice(0, 280), doc: comment };
};

const submitReport = async (access, communityId, rawBody) => {
  const { community } = await resolveCommunityAccess(access, communityId, PERMISSIONS.COMMUNITY_REPORT);
  const input = parse(createReportSchema, rawBody);

  if (community.status !== COMMUNITY_STATUS.ACTIVE) {
    throw AppError.conflict('Reporting is paused while this community is locked or inactive.', {
      code: community.status === COMMUNITY_STATUS.LOCKED ? 'COMMUNITY_LOCKED' : 'COMMUNITY_INACTIVE',
    });
  }

  const target = await resolveReportTarget({
    instituteId: access.instituteId,
    communityId: community._id,
    targetType: input.targetType,
    targetId: input.targetId,
  });

  if (String(target.targetAuthorId) === String(access.userId)) {
    throw AppError.badRequest('You cannot report your own content.', { code: 'CANNOT_REPORT_OWN_CONTENT' });
  }

  let report;
  try {
    report = await CommunityReport.create({
      instituteId: access.instituteId,
      communityId: community._id,
      batchId: community.batchId,
      targetType: input.targetType,
      targetId: target.doc._id,
      targetAuthorId: target.targetAuthorId,
      targetSnippet: target.targetSnippet,
      reporterId: access.userId,
      reason: input.reason,
      description: input.description || '',
    });
  } catch (err) {
    if (err && err.code === 11000) {
      throw AppError.conflict('You already have a pending report for this content.', {
        code: 'REPORT_ALREADY_PENDING',
      });
    }
    throw err;
  }

  await recordModerationLog({
    instituteId: access.instituteId,
    communityId: community._id,
    batchId: community.batchId,
    targetType: input.targetType,
    targetId: target.doc._id,
    targetUserId: target.targetAuthorId,
    action: 'REPORT_SUBMITTED',
    reason: input.reason,
    access,
    meta: { reportId: String(report._id) },
  });

  return {
    report: {
      id: String(report._id),
      communityId: String(report.communityId),
      targetType: report.targetType,
      targetId: String(report.targetId),
      reason: report.reason,
      description: report.description,
      status: report.status,
      createdAt: report.createdAt,
    },
  };
};

const listModerationQueue = async (access, communityId, rawQuery = {}) => {
  const { community } = await resolveCommunityAccess(access, communityId, PERMISSIONS.COMMUNITY_MODERATE);
  const query = parse(moderationQueueQuerySchema, rawQuery);

  const filter = { communityId: community._id };
  if (query.status) filter.status = query.status;

  const [total, pendingCount, reportsRaw, logsRaw] = await Promise.all([
    CommunityReport.countDocuments(filter).byTenant(access.instituteId),
    CommunityReport.countDocuments({ communityId: community._id, status: REPORT_STATUS.PENDING }).byTenant(
      access.instituteId
    ),
    CommunityReport.find(filter)
      .byTenant(access.instituteId)
      .sort({ status: 1, createdAt: -1 })
      .skip((query.page - 1) * query.limit)
      .limit(query.limit)
      .lean(),
    CommunityModerationLog.find({ communityId: community._id })
      .byTenant(access.instituteId)
      .sort({ createdAt: -1 })
      .limit(30)
      .lean(),
  ]);

  const userIds = new Set();
  for (const r of reportsRaw) {
    if (r.reporterId) userIds.add(String(r.reporterId));
    if (r.targetAuthorId) userIds.add(String(r.targetAuthorId));
    if (r.reviewedBy) userIds.add(String(r.reviewedBy));
  }
  for (const l of logsRaw) {
    if (l.moderatorId) userIds.add(String(l.moderatorId));
    if (l.targetUserId) userIds.add(String(l.targetUserId));
  }

  const users = userIds.size
    ? await User.find({ _id: { $in: [...userIds] }, instituteId: access.instituteId })
        .select('fullName role profile.avatarUrl')
        .lean()
    : [];
  const userMap = new Map(users.map((u) => [String(u._id), sanitizeAuthor(u)]));

  const reports = reportsRaw.map((r) => ({
    id: String(r._id),
    targetType: r.targetType,
    targetId: String(r.targetId),
    targetSnippet: r.targetSnippet || '',
    targetAuthor: userMap.get(String(r.targetAuthorId)) || sanitizeAuthor(null),
    reporter: userMap.get(String(r.reporterId)) || sanitizeAuthor(null),
    reason: r.reason,
    description: r.description || '',
    status: r.status,
    reviewedBy: r.reviewedBy ? userMap.get(String(r.reviewedBy)) || null : null,
    reviewedAt: r.reviewedAt || null,
    resolutionNote: r.resolutionNote || '',
    createdAt: r.createdAt,
  }));

  const logs = logsRaw.map((l) => ({
    id: String(l._id),
    targetType: l.targetType,
    targetId: String(l.targetId),
    targetUser: l.targetUserId ? userMap.get(String(l.targetUserId)) || null : null,
    moderator: l.moderatorId ? userMap.get(String(l.moderatorId)) || null : null,
    action: l.action,
    reason: l.reason || '',
    createdAt: l.createdAt,
  }));

  return {
    pendingCount,
    reports,
    logs,
    pagination: {
      page: query.page,
      limit: query.limit,
      total,
      pages: Math.max(1, Math.ceil(total / query.limit)),
    },
  };
};

const removeModeratedTarget = async ({ access, community, report, note }) => {
  const now = new Date();
  if (report.targetType === 'post') {
    const post = await CommunityPost.findOne({ _id: report.targetId, communityId: community._id }).byTenant(
      access.instituteId
    );
    if (post && post.status === POST_STATUS.ACTIVE) {
      post.status = POST_STATUS.REMOVED;
      post.isPinned = false;
      post.pinnedAt = null;
      post.removedAt = now;
      post.removedBy = access.userId;
      post.removalReason = note || report.reason;
      post.updatedBy = access.userId;
      await post.save();

      await Promise.all([
        CommunityComment.updateMany(
          { postId: post._id, status: COMMENT_STATUS.ACTIVE },
          { $set: { status: COMMENT_STATUS.REMOVED, removedAt: now, removedBy: access.userId } }
        ).byTenant(access.instituteId),
        Community.updateOne(
          { _id: community._id, postCount: { $gt: 0 } },
          { $inc: { postCount: -1 } },
          { timestamps: false }
        ).byTenant(access.instituteId),
        cleanupPostAttachments({ instituteId: access.instituteId, postId: post._id }),
      ]);
    }
    return;
  }

  const comment = await CommunityComment.findOne({ _id: report.targetId, communityId: community._id }).byTenant(
    access.instituteId
  );
  if (comment && comment.status === COMMENT_STATUS.ACTIVE) {
    comment.status = COMMENT_STATUS.REMOVED;
    comment.removedAt = now;
    comment.removedBy = access.userId;
    comment.removalReason = note || report.reason;
    comment.updatedBy = access.userId;
    await comment.save();

    if (!comment.parentCommentId) {
      await CommunityComment.updateMany(
        { parentCommentId: comment._id, status: COMMENT_STATUS.ACTIVE },
        { $set: { status: COMMENT_STATUS.REMOVED, removedAt: now, removedBy: access.userId } }
      ).byTenant(access.instituteId);
    }

    const remainingActive = await CommunityComment.countDocuments({
      postId: comment.postId,
      status: COMMENT_STATUS.ACTIVE,
    }).byTenant(access.instituteId);
    await CommunityPost.updateOne(
      { _id: comment.postId },
      { $set: { commentCount: remainingActive } },
      { timestamps: false }
    ).byTenant(access.instituteId);

    if (comment.parentCommentId) {
      const remainingReplies = await CommunityComment.countDocuments({
        parentCommentId: comment.parentCommentId,
        status: COMMENT_STATUS.ACTIVE,
      }).byTenant(access.instituteId);
      await CommunityComment.updateOne(
        { _id: comment.parentCommentId },
        { $set: { replyCount: remainingReplies } },
        { timestamps: false }
      ).byTenant(access.instituteId);
    }
  }
};

const reviewReport = async (access, communityId, reportId, rawBody) => {
  const { community } = await resolveCommunityAccess(access, communityId, PERMISSIONS.COMMUNITY_MODERATE);
  parse(objectIdSchema, reportId);
  const input = parse(reviewReportSchema, rawBody);

  const report = await CommunityReport.findOne({ _id: reportId, communityId: community._id }).byTenant(
    access.instituteId
  );
  if (!report) throw AppError.notFound('Report not found.');
  if (report.status !== REPORT_STATUS.PENDING) {
    throw AppError.conflict('This report has already been reviewed.', { code: 'REPORT_ALREADY_REVIEWED' });
  }

  const now = new Date();
  const note = input.resolutionNote || '';

  if (input.action === 'dismiss') {
    report.status = REPORT_STATUS.DISMISSED;
    report.reviewedBy = access.userId;
    report.reviewedAt = now;
    report.resolutionNote = note;
    await report.save();

    await recordModerationLog({
      instituteId: access.instituteId,
      communityId: community._id,
      batchId: community.batchId,
      targetType: 'report',
      targetId: report._id,
      targetUserId: report.targetAuthorId,
      action: 'REPORT_DISMISSED',
      reason: note || report.reason,
      access,
    });
  } else if (input.action === 'warn_author') {
    report.status = REPORT_STATUS.AUTHOR_WARNED;
    report.reviewedBy = access.userId;
    report.reviewedAt = now;
    report.resolutionNote = note;
    await report.save();

    await recordModerationLog({
      instituteId: access.instituteId,
      communityId: community._id,
      batchId: community.batchId,
      targetType: 'user',
      targetId: report.targetAuthorId,
      targetUserId: report.targetAuthorId,
      action: 'USER_WARNED',
      reason: note || `Warned for ${report.reason}`,
      access,
      meta: { reportId: String(report._id) },
    });
  } else {
    await removeModeratedTarget({ access, community, report, note });
    report.status = REPORT_STATUS.CONTENT_REMOVED;
    report.reviewedBy = access.userId;
    report.reviewedAt = now;
    report.resolutionNote = note;
    await report.save();

    await recordModerationLog({
      instituteId: access.instituteId,
      communityId: community._id,
      batchId: community.batchId,
      targetType: report.targetType,
      targetId: report.targetId,
      targetUserId: report.targetAuthorId,
      action: 'REPORT_CONTENT_REMOVED',
      reason: note || report.reason,
      access,
      meta: { reportId: String(report._id) },
    });

    if (input.action === 'remove_and_warn') {
      await recordModerationLog({
        instituteId: access.instituteId,
        communityId: community._id,
        batchId: community.batchId,
        targetType: 'user',
        targetId: report.targetAuthorId,
        targetUserId: report.targetAuthorId,
        action: 'USER_WARNED',
        reason: note || `Content removed and author warned (${report.reason})`,
        access,
        meta: { reportId: String(report._id) },
      });
    }
  }

  return {
    report: {
      id: String(report._id),
      status: report.status,
      reviewedAt: report.reviewedAt,
      resolutionNote: report.resolutionNote,
    },
  };
};

module.exports = {
  submitReport,
  listModerationQueue,
  reviewReport,
};
