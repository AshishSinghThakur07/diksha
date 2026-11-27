// server/src/services/emailNotification.service.js
// Transactional and digest email notification channel dispatcher (Module 25).

const User = require('../models/User');

let customEmailTransport = null;

/**
 * Sets a custom or mock email transport handler.
 */
const setEmailTransport = (transportFn) => {
  customEmailTransport = transportFn;
  return () => {
    customEmailTransport = null;
  };
};

/**
 * Dispatches an email notification to the recipient user.
 */
const dispatchEmailNotification = async (instituteId, userId, notification) => {
  if (!instituteId || !userId) return { success: false, reason: 'Missing parameters' };

  const user = await User.findById(userId).select('email fullName status').lean();
  if (!user || !user.email || user.status !== 'active') {
    return { success: false, reason: 'Inactive user or missing email' };
  }

  const emailPayload = {
    to: user.email,
    recipientName: user.fullName || 'User',
    subject: `[DIKSHA] ${notification.title}`,
    category: notification.category,
    priority: notification.priority,
    message: notification.message,
    actionUrl: notification.link || null,
    sentAt: new Date(),
  };

  try {
    if (typeof customEmailTransport === 'function') {
      await customEmailTransport(emailPayload);
    }
    return { success: true, to: user.email };
  } catch (err) {
    if (process.env.NODE_ENV !== 'test') {
      console.error(`[EmailNotification] Dispatch failed for ${user.email}:`, err.message);
    }
    return { success: false, error: err.message };
  }
};

module.exports = {
  setEmailTransport,
  dispatchEmailNotification,
};
