// server/src/jobs/assessmentScheduler.js
// Idempotent scheduled publication, activation & auto-close state reconciler for Module 29 Assessments.

const Assessment = require('../models/Assessment');
const { ASSESSMENT_STATUSES } = Assessment;
const { onAssessmentPublished, onAssessmentClosed } = require('../services/assessmentHooks.service');

const lastInstituteSweepAt = new Map();
const LAZY_SWEEP_COOLDOWN_MS = 10000;
let intervalHandle = null;

const reconcileAssessments = async ({ instituteId = null, now = new Date(), logger = console } = {}) => {
  const stats = { publishedCount: 0, activatedCount: 0, closedCount: 0, errors: 0 };

  try {
    const scopeOpt = instituteId
      ? (q) => q.byTenant(instituteId)
      : (q) => q.setOptions({ skipTenantCheck: true });

    // 1. Transition SCHEDULED -> ACTIVE / PUBLISHED when scheduledPublishAt <= now
    const duePublish = await scopeOpt(
      Assessment.find({
        status: ASSESSMENT_STATUSES.SCHEDULED,
        scheduledPublishAt: { $ne: null, $lte: now },
      }).select('_id instituteId scheduledPublishAt startsAt endsAt')
    ).lean();

    for (const cand of duePublish) {
      try {
        if (cand.endsAt && new Date(cand.endsAt) <= now) {
          const closedDoc = await Assessment.findOneAndUpdate(
            { _id: cand._id, status: ASSESSMENT_STATUSES.SCHEDULED },
            {
              $set: {
                status: ASSESSMENT_STATUSES.CLOSED,
                publishedAt: cand.scheduledPublishAt || now,
                closedAt: cand.endsAt || now,
              },
            },
            { new: true }
          ).byTenant(cand.instituteId);
          if (closedDoc) stats.closedCount += 1;
          continue;
        }

        const shouldBeActive = cand.startsAt && new Date(cand.startsAt) <= now;
        const targetStatus = shouldBeActive ? ASSESSMENT_STATUSES.ACTIVE : ASSESSMENT_STATUSES.PUBLISHED;
        const claimed = await Assessment.findOneAndUpdate(
          { _id: cand._id, status: ASSESSMENT_STATUSES.SCHEDULED },
          {
            $set: {
              status: targetStatus,
              publishedAt: cand.scheduledPublishAt || now,
            },
          },
          { new: true }
        ).byTenant(cand.instituteId);

        if (claimed) {
          stats.publishedCount += 1;
          if (targetStatus === ASSESSMENT_STATUSES.ACTIVE) stats.activatedCount += 1;
          await onAssessmentPublished(claimed);
        }
      } catch (err) {
        stats.errors += 1;
        if (process.env.NODE_ENV !== 'test') {
          logger.error(`[AssessmentScheduler] Publish transition failed for ${cand._id}:`, err.message);
        }
      }
    }

    // 2. Transition PUBLISHED -> ACTIVE when startsAt <= now and not yet ended
    const dueActivate = await scopeOpt(
      Assessment.find({
        status: ASSESSMENT_STATUSES.PUBLISHED,
        startsAt: { $ne: null, $lte: now },
        $or: [{ endsAt: null }, { endsAt: { $gt: now } }],
      }).select('_id instituteId')
    ).lean();

    for (const cand of dueActivate) {
      const claimed = await Assessment.findOneAndUpdate(
        { _id: cand._id, status: ASSESSMENT_STATUSES.PUBLISHED },
        { $set: { status: ASSESSMENT_STATUSES.ACTIVE } },
        { new: true }
      ).byTenant(cand.instituteId);
      if (claimed) stats.activatedCount += 1;
    }

    // 3. Transition PUBLISHED / ACTIVE -> CLOSED when endsAt <= now
    const dueClose = await scopeOpt(
      Assessment.find({
        status: { $in: [ASSESSMENT_STATUSES.PUBLISHED, ASSESSMENT_STATUSES.ACTIVE] },
        endsAt: { $ne: null, $lte: now },
      }).select('_id instituteId endsAt')
    ).lean();

    for (const cand of dueClose) {
      try {
        const claimed = await Assessment.findOneAndUpdate(
          {
            _id: cand._id,
            status: { $in: [ASSESSMENT_STATUSES.PUBLISHED, ASSESSMENT_STATUSES.ACTIVE] },
          },
          {
            $set: {
              status: ASSESSMENT_STATUSES.CLOSED,
              closedAt: cand.endsAt || now,
            },
          },
          { new: true }
        ).byTenant(cand.instituteId);
        if (claimed) {
          stats.closedCount += 1;
          await onAssessmentClosed(claimed);
        }
      } catch (err) {
        stats.errors += 1;
        if (process.env.NODE_ENV !== 'test') {
          logger.error(`[AssessmentScheduler] Close transition failed for ${cand._id}:`, err.message);
        }
      }
    }
  } catch (err) {
    stats.errors += 1;
    if (process.env.NODE_ENV !== 'test') {
      logger.error('[AssessmentScheduler] Sweep failed:', err.message);
    }
  }

  return stats;
};

const ensureFreshAssessments = async (instituteId) => {
  if (!instituteId) return;
  const key = String(instituteId);
  const nowMs = Date.now();
  const prev = lastInstituteSweepAt.get(key) || 0;
  if (nowMs - prev < LAZY_SWEEP_COOLDOWN_MS) return;
  lastInstituteSweepAt.set(key, nowMs);
  await reconcileAssessments({ instituteId, now: new Date(nowMs) });
};

const startAssessmentScheduler = ({ intervalMs = 60000 } = {}) => {
  if (intervalHandle) return intervalHandle;
  intervalHandle = setInterval(() => {
    reconcileAssessments().catch(() => {});
  }, intervalMs);
  if (typeof intervalHandle.unref === 'function') intervalHandle.unref();
  return intervalHandle;
};

const stopAssessmentScheduler = () => {
  if (intervalHandle) {
    clearInterval(intervalHandle);
    intervalHandle = null;
  }
  lastInstituteSweepAt.clear();
};

module.exports = {
  reconcileAssessments,
  ensureFreshAssessments,
  startAssessmentScheduler,
  stopAssessmentScheduler,
};
