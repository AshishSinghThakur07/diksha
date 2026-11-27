// server/src/jobs/studyMaterialScheduler.js
// Idempotent scheduled study material publication worker (Module 22).
// Mirrors announcementScheduler.js with atomic per-document conditional transitions.

const StudyMaterial = require('../models/StudyMaterial');
const { MATERIAL_STATUS } = StudyMaterial;
const { onStudyMaterialPublished } = require('../services/studyMaterialHooks.service');

const lastInstituteSweepAt = new Map();
const LAZY_SWEEP_COOLDOWN_MS = 15000;
let intervalHandle = null;

/**
 * Atomically promote due scheduled study materials (`status: 'scheduled'` & `scheduledAt <= now`) to `'published'`.
 */
const reconcileStudyMaterials = async ({ instituteId = null, now = new Date(), logger = console } = {}) => {
  const stats = { publishedCount: 0, errors: 0 };

  try {
    const scopeOpt = instituteId
      ? (q) => q.byTenant(instituteId)
      : (q) => q.setOptions({ skipTenantCheck: true });

    const due = await scopeOpt(
      StudyMaterial.find({
        status: MATERIAL_STATUS.SCHEDULED,
        deletedAt: null,
        archivedAt: null,
        scheduledAt: { $ne: null, $lte: now },
      }).select('_id instituteId scheduledAt')
    ).lean();

    for (const candidate of due) {
      try {
        const claimed = await StudyMaterial.findOneAndUpdate(
          {
            _id: candidate._id,
            status: MATERIAL_STATUS.SCHEDULED,
            deletedAt: null,
            archivedAt: null,
            scheduledAt: { $ne: null, $lte: now },
          },
          {
            $set: {
              status: MATERIAL_STATUS.PUBLISHED,
              publishedAt: candidate.scheduledAt || now,
            },
          },
          { new: true }
        ).byTenant(candidate.instituteId);

        if (claimed) {
          stats.publishedCount += 1;
          await onStudyMaterialPublished(claimed);
        }
      } catch (err) {
        stats.errors += 1;
        if (process.env.NODE_ENV !== 'test') {
          logger.error(`[StudyMaterialScheduler] Publish transition failed for ${candidate._id}:`, err.message);
        }
      }
    }
  } catch (err) {
    stats.errors += 1;
    if (process.env.NODE_ENV !== 'test') {
      logger.error('[StudyMaterialScheduler] Sweep failed:', err.message);
    }
  }

  return stats;
};

/**
 * Throttled per-institute sweep called on read APIs so scheduled items appear promptly at scheduledAt.
 */
const ensureFreshStudyMaterials = async (instituteId, { force = false } = {}) => {
  const key = String(instituteId);
  const nowMs = Date.now();
  const prev = lastInstituteSweepAt.get(key) || 0;
  if (!force && nowMs - prev < LAZY_SWEEP_COOLDOWN_MS) return null;
  lastInstituteSweepAt.set(key, nowMs);
  return reconcileStudyMaterials({ instituteId, now: new Date(nowMs) });
};

const startStudyMaterialScheduler = (intervalMs = 60000) => {
  if (intervalHandle || process.env.NODE_ENV === 'test') return null;
  reconcileStudyMaterials().catch(() => {});
  intervalHandle = setInterval(() => {
    reconcileStudyMaterials().catch(() => {});
  }, intervalMs);
  if (typeof intervalHandle.unref === 'function') intervalHandle.unref();
  return intervalHandle;
};

const stopStudyMaterialScheduler = () => {
  if (intervalHandle) {
    clearInterval(intervalHandle);
    intervalHandle = null;
  }
};

module.exports = {
  reconcileStudyMaterials,
  ensureFreshStudyMaterials,
  startStudyMaterialScheduler,
  stopStudyMaterialScheduler,
};
