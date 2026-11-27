// server/src/jobs/assignmentScheduler.js
// Idempotent scheduled assignment publication worker (Module 24).

const Assignment = require('../models/Assignment');
const { ASSIGNMENT_STATUS } = Assignment;
const { onAssignmentPublished } = require('../services/assignmentHooks.service');

const lastInstituteSweepAt = new Map();
const LAZY_SWEEP_COOLDOWN_MS = 15000;
let intervalHandle = null;

const reconcileAssignments = async ({ instituteId = null, now = new Date(), logger = console } = {}) => {
  const stats = { publishedCount: 0, errors: 0 };

  try {
    const scopeOpt = instituteId
      ? (q) => q.byTenant(instituteId)
      : (q) => q.setOptions({ skipTenantCheck: true });

    const due = await scopeOpt(
      Assignment.find({
        status: ASSIGNMENT_STATUS.SCHEDULED,
        deletedAt: null,
        archivedAt: null,
        scheduledAt: { $ne: null, $lte: now },
      }).select('_id instituteId scheduledAt')
    ).lean();

    for (const candidate of due) {
      try {
        const claimed = await Assignment.findOneAndUpdate(
          {
            _id: candidate._id,
            status: ASSIGNMENT_STATUS.SCHEDULED,
            deletedAt: null,
            archivedAt: null,
            scheduledAt: { $ne: null, $lte: now },
          },
          {
            $set: {
              status: ASSIGNMENT_STATUS.PUBLISHED,
              publishedAt: candidate.scheduledAt || now,
            },
          },
          { new: true }
        ).byTenant(candidate.instituteId);

        if (claimed) {
          stats.publishedCount += 1;
          await onAssignmentPublished(claimed);
        }
      } catch (err) {
        stats.errors += 1;
        if (process.env.NODE_ENV !== 'test') {
          logger.error(`[AssignmentScheduler] Publish transition failed for ${candidate._id}:`, err.message);
        }
      }
    }
  } catch (err) {
    stats.errors += 1;
    if (process.env.NODE_ENV !== 'test') {
      logger.error('[AssignmentScheduler] Sweep failed:', err.message);
    }
  }

  return stats;
};

const ensureFreshAssignments = async (instituteId, { force = false } = {}) => {
  const key = String(instituteId);
  const nowMs = Date.now();
  const prev = lastInstituteSweepAt.get(key) || 0;
  if (!force && nowMs - prev < LAZY_SWEEP_COOLDOWN_MS) return null;
  lastInstituteSweepAt.set(key, nowMs);
  return reconcileAssignments({ instituteId, now: new Date(nowMs) });
};

const startAssignmentScheduler = (intervalMs = 60000) => {
  if (intervalHandle || process.env.NODE_ENV === 'test') return null;
  reconcileAssignments().catch(() => {});
  intervalHandle = setInterval(() => {
    reconcileAssignments().catch(() => {});
  }, intervalMs);
  if (typeof intervalHandle.unref === 'function') intervalHandle.unref();
  return intervalHandle;
};

const stopAssignmentScheduler = () => {
  if (intervalHandle) {
    clearInterval(intervalHandle);
    intervalHandle = null;
  }
};

module.exports = {
  reconcileAssignments,
  ensureFreshAssignments,
  startAssignmentScheduler,
  stopAssignmentScheduler,
};
