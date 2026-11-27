// server/src/routes/notification.routes.js
// Express routes for Notification Management System (Module 25).

const express = require('express');
const { protect } = require('../middleware/auth.middleware');
const { resolveAccess, requirePermission } = require('../middleware/access.middleware');
const { PERMISSIONS } = require('../authorization/permissions');
const noStore = require('../middleware/noStore');
const notificationController = require('../controllers/notification.controller');

const router = express.Router();

// All notification endpoints require authenticated tenant access and noStore
router.use(noStore, protect, resolveAccess);

// Unread count (read permission)
router.get('/unread-count', requirePermission(PERMISSIONS.NOTIFICATION_READ), notificationController.getMyUnreadCount);

// User preferences
router.get('/preferences', requirePermission(PERMISSIONS.NOTIFICATION_READ), notificationController.getMyPreferences);
router.put('/preferences', requirePermission(PERMISSIONS.NOTIFICATION_MANAGE), notificationController.updateMyPreferences);

// Web Push subscription endpoints
router.post('/push/subscribe', requirePermission(PERMISSIONS.NOTIFICATION_MANAGE), notificationController.subscribePush);
router.post('/push/unsubscribe', requirePermission(PERMISSIONS.NOTIFICATION_MANAGE), notificationController.unsubscribePush);

// Bulk actions
router.post('/mark-all-read', requirePermission(PERMISSIONS.NOTIFICATION_MANAGE), notificationController.markAllMyNotificationsRead);

// Staff manual notification broadcast
router.post('/send', requirePermission(PERMISSIONS.NOTIFICATION_SEND), notificationController.sendBroadcastNotification);

// Notification item actions
router.patch('/:id/read', requirePermission(PERMISSIONS.NOTIFICATION_MANAGE), notificationController.markNotificationRead);
router.patch('/:id/archive', requirePermission(PERMISSIONS.NOTIFICATION_MANAGE), notificationController.archiveMyNotification);
router.delete('/:id', requirePermission(PERMISSIONS.NOTIFICATION_MANAGE), notificationController.deleteMyNotification);

// List my notifications
router.get('/', requirePermission(PERMISSIONS.NOTIFICATION_READ), notificationController.listMyNotifications);

module.exports = router;
