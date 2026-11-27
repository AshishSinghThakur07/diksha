// server/src/routes/announcement.routes.js
// Announcements Management REST API — mounted at /api/announcements (Module 19).

const express = require('express');
const { protect } = require('../middleware/auth.middleware');
const { resolveAccess, requirePermission } = require('../middleware/access.middleware');
const { PERMISSIONS } = require('../authorization/permissions');
const noStore = require('../middleware/noStore');
const { uploadMiddleware } = require('../services/announcementAttachments.service');
const controller = require('../controllers/announcement.controller');

const router = express.Router();

router.use(noStore, protect, resolveAccess);

// Named feed/query endpoints MUST be mounted before parameterized /:id routes
router.get('/meta',         requirePermission(PERMISSIONS.ANNOUNCEMENT_READ),   controller.getMetadata);
router.get('/my-feed',      requirePermission(PERMISSIONS.ANNOUNCEMENT_READ),   controller.getMyFeed);
router.get('/unread-count', requirePermission(PERMISSIONS.ANNOUNCEMENT_READ),   controller.getUnreadCount);
router.get('/scheduled',    requirePermission(PERMISSIONS.ANNOUNCEMENT_CREATE), controller.listScheduled);

router.post('/',   requirePermission(PERMISSIONS.ANNOUNCEMENT_CREATE), controller.create);
router.get('/',    requirePermission(PERMISSIONS.ANNOUNCEMENT_CREATE), controller.listAll);
router.get('/:id', requirePermission(PERMISSIONS.ANNOUNCEMENT_READ),   controller.getById);
router.patch('/:id',  requirePermission(PERMISSIONS.ANNOUNCEMENT_UPDATE), controller.update);
router.delete('/:id', requirePermission(PERMISSIONS.ANNOUNCEMENT_DELETE), controller.remove);

router.post('/:id/publish',     requirePermission(PERMISSIONS.ANNOUNCEMENT_PUBLISH), controller.publish);
router.post('/:id/archive',     requirePermission(PERMISSIONS.ANNOUNCEMENT_ARCHIVE), controller.archive);
router.post('/:id/read',        requirePermission(PERMISSIONS.ANNOUNCEMENT_READ),    controller.markRead);
router.post('/:id/acknowledge', requirePermission(PERMISSIONS.ANNOUNCEMENT_READ),    controller.acknowledge);

router.get('/:id/receipts',  requirePermission(PERMISSIONS.ANNOUNCEMENT_VIEW_RECEIPTS), controller.getReceipts);
router.get('/:id/analytics', requirePermission(PERMISSIONS.ANNOUNCEMENT_VIEW_RECEIPTS), controller.getReceipts);

router.post(
  '/:id/attachments',
  requirePermission(PERMISSIONS.ANNOUNCEMENT_UPDATE),
  uploadMiddleware,
  controller.uploadAttachment
);
router.get(
  '/:id/attachments/:attachmentId/download',
  requirePermission(PERMISSIONS.ANNOUNCEMENT_READ),
  controller.downloadAttachment
);
router.delete(
  '/:id/attachments/:attachmentId',
  requirePermission(PERMISSIONS.ANNOUNCEMENT_UPDATE),
  controller.deleteAttachment
);

module.exports = router;
