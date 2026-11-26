// server/src/jobs/announcementScheduler.js
// Idempotent scheduled announcement publisher and expiry reconciliation worker (Module 19).
// Uses atomic per-document conditional state transitions so repeated or concurrent runs never double-publish.

const Announcement = require('../models/Announcement');
const AnnouncementEvent = require('../models/AnnouncementEvent');
const { ANNOUNCEMENT_STATUS } = Announcement;
const { onAnnouncementPublished } = require('../services/announcementHooks.service');

const lastInstituteSweepAt = new Map();
const LAZY_SWEEP_COOLDOWN_MS = 15000;
let intervalHandle = null;

/**
 * Atomically claim due scheduled announcements (status: 'scheduled' -> 'published' or 'expired')
 * and expire elapsed published announcements (`expiresAt <= now`).
 */
const reconcileAnnouncements = async ({ instituteId = null, now = new Date(), logger = console } = {}) => {
  const stats = { publishedCount: 0, expiredCount: 0, errors: 0 };

  try {
    const scopeOpt = instituteId ? (q) => q.byTenant(instituteId) : (q) => q.setOptions({ skipTenantCheck: true });

    // 1. Find candidate due scheduled items whose expiry hasn't already passed
    const dueScheduled = await scopeOpt(
      Announcement.find({
        status: ANNOUNCEMENT_STATUS.SCHEDULED,
        archivedAt: null,
        scheduledAt: { $lte: now },
        $or: [{ expiresAt: null }, { expiresAt: { $gt: now } }],
      }).select('_id instituteId scheduledAt audienceType priority requiresAcknowledgement')
    ).lean();

    for (const candidate of dueScheduled) {
      try {
        const claimed = await Announcement.findOneAndUpdate(
          {
            _id: candidate._id,
            status: ANNOUNCEMENT_STATUS.SCHEDULED,
            archivedAt: null,
            scheduledAt: { $lte: now },
          },
          {
            $set: {
              status: ANNOUNCEMENT_STATUS.PUBLISHED,
              publishedAt: candidate.scheduledAt || now,
            },
          },
          { new: true }
        ).byTenant(candidate.instituteId);

        if (claimed) {
          stats.publishedCount += 1;
          await AnnouncementEvent.create({
            instituteId: claimed.instituteId,
            announcementId: claimed._id,
            type: 'PUBLISHED',
            actorRole: 'system',
            previousStatus: ANNOUNCEMENT_STATUS.SCHEDULED,
            nextStatus: ANNOUNCEMENT_STATUS.PUBLISHED,
            note: 'Automatically published by scheduler',
          });
          await onAnnouncementPublished(claimed);
        }
      } catch (err) {
        stats.errors += 1;
        if (process.env.NODE_ENV !== 'test') {
          logger.error(`[AnnouncementScheduler] Publish transition failed for ${candidate._id}:`, err.message);
        }
      }
    }

    // 2. Expire due published OR overdue scheduled announcements past expiresAt
    const dueExpired = await scopeOpt(
      Announcement.find({
        status: { $in: [ANNOUNCEMENT_STATUS.PUBLISHED, ANNOUNCEMENT_STATUS.SCHEDULED] },
        archivedAt: null,
        expiresAt: { $ne: null, $lte: now },
      }).select('_id instituteId status')
    ).lean();

    for (const candidate of dueExpired) {
      try {
        const claimed = await Announcement.findOneAndUpdate(
          {
            _id: candidate._id,
            status: { $in: [ANNOUNCEMENT_STATUS.PUBLISHED, ANNOUNCEMENT_STATUS.SCHEDULED] },
            archivedAt: null,
            expiresAt: { $ne: null, $lte: now },
          },
          {
            $set: {
              status: ANNOUNCEMENT_STATUS.EXPIRED,
              expiredAt: now,
            },
          },
          { new: true }
        ).byTenant(candidate.instituteId);

        if (claimed) {
          stats.expiredCount += 1;
          await AnnouncementEvent.create({
            instituteId: claimed.instituteId,
            announcementId: claimed._id,
            type: 'EXPIRED',
            actorRole: 'system',
            previousStatus: candidate.status,
            nextStatus: ANNOUNCEMENT_STATUS.EXPIRED,
            note: 'Automatically expired at configured expiry timestamp',
          });
        }
      } catch (err) {
        stats.errors += 1;
        if (process.env.NODE_ENV !== 'test') {
          logger.error(`[AnnouncementScheduler] Expiry transition failed for ${candidate._id}:`, err.message);
        }
      }
    }
  } catch (err) {
    stats.errors += 1;
    if (process.env.NODE_ENV !== 'test') {
      logger.error('[AnnouncementScheduler] Sweep failed:', err.message);
    }
  }

  return stats;
};

/**
 * Throttled per-institute lazy sweep called on read endpoints so UI sees timely transitions even in serverless/low-traffic deployments.
 */
const ensureFreshAnnouncements = async (instituteId, { force = false } = {}) => {
  const key = String(instituteId);
  const nowMs = Date.now();
  const prev = lastInstituteSweepAt.get(key) || 0;
  if (!force && nowMs - prev < LAZY_SWEEP_COOLDOWN_MS) return null;
  lastInstituteSweepAt.set(key, nowMs);
  return reconcileAnnouncements({ instituteId, now: new Date(nowMs) });
};

const startAnnouncementScheduler = (intervalMs = 60000) => {
  if (intervalHandle || process.env.NODE_ENV === 'test') return null;
  reconcileAnnouncements().catch(() => {});
  intervalHandle = setInterval(() => {
    reconcileAnnouncements().catch(() => {});
  }, intervalMs);
  if (typeof intervalHandle.unref === 'function') intervalHandle.unref();
  return intervalHandle;
};

const stopAnnouncementScheduler = () => {
  if (intervalHandle) {
    clearInterval(intervalHandle);
    intervalHandle = null;
  }
};

module.exports = {
  reconcileAnnouncements,
  ensureFreshAnnouncements,
  startAnnouncementScheduler,
  stopAnnouncementScheduler,
};
