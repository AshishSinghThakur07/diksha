// server/src/services/announcementHooks.service.js
// Clean domain event boundary for Module 25 (Notifications).
// Module 19 invokes these non-blocking hooks on lifecycle transitions without bundling duplicate external messaging SDKs.

const listeners = {
  published: new Set(),
  scheduled: new Set(),
  acknowledged: new Set(),
};

const registerAnnouncementHook = (eventName, handler) => {
  if (!listeners[eventName] || typeof handler !== 'function') return () => {};
  listeners[eventName].add(handler);
  return () => listeners[eventName].delete(handler);
};

const emitHook = async (eventName, payload) => {
  const handlers = [...(listeners[eventName] || [])];
  for (const fn of handlers) {
    try {
      await fn(payload);
    } catch (err) {
      if (process.env.NODE_ENV !== 'test') {
        console.error(`[AnnouncementHook] Handler failed for ${eventName}:`, err.message);
      }
    }
  }
};

const onAnnouncementPublished = (announcement) =>
  emitHook('published', {
    instituteId: String(announcement.instituteId),
    announcementId: String(announcement._id),
    audienceType: announcement.audienceType,
    priority: announcement.priority,
    requiresAcknowledgement: Boolean(announcement.requiresAcknowledgement),
    publishedAt: announcement.publishedAt || new Date(),
  });

const onAnnouncementScheduled = (announcement) =>
  emitHook('scheduled', {
    instituteId: String(announcement.instituteId),
    announcementId: String(announcement._id),
    scheduledAt: announcement.scheduledAt,
  });

const onAnnouncementAcknowledged = ({ instituteId, announcementId, userId, acknowledgedAt }) =>
  emitHook('acknowledged', {
    instituteId: String(instituteId),
    announcementId: String(announcementId),
    userId: String(userId),
    acknowledgedAt,
  });

module.exports = {
  registerAnnouncementHook,
  onAnnouncementPublished,
  onAnnouncementScheduled,
  onAnnouncementAcknowledged,
};
