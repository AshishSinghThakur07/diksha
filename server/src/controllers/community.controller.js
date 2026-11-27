// server/src/controllers/community.controller.js
// HTTP request/response handlers for Batch Communities & Discussions (/api/communities, Module 20).

const communityService = require('../services/community.service');
const communityCommentService = require('../services/communityComment.service');
const communityReactionService = require('../services/communityReaction.service');
const communityModerationService = require('../services/communityModeration.service');

const handle = (fn) => (req, res, next) => Promise.resolve(fn(req, res)).catch(next);

const listCommunities = handle(async (req, res) => {
  const data = await communityService.listAccessibleCommunities(req.access, req.query);
  res.status(200).json({ success: true, data });
});

const getCommunityDetails = handle(async (req, res) => {
  const data = await communityService.getCommunityDetails(req.access, req.params.communityId);
  res.status(200).json({ success: true, data });
});

const updateCommunity = handle(async (req, res) => {
  const data = await communityService.updateCommunitySettings(req.access, req.params.communityId, req.body);
  res.status(200).json({ success: true, data });
});

const getFeed = handle(async (req, res) => {
  const data = await communityService.getCommunityFeed(req.access, req.params.communityId, req.query);
  res.status(200).json({ success: true, data });
});

const createPost = handle(async (req, res) => {
  const data = await communityService.createPost(req.access, req.params.communityId, req.body);
  res.status(data.deduplicated ? 200 : 201).json({ success: true, data });
});

const getPostById = handle(async (req, res) => {
  const data = await communityService.getPostById(req.access, req.params.communityId, req.params.postId);
  res.status(200).json({ success: true, data });
});

const updatePost = handle(async (req, res) => {
  const data = await communityService.updatePost(req.access, req.params.communityId, req.params.postId, req.body);
  res.status(200).json({ success: true, data });
});

const deletePost = handle(async (req, res) => {
  const data = await communityService.deletePost(req.access, req.params.communityId, req.params.postId, req.body);
  res.status(200).json({ success: true, data });
});

const uploadAttachment = handle(async (req, res) => {
  const attachment = await communityService.uploadPostAttachment(
    req.access,
    req.params.communityId,
    req.params.postId,
    req.file
  );
  res.status(201).json({ success: true, data: { attachment } });
});

const downloadAttachment = handle(async (req, res) => {
  const doc = await communityService.downloadPostAttachment(
    req.access,
    req.params.communityId,
    req.params.attachmentId
  );
  res.setHeader('Content-Type', doc.mimeType || 'application/octet-stream');
  res.setHeader(
    'Content-Disposition',
    `attachment; filename="${String(doc.originalName || 'attachment').replace(/"/g, '')}"`
  );
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Cache-Control', 'no-store');
  res.status(200).send(doc.binaryData);
});

const deleteAttachment = handle(async (req, res) => {
  const data = await communityService.deletePostAttachment(
    req.access,
    req.params.communityId,
    req.params.postId,
    req.params.attachmentId
  );
  res.status(200).json({ success: true, data });
});

const listComments = handle(async (req, res) => {
  const data = await communityCommentService.listComments(
    req.access,
    req.params.communityId,
    req.params.postId,
    req.query
  );
  res.status(200).json({ success: true, data });
});

const createComment = handle(async (req, res) => {
  const data = await communityCommentService.createComment(
    req.access,
    req.params.communityId,
    req.params.postId,
    req.body
  );
  res.status(data.deduplicated ? 200 : 201).json({ success: true, data });
});

const updateComment = handle(async (req, res) => {
  const data = await communityCommentService.updateComment(
    req.access,
    req.params.communityId,
    req.params.commentId,
    req.body
  );
  res.status(200).json({ success: true, data });
});

const deleteComment = handle(async (req, res) => {
  const data = await communityCommentService.deleteComment(
    req.access,
    req.params.communityId,
    req.params.commentId,
    req.body
  );
  res.status(200).json({ success: true, data });
});

const upsertReaction = handle(async (req, res) => {
  const data = await communityReactionService.upsertReaction(req.access, req.params.communityId, req.body);
  res.status(200).json({ success: true, data });
});

const removeReaction = handle(async (req, res) => {
  const payload = { ...(req.body || {}), ...(req.query || {}) };
  const data = await communityReactionService.removeReaction(req.access, req.params.communityId, payload);
  res.status(200).json({ success: true, data });
});

const submitReport = handle(async (req, res) => {
  const data = await communityModerationService.submitReport(req.access, req.params.communityId, req.body);
  res.status(201).json({ success: true, data });
});

const listModerationQueue = handle(async (req, res) => {
  const data = await communityModerationService.listModerationQueue(
    req.access,
    req.params.communityId,
    req.query
  );
  res.status(200).json({ success: true, data });
});

const reviewReport = handle(async (req, res) => {
  const data = await communityModerationService.reviewReport(
    req.access,
    req.params.communityId,
    req.params.reportId,
    req.body
  );
  res.status(200).json({ success: true, data });
});

module.exports = {
  listCommunities,
  getCommunityDetails,
  updateCommunity,
  getFeed,
  createPost,
  getPostById,
  updatePost,
  deletePost,
  uploadAttachment,
  downloadAttachment,
  deleteAttachment,
  listComments,
  createComment,
  updateComment,
  deleteComment,
  upsertReaction,
  removeReaction,
  submitReport,
  listModerationQueue,
  reviewReport,
};
