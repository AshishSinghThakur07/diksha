// server/src/services/notification.service.js
// Core business logic for Notification Management System (Module 25).

const Notification = require('../models/Notification');
const NotificationPreference = require('../models/NotificationPreference');
const PushSubscription = require('../models/PushSubscription');
const AppError = require('../utils/AppError');
const pushNotificationService = require('./pushNotification.service');
const emailNotificationService = require('./emailNotification.service');

const DEFAULT_PREFERENCES = Object.freeze({
  channels: {
    inApp: true,
    push:  true,
    email: true,
  },
  categories: {
    announcement:   true,
    assignment:     true,
    assessment:     true,
    study_material: true,
    attendance:     true,
    system:         true,
  },
  quietHours: {
    enabled:  false,
    start:    '22:00',
    end:      '07:00',
    timezone: 'Asia/Kolkata',
  },
});

/**
 * Evaluates whether quiet hours are active given the preference and current date.
 */
const isQuietHoursActive = (quietHours, date = new Date()) => {
  if (!quietHours || !quietHours.enabled) return false;
  try {
    const tz = quietHours.timezone || 'Asia/Kolkata';
    const formatter = new Intl.DateTimeFormat('en-GB', {
      timeZone: tz,
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    });
    const currentTimeStr = formatter.format(date); // "HH:mm"
    const startStr = quietHours.start || '22:00';
    const endStr = quietHours.end || '07:00';

    if (startStr <= endStr) {
      return currentTimeStr >= startStr && currentTimeStr <= endStr;
    }
    // Crosses midnight (e.g. 22:00 to 07:00)
    return currentTimeStr >= startStr || currentTimeStr <= endStr;
  } catch {
    return false;
  }
};

/**
 * Creates a single notification honoring user preferences, deduplication and quiet hours.
 */
const createNotification = async (instituteId, payload) => {
  const {
    recipientUserId,
    senderUserId = null,
    category = Notification.NOTIFICATION_CATEGORY.SYSTEM,
    title,
    message,
    priority = Notification.NOTIFICATION_PRIORITY.NORMAL,
    link = null,
    metadata = {},
    channels = [Notification.NOTIFICATION_CHANNEL.IN_APP],
    clientRequestId = null,
  } = payload;

  if (!instituteId || !recipientUserId || !title || !message) {
    throw AppError.badRequest('instituteId, recipientUserId, title, and message are required');
  }

  // 1. Check user preferences
  const pref = await NotificationPreference.findOne({ userId: recipientUserId })
    .byTenant(instituteId)
    .lean();
  const effectivePref = pref || DEFAULT_PREFERENCES;

  // If category is disabled and priority is not urgent, suppress creation
  const categoryAllowed = effectivePref.categories?.[category] ?? true;
  if (!categoryAllowed && priority !== Notification.NOTIFICATION_PRIORITY.URGENT) {
    return null;
  }

  // 2. Evaluate channel eligibility
  const inQuietHours = isQuietHoursActive(effectivePref.quietHours);
  const allowedChannels = channels.filter((ch) => {
    // If quiet hours is active and priority is not urgent, suppress external interruptive channels (push, email)
    if (inQuietHours && priority !== Notification.NOTIFICATION_PRIORITY.URGENT) {
      if (ch === Notification.NOTIFICATION_CHANNEL.PUSH || ch === Notification.NOTIFICATION_CHANNEL.EMAIL) {
        return false;
      }
    }
    if (ch === Notification.NOTIFICATION_CHANNEL.IN_APP) {
      return effectivePref.channels?.inApp ?? true;
    }
    if (ch === Notification.NOTIFICATION_CHANNEL.PUSH) {
      return effectivePref.channels?.push ?? true;
    }
    if (ch === Notification.NOTIFICATION_CHANNEL.EMAIL) {
      return effectivePref.channels?.email ?? true;
    }
    return true;
  });

  if (allowedChannels.length === 0) {
    // If no channels allowed and not urgent, return null
    if (priority !== Notification.NOTIFICATION_PRIORITY.URGENT) return null;
    allowedChannels.push(Notification.NOTIFICATION_CHANNEL.IN_APP);
  }

  // 3. Create Notification record
  try {
    const doc = await Notification.create({
      instituteId,
      recipientUserId,
      senderUserId,
      category,
      title,
      message,
      priority,
      link,
      metadata,
      channels: allowedChannels,
      clientRequestId: clientRequestId || null,
    });
    // 4. Multi-channel dispatch (non-blocking)
    if (allowedChannels.includes(Notification.NOTIFICATION_CHANNEL.PUSH)) {
      pushNotificationService.dispatchPushNotification(instituteId, recipientUserId, doc).catch((err) => {
        if (process.env.NODE_ENV !== 'test') {
          console.error('[NotificationService] Push dispatch failed:', err.message);
        }
      });
    }
    if (allowedChannels.includes(Notification.NOTIFICATION_CHANNEL.EMAIL)) {
      emailNotificationService.dispatchEmailNotification(instituteId, recipientUserId, doc).catch((err) => {
        if (process.env.NODE_ENV !== 'test') {
          console.error('[NotificationService] Email dispatch failed:', err.message);
        }
      });
    }

    return doc;
  } catch (err) {
    // Handle duplicate clientRequestId idempotently
    if (err.code === 11000 && clientRequestId) {
      return Notification.findOne({ recipientUserId, clientRequestId })
        .byTenant(instituteId);
    }
    throw err;
  }
};

