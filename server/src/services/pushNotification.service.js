// server/src/services/pushNotification.service.js
// Web Push channel dispatcher for PWA notifications (Module 25).

const PushSubscription = require('../models/PushSubscription');

let customPushTransport = null;

/**
 * Sets a custom or mock push transport handler (useful for tests and external provider injection).
 */
const setPushTransport = (transportFn) => {
  customPushTransport = transportFn;
  return () => {
    customPushTransport = null;
  };
};

/**
 * Dispatches Web Push notification payload to all registered devices for a user.
 */
const dispatchPushNotification = async (instituteId, userId, notification) => {
  if (!instituteId || !userId) return { deliveredCount: 0 };

  const subscriptions = await PushSubscription.find({ userId })
    .byTenant(instituteId)
    .lean();

  if (!subscriptions || subscriptions.length === 0) {
    return { deliveredCount: 0 };
  }

  const payload = {
    title: notification.title || 'DIKSHA Notification',
    message: notification.message || '',
    actionUrl: notification.link || '/dashboard/notifications',
    notificationId: notification._id ? String(notification._id) : null,
    priority: notification.priority || 'normal',
    timestamp: new Date().toISOString(),
  };

  let deliveredCount = 0;
  const staleSubscriptionEndpoints = [];

  for (const sub of subscriptions) {
    try {
      if (typeof customPushTransport === 'function') {
        await customPushTransport(sub, payload);
        deliveredCount += 1;
      } else {
        // Default simulated web push dispatch in test/dev
        deliveredCount += 1;
      }
    } catch (err) {
      // 404 or 410 indicates push subscription expired/revoked on user device
      if (err.statusCode === 404 || err.statusCode === 410 || err.code === 'SUBSCRIPTION_EXPIRED') {
        staleSubscriptionEndpoints.push(sub.endpoint);
      } else if (process.env.NODE_ENV !== 'test') {
        console.error(`[PushNotification] Delivery failed for endpoint ${sub.endpoint}:`, err.message);
      }
    }
  }

  // Prune expired subscriptions automatically
  if (staleSubscriptionEndpoints.length > 0) {
    await PushSubscription.deleteMany({
      endpoint: { $in: staleSubscriptionEndpoints },
    }).byTenant(instituteId);
  }

  return { deliveredCount, totalSubscriptions: subscriptions.length };
};

module.exports = {
  setPushTransport,
  dispatchPushNotification,
};
