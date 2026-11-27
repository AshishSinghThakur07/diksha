// server/src/routes/community.routes.js
// Authenticated, tenant-isolated REST routes for Batch Communities (/api/communities, Module 20).

const express = require('express');
const { protect } = require('../middleware/auth.middleware');
const { resolveAccess, requirePermission } = require('../middleware/access.middleware');
const { PERMISSIONS } = require('../authorization/permissions');
const noStore = require('../middleware/noStore');
const { uploadMiddleware } = require('../services/communityAttachments.service');
const ctrl = require('../controllers/community.controller');

const router = express.Router();

router.use(noStore, protect, resolveAccess);

// Read endpoints validate either COMMUNITY_READ or PARENT COMMUNITY_READ_CHILD_FEED (+ opt-in policy) in service layer
router.get('/', ctrl.listCommunities);
router.get('/:communityId', ctrl.getCommunityDetails);
router.patch('/:communityId', requirePermission(PERMISSIONS.COMMUNITY_MANAGE), ctrl.updateCommunity);

router.get('/:communityId/feed', ctrl.getFeed);
router.post('/:communityId/posts', requirePermission(PERMISSIONS.COMMUNITY_POST), ctrl.createPost);
router.get('/:communityId/posts/:postId', ctrl.getPostById);
router.patch('/:communityId/posts/:postId', requirePermission(PERMISSIONS.COMMUNITY_POST), ctrl.updatePost);
router.delete('/:communityId/posts/:postId', requirePermission(PERMISSIONS.COMMUNITY_POST), ctrl.deletePost);

router.post('/:communityId/posts/:postId/attachments', requirePermission(PERMISSIONS.COMMUNITY_POST), uploadMiddleware, ctrl.uploadAttachment);
router.get('/:communityId/attachments/:attachmentId/download', ctrl.downloadAttachment);
router.delete('/:communityId/posts/:postId/attachments/:attachmentId', requirePermission(PERMISSIONS.COMMUNITY_POST), ctrl.deleteAttachment);

router.get('/:communityId/posts/:postId/comments', ctrl.listComments);
router.post('/:communityId/posts/:postId/comments', requirePermission(PERMISSIONS.COMMUNITY_COMMENT), ctrl.createComment);
router.patch('/:communityId/comments/:commentId', requirePermission(PERMISSIONS.COMMUNITY_COMMENT), ctrl.updateComment);
router.delete('/:communityId/comments/:commentId', requirePermission(PERMISSIONS.COMMUNITY_COMMENT), ctrl.deleteComment);

router.post('/:communityId/reactions', requirePermission(PERMISSIONS.COMMUNITY_REACT), ctrl.upsertReaction);
router.delete('/:communityId/reactions', requirePermission(PERMISSIONS.COMMUNITY_REACT), ctrl.removeReaction);

router.post('/:communityId/reports', requirePermission(PERMISSIONS.COMMUNITY_REPORT), ctrl.submitReport);
router.get('/:communityId/moderation', requirePermission(PERMISSIONS.COMMUNITY_MODERATE), ctrl.listModerationQueue);
router.patch('/:communityId/moderation/:reportId', requirePermission(PERMISSIONS.COMMUNITY_MODERATE), ctrl.reviewReport);

module.exports = router;