/**
 * Lists notifications for a given user with pagination, filter and unread counter.
 */
const listUserNotifications = async (instituteId, recipientUserId, query = {}) => {
  const page = Math.max(1, Number(query.page) || 1);
  const limit = Math.min(100, Math.max(1, Number(query.limit) || 20));
  const skip = (page - 1) * limit;

  const filter = {
    recipientUserId,
    archived: Boolean(query.archived),
  };

  if (query.unreadOnly) {
    filter.read = false;
  }
  if (query.category) {
    filter.category = query.category;
  }
  if (query.priority) {
    filter.priority = query.priority;
  }

  const [notifications, total, unreadCount] = await Promise.all([
    Notification.find(filter)
      .byTenant(instituteId)
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    Notification.countDocuments(filter).byTenant(instituteId),
    Notification.countDocuments({
      recipientUserId,
      read: false,
      archived: false,
    }).byTenant(instituteId),
  ]);

  return {
    notifications,
    total,
    page,
    limit,
    totalPages: Math.ceil(total / limit) || 1,
    unreadCount,
  };
};

/**
 * Returns fast unread notification count for badge counters.
 */
const getUnreadCount = async (instituteId, recipientUserId) => {
  const unreadCount = await Notification.countDocuments({
    recipientUserId,
    read: false,
    archived: false,
  }).byTenant(instituteId);
  return { unreadCount };
};

/**
 * Marks a single notification as read.
 */
const markAsRead = async (instituteId, recipientUserId, notificationId) => {
  const notif = await Notification.findOne({
    _id: notificationId,
    recipientUserId,
  }).byTenant(instituteId);

  if (!notif) {
    throw AppError.notFound('Notification not found');
  }

  if (!notif.read) {
    notif.read = true;
    notif.readAt = new Date();
    await notif.save();
  }

  return notif;
};

/**
 * Marks all unread notifications as read for current user.
 */
const markAllAsRead = async (instituteId, recipientUserId, category = null) => {
  const filter = {
    recipientUserId,
    read: false,
  };
  if (category) {
    filter.category = category;
  }

  const result = await Notification.updateMany(filter, {
    $set: { read: true, readAt: new Date() },
  }).byTenant(instituteId);

  return { modifiedCount: result.modifiedCount };
};

/**
 * Archives a single notification.
 */
