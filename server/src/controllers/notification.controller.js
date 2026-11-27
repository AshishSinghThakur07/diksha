// server/src/controllers/notification.controller.js
// Express controller for Notification Management System (Module 25).

const notificationService = require('../services/notification.service');
const {
  parse,
  notificationIdParamSchema,
  listNotificationsQuerySchema,
  updatePreferencesBodySchema,
  pushSubscriptionBodySchema,
  unsubscribePushBodySchema,
  sendNotificationBodySchema,
} = require('../validators/notification.validator');

/**
 * GET /api/notifications
 */
const listMyNotifications = async (req, res, next) => {
  try {
    const query = parse(listNotificationsQuerySchema, req.query);
    const result = await notificationService.listUserNotifications(
      req.access.instituteId,
      req.access.userId,
      query
    );

    res.status(200).json({
      success: true,
      data: result.notifications,
      meta: {
        total: result.total,
        page: result.page,
        limit: result.limit,
        totalPages: result.totalPages,
        unreadCount: result.unreadCount,
      },
    });
  } catch (err) {
    next(err);
  }
};

/**
 * GET /api/notifications/unread-count
 */
const getMyUnreadCount = async (req, res, next) => {
  try {
    const result = await notificationService.getUnreadCount(
      req.access.instituteId,
      req.access.userId
    );

    res.status(200).json({
      success: true,
      data: result,
    });
  } catch (err) {
    next(err);
  }
};

/**
 * PATCH /api/notifications/:id/read
 */
const markNotificationRead = async (req, res, next) => {
  try {
    const { id } = parse(notificationIdParamSchema, req.params);
    const notif = await notificationService.markAsRead(
      req.access.instituteId,
      req.access.userId,
      id
    );

    res.status(200).json({
      success: true,
      message: 'Notification marked as read.',
      data: notif,
    });
  } catch (err) {
    next(err);
  }
};

/**
 * POST /api/notifications/mark-all-read
 */
const markAllMyNotificationsRead = async (req, res, next) => {
  try {
    const category = req.query.category || null;
    const result = await notificationService.markAllAsRead(
      req.access.instituteId,
      req.access.userId,
      category
    );

    res.status(200).json({
      success: true,
      message: 'All notifications marked as read.',
      data: result,
    });
  } catch (err) {
    next(err);
  }
};

/**
 * PATCH /api/notifications/:id/archive
 */
const archiveMyNotification = async (req, res, next) => {
  try {
    const { id } = parse(notificationIdParamSchema, req.params);
    const notif = await notificationService.archiveNotification(
      req.access.instituteId,
      req.access.userId,
      id
    );

    res.status(200).json({
      success: true,
      message: 'Notification archived.',
      data: notif,
    });
  } catch (err) {
    next(err);
  }
};

/**
 * DELETE /api/notifications/:id
 */
const deleteMyNotification = async (req, res, next) => {
  try {
    const { id } = parse(notificationIdParamSchema, req.params);
    const result = await notificationService.deleteNotification(
      req.access.instituteId,
      req.access.userId,
      id
    );

    res.status(200).json({
      success: true,
      message: 'Notification deleted.',
      data: result,
    });
  } catch (err) {
    next(err);
  }
};

/**
 * GET /api/notifications/preferences
 */
const getMyPreferences = async (req, res, next) => {
  try {
    const pref = await notificationService.getUserPreferences(
      req.access.instituteId,
      req.access.userId
    );

    res.status(200).json({
      success: true,
      data: pref,
    });
  } catch (err) {
    next(err);
  }
};

/**
 * PUT /api/notifications/preferences
 */
const updateMyPreferences = async (req, res, next) => {
  try {
    const body = parse(updatePreferencesBodySchema, req.body);
    const updated = await notificationService.updateUserPreferences(
      req.access.instituteId,
      req.access.userId,
      body
    );

    res.status(200).json({
      success: true,
      message: 'Notification preferences updated.',
      data: updated,
    });
  } catch (err) {
    next(err);
  }
};

/**
 * POST /api/notifications/push/subscribe
 */
const subscribePush = async (req, res, next) => {
  try {
    const body = parse(pushSubscriptionBodySchema, req.body);
    const result = await notificationService.registerPushSubscription(
      req.access.instituteId,
      req.access.userId,
      body
    );

    res.status(200).json({
      success: true,
      message: 'Push subscription registered.',
      data: result,
    });
  } catch (err) {
    next(err);
  }
};

/**
 * POST /api/notifications/push/unsubscribe
 */
const unsubscribePush = async (req, res, next) => {
  try {
    const body = parse(unsubscribePushBodySchema, req.body);
    const result = await notificationService.removePushSubscription(
      req.access.instituteId,
      req.access.userId,
      body.endpoint
    );

    res.status(200).json({
      success: true,
      message: 'Push subscription removed.',
      data: result,
    });
  } catch (err) {
    next(err);
  }
};

/**
 * POST /api/notifications/send (Staff broadcast)
 */
const sendBroadcastNotification = async (req, res, next) => {
  try {
    const body = parse(sendNotificationBodySchema, req.body);
    const result = await notificationService.sendManualNotification(
      req.access.instituteId,
      req.access.userId,
      body
    );

    res.status(201).json({
      success: true,
      message: 'Notifications dispatched.',
      data: result,
    });
  } catch (err) {
    next(err);
  }
};

module.exports = {
  listMyNotifications,
  getMyUnreadCount,
  markNotificationRead,
  markAllMyNotificationsRead,
  archiveMyNotification,
  deleteMyNotification,
  getMyPreferences,
  updateMyPreferences,
  subscribePush,
  unsubscribePush,
  sendBroadcastNotification,
};
