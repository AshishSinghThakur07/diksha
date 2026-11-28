// server/src/jobs/evaluationScheduler.js
// Idempotent asynchronous & sweep auto-evaluation processor for submitted/auto-submitted attempts (Module 31).

const AssessmentAttempt = require('../models/AssessmentAttempt');
const AssessmentEvaluation = require('../models/AssessmentEvaluation');
const { ATTEMPT_STATUSES } = AssessmentAttempt;
const { EVALUATION_STATUSES } = AssessmentEvaluation;
const { evaluateSubmittedAttempt } = require('../services/evaluation/assessmentEvaluation.service');

let intervalHandle = null;

const processSubmittedAttemptSafely = async ({ instituteId, attemptId, actorUserId = null, actorLabel = 'system', logger = console }) => {
  try {
    return await evaluateSubmittedAttempt({
      instituteId,
      attemptId,
      actorUserId,
      actorLabel,
    });
  } catch (err) {
    if (process.env.NODE_ENV !== 'test') {
      logger.error(`[EvaluationScheduler] Failed evaluating attempt ${attemptId}:`, err.message);
    }
    return null;
  }
};

const reconcilePendingEvaluations = async ({ instituteId = null, batchSize = 25, logger = console } = {}) => {
  const stats = { checked: 0, evaluatedCount: 0, errors: 0 };

  try {
    const scopeOpt = instituteId
      ? (q) => q.byTenant(instituteId)
      : (q) => q.setOptions({ skipTenantCheck: true });

    const submittedAttempts = await scopeOpt(
      AssessmentAttempt.find({
        status: { $in: [ATTEMPT_STATUSES.SUBMITTED, ATTEMPT_STATUSES.AUTO_SUBMITTED] },
      })
        .select('_id instituteId')
        .sort({ submittedAt: 1, createdAt: 1 })
        .limit(Math.max(1, Math.min(100, batchSize * 4)))
    ).lean();

    if (submittedAttempts.length === 0) return stats;

    const existingEvals = await scopeOpt(
      AssessmentEvaluation.find({
        attemptId: { $in: submittedAttempts.map((a) => a._id) },
        evaluationStatus: { $nin: [EVALUATION_STATUSES.PENDING, EVALUATION_STATUSES.FAILED] },
      }).select('attemptId')
    ).lean();

    const doneSet = new Set(existingEvals.map((e) => String(e.attemptId)));
    const pendingAttempts = submittedAttempts.filter((a) => !doneSet.has(String(a._id))).slice(0, batchSize);
    stats.checked = pendingAttempts.length;

    for (const cand of pendingAttempts) {
      try {
        const res = await evaluateSubmittedAttempt({
          instituteId: cand.instituteId,
          attemptId: cand._id,
          actorUserId: null,
          actorLabel: 'system',
        });
        if (res && !res.deduplicated) stats.evaluatedCount += 1;
      } catch (err) {
        stats.errors += 1;
        if (process.env.NODE_ENV !== 'test') {
          logger.error(`[EvaluationScheduler] Background grading failed for attempt ${cand._id}:`, err.message);
        }
      }
    }
  } catch (err) {
    stats.errors += 1;
    if (process.env.NODE_ENV !== 'test') {
      logger.error('[EvaluationScheduler] Sweep failed:', err.message);
    }
  }

  return stats;
};

const startEvaluationScheduler = ({ intervalMs = 20000 } = {}) => {
  if (intervalHandle) return intervalHandle;
  intervalHandle = setInterval(() => {
    reconcilePendingEvaluations().catch(() => {});
  }, intervalMs);
  if (typeof intervalHandle.unref === 'function') intervalHandle.unref();
  return intervalHandle;
};

const stopEvaluationScheduler = () => {
  if (intervalHandle) {
    clearInterval(intervalHandle);
    intervalHandle = null;
  }
};

module.exports = {
  processSubmittedAttemptSafely,
  reconcilePendingEvaluations,
  startEvaluationScheduler,
  stopEvaluationScheduler,
};