const archiveNotification = async (instituteId, recipientUserId, notificationId) => {
  const notif = await Notification.findOne({
    _id: notificationId,
    recipientUserId,
  }).byTenant(instituteId);

  if (!notif) {
    throw AppError.notFound('Notification not found');
  }

  notif.archived = true;
  notif.archivedAt = new Date();
  await notif.save();

  return notif;
};

/**
 * Permanently deletes a single notification.
 */
const deleteNotification = async (instituteId, recipientUserId, notificationId) => {
  const result = await Notification.deleteOne({
    _id: notificationId,
    recipientUserId,
  }).byTenant(instituteId);

  if (result.deletedCount === 0) {
    throw AppError.notFound('Notification not found');
  }

  return { success: true };
};

/**
 * Retrieves preferences for a user, or default structure.
 */
const getUserPreferences = async (instituteId, userId) => {
  const pref = await NotificationPreference.findOne({ userId })
    .byTenant(instituteId)
    .lean();
  if (!pref) {
    return {
      instituteId,
      userId,
      ...DEFAULT_PREFERENCES,
    };
  }
  return pref;
};

/**
 * Updates or creates notification preferences for a user.
 */
const updateUserPreferences = async (instituteId, userId, patch) => {
  const updateDoc = {};
  if (patch.channels) {
    for (const [k, v] of Object.entries(patch.channels)) {
      updateDoc[`channels.${k}`] = v;
    }
  }
  if (patch.categories) {
    for (const [k, v] of Object.entries(patch.categories)) {
      updateDoc[`categories.${k}`] = v;
    }
  }
  if (patch.quietHours) {
    for (const [k, v] of Object.entries(patch.quietHours)) {
      updateDoc[`quietHours.${k}`] = v;
    }
  }

  const updated = await NotificationPreference.findOneAndUpdate(
    { userId },
    { $set: updateDoc },
    { new: true, upsert: true, runValidators: true, setDefaultsOnInsert: true }
  )
    .byTenant(instituteId)
    .lean();

  return updated;
};

/**
 * Registers or updates a Web Push subscription.
 */
const registerPushSubscription = async (instituteId, userId, payload) => {
  const { endpoint, keys, userAgent = '' } = payload;
  const sub = await PushSubscription.findOneAndUpdate(
    { userId, endpoint },
    {
      $set: {
        keys,
        userAgent,
        lastUsedAt: new Date(),
      },
    },
    { new: true, upsert: true, runValidators: true }
  )
    .byTenant(instituteId)
    .lean();

  return sub;
};

/**
 * Removes a Web Push subscription.
 */
const removePushSubscription = async (instituteId, userId, endpoint) => {
  await PushSubscription.deleteOne({ userId, endpoint }).byTenant(instituteId);
  return { success: true };
};

/**
 * Staff manual dispatch / broadcast to multiple users.
 */
const sendManualNotification = async (instituteId, senderUserId, payload) => {
  const { recipientUserIds, ...rest } = payload;
  let sentCount = 0;

  for (const recipientId of recipientUserIds) {
    try {
      const created = await createNotification(instituteId, {
        ...rest,
        recipientUserId: recipientId,
        senderUserId,
      });
      if (created) sentCount += 1;
    } catch (err) {
      if (process.env.NODE_ENV !== 'test') {
        console.error(`[NotificationService] Failed to dispatch to ${recipientId}:`, err.message);
      }
    }
  }

  return {
    sentCount,
    recipientCount: recipientUserIds.length,
  };
};

module.exports = {
  isQuietHoursActive,
  createNotification,
  listUserNotifications,
  getUnreadCount,
  markAsRead,
  markAllAsRead,
  archiveNotification,
  deleteNotification,
  getUserPreferences,
  updateUserPreferences,
  registerPushSubscription,
  removePushSubscription,
  sendManualNotification,
  DEFAULT_PREFERENCES,
};
