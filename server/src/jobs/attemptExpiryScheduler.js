// server/src/jobs/attemptExpiryScheduler.js
// Idempotent lazy + periodic background auto-submission worker for expired in-progress assessment attempts (Module 30).

const Assessment = require('../models/Assessment');
const AssessmentAttempt = require('../models/AssessmentAttempt');
const { SUBMISSION_POLICIES } = Assessment;
const { ATTEMPT_STATUSES } = AssessmentAttempt;
const { SUBMISSION_GRACE_BUFFER_MS } = require('../services/assessmentAttemptHelpers');
const { processSubmittedAttemptSafely } = require('./evaluationScheduler');

const lastAttemptSweepAt = new Map();
const LAZY_ATTEMPT_SWEEP_COOLDOWN_MS = 5000;
let intervalHandle = null;

const reconcileExpiredAttempts = async ({ instituteId = null, now = new Date(), logger = console } = {}) => {
  const stats = { checked: 0, autoSubmittedCount: 0, errors: 0 };

  try {
    const scopeOpt = instituteId
      ? (q) => q.byTenant(instituteId)
      : (q) => q.setOptions({ skipTenantCheck: true });

    const candidates = await scopeOpt(
      AssessmentAttempt.find({
        status: ATTEMPT_STATUSES.IN_PROGRESS,
        expiresAt: { $lte: now },
      }).select('_id instituteId expiresAt assessmentSnapshot.submissionPolicy')
    ).lean();

    stats.checked = candidates.length;
    const nowMs = now.getTime();

    for (const cand of candidates) {
      try {
        const policy = cand.assessmentSnapshot?.submissionPolicy || SUBMISSION_POLICIES.STRICT_AUTO_SUBMIT;
        const expiresMs = new Date(cand.expiresAt).getTime();
        const cutoffMs = policy === SUBMISSION_POLICIES.GRACE_BUFFER ? expiresMs + SUBMISSION_GRACE_BUFFER_MS : expiresMs;
        if (nowMs <= cutoffMs) continue;

        const claimed = await AssessmentAttempt.findOneAndUpdate(
          { _id: cand._id, status: ATTEMPT_STATUSES.IN_PROGRESS },
          {
            $set: {
              status: ATTEMPT_STATUSES.AUTO_SUBMITTED,
              submittedAt: cand.expiresAt,
              autoSubmittedAt: now,
              lastActivityAt: now,
            },
          },
          { new: true }
        ).byTenant(cand.instituteId);

        if (claimed) {
          stats.autoSubmittedCount += 1;
          await processSubmittedAttemptSafely({
            instituteId: cand.instituteId,
            attemptId: cand._id,
            actorUserId: null,
            actorLabel: 'system',
            logger,
          });
        }
      } catch (err) {
        stats.errors += 1;
        if (process.env.NODE_ENV !== 'test') {
          logger.error(`[AttemptExpiryScheduler] Auto-submit failed for attempt ${cand._id}:`, err.message);
        }
      }
    }
  } catch (err) {
    stats.errors += 1;
    if (process.env.NODE_ENV !== 'test') {
      logger.error('[AttemptExpiryScheduler] Sweep failed:', err.message);
    }
  }

  return stats;
};

const ensureFreshExpiredAttempts = async (instituteId) => {
  if (!instituteId) return;
  const key = String(instituteId);
  const nowMs = Date.now();
  const prev = lastAttemptSweepAt.get(key) || 0;
  if (nowMs - prev < LAZY_ATTEMPT_SWEEP_COOLDOWN_MS) return;
  lastAttemptSweepAt.set(key, nowMs);
  await reconcileExpiredAttempts({ instituteId, now: new Date(nowMs) });
};

const startAttemptExpiryScheduler = ({ intervalMs = 15000 } = {}) => {
  if (intervalHandle) return intervalHandle;
  intervalHandle = setInterval(() => {
    reconcileExpiredAttempts().catch(() => {});
  }, intervalMs);
  if (typeof intervalHandle.unref === 'function') intervalHandle.unref();
  return intervalHandle;
};

const stopAttemptExpiryScheduler = () => {
  if (intervalHandle) {
    clearInterval(intervalHandle);
    intervalHandle = null;
  }
  lastAttemptSweepAt.clear();
};

module.exports = {
  reconcileExpiredAttempts,
  ensureFreshExpiredAttempts,
  startAttemptExpiryScheduler,
  stopAttemptExpiryScheduler,
};
