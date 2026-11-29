// server/src/services/results/resultPublication.service.js
// Result Publication, Unpublication & Authorized Correction Workflow with Immutable History (Module 33).

const Result = require('../../models/Result');
const { RESULT_STATUSES, RESULT_COMPLETION_STATES } = Result;
const { RESULT_AUDIT_ACTIONS } = require('../../models/ResultAuditHistory');
const { PERMISSIONS } = require('../../authorization/permissions');
const AppError = require('../../utils/AppError');
const { roundMarks } = require('../mcq/mcqContracts');
const resultPolicy = require('./resultPolicy.service');
const resultLifecycle = require('./resultLifecycle.service');
const { onResultPublished, onResultCorrected } = require('./resultHooks.service');
const { invalidateStudentAnalyticsCache } = require('../analytics/studentDashboardAnalytics.service');
const { invalidateBatchAnalyticsCache } = require('../analytics/batchDashboardAnalytics.service');

const publishResult = async ({ access, resultId, reason = '' }) => {
  const { instituteId, result } = await resultLifecycle.loadScopedResultForMutation({
    access,
    resultId,
    permission: PERMISSIONS.RESULT_PUBLISH,
  });
  resultLifecycle.assertValidTransition(result.status, RESULT_STATUSES.PUBLISHED);

  if (result.isProvisional || result.completionState !== RESULT_COMPLETION_STATES.COMPLETE) {
    throw AppError.conflict('Provisional or incomplete results cannot be published.', {
      code: 'PROVISIONAL_RESULT_CANNOT_PUBLISH',
    });
  }

  const saved = await resultLifecycle.recordTransitionAndAudit({
    instituteId,
    access,
    result,
    nextStatus: RESULT_STATUSES.PUBLISHED,
    auditAction: RESULT_AUDIT_ACTIONS.PUBLISHED,
    reason: reason || 'Published official academic result',
    mutateFields: {
      publishedAt: new Date(),
      publishedBy: access.userId,
    },
  });

  await resultPolicy.recalculateCohortRanks({
    instituteId,
    cohortFilter: resultLifecycle.cohortFilterForResult(saved),
  });

  const finalDoc = await Result.findOne({ _id: saved._id }).byTenant(instituteId);
  await invalidateStudentAnalyticsCache({ instituteId, studentId: finalDoc.studentId });
  await invalidateBatchAnalyticsCache({ instituteId, batchId: finalDoc.batchId || null });
  await onResultPublished(finalDoc);
  return finalDoc;
};

const unpublishResult = async ({ access, resultId, reason }) => {
  if (!reason || String(reason).trim().length < 5) {
    throw AppError.badRequest('A reason (at least 5 characters) is required to unpublish a result.', {
      code: 'REASON_REQUIRED',
    });
  }
  const { instituteId, result } = await resultLifecycle.loadScopedResultForMutation({
    access,
    resultId,
    permission: PERMISSIONS.RESULT_PUBLISH,
  });
  resultLifecycle.assertValidTransition(result.status, RESULT_STATUSES.FINALIZED);

  const saved = await resultLifecycle.recordTransitionAndAudit({
    instituteId,
    access,
    result,
    nextStatus: RESULT_STATUSES.FINALIZED,
    auditAction: RESULT_AUDIT_ACTIONS.UNPUBLISHED,
    reason: String(reason).trim(),
    mutateFields: {
      unpublishedAt: new Date(),
      unpublishedBy: access.userId,
    },
  });
  await invalidateStudentAnalyticsCache({ instituteId, studentId: saved.studentId });
  await invalidateBatchAnalyticsCache({ instituteId, batchId: saved.batchId || null });
  return saved;
};

const correctResult = async ({ access, resultId, payload = {} }) => {
  const reason = String(payload.reason || '').trim();
  if (reason.length < 5) {
    throw AppError.badRequest('Correction reason (minimum 5 characters) is required for audit compliance.', {
      code: 'CORRECTION_REASON_REQUIRED',
    });
  }

  const { instituteId, result } = await resultLifecycle.loadScopedResultForMutation({
    access,
    resultId,
    permission: PERMISSIONS.RESULT_CORRECT,
  });

  resultLifecycle.assertValidTransition(result.status, RESULT_STATUSES.CORRECTED);

  let nextObtained = payload.obtainedMarks !== undefined ? Number(payload.obtainedMarks) : Number(result.obtainedMarks);
  const maxMarks = Number(result.maximumMarks || 0);
  let nextBreakdowns = Array.isArray(result.subjectBreakdowns) ? result.subjectBreakdowns.map((b) => ({ ...b.toObject?.() || b })) : [];

  if (Array.isArray(payload.subjectUpdates) && payload.subjectUpdates.length > 0 && nextBreakdowns.length > 0) {
    for (const upd of payload.subjectUpdates) {
      const idx = upd.index !== undefined
        ? Number(upd.index)
        : nextBreakdowns.findIndex((b) => String(b.sourceId) === String(upd.sourceId) || String(b.subjectId) === String(upd.subjectId));
      if (idx < 0 || idx >= nextBreakdowns.length) {
        throw AppError.badRequest('Target subject breakdown item was not found on this result.', {
          code: 'INVALID_SUBJECT_UPDATE',
        });
      }
      const itemMax = Number(nextBreakdowns[idx].maximumMarks || 0);
      const itemOb = Number(upd.obtainedMarks);
      if (!Number.isFinite(itemOb) || itemOb > itemMax || itemOb < -itemMax) {
        throw AppError.badRequest(`Corrected subject marks must fall between -${itemMax} and ${itemMax}.`, {
          code: 'INVALID_MARKS_RANGE',
        });
      }
      nextBreakdowns[idx].obtainedMarks = itemOb;
      if (upd.feedback !== undefined) nextBreakdowns[idx].feedback = String(upd.feedback || '').trim();
    }
    nextObtained = roundMarks(
      nextBreakdowns.reduce((sum, b) => sum + Number(b.obtainedMarks || 0), 0),
      2
    );
  }

  if (!Number.isFinite(nextObtained) || nextObtained > maxMarks || nextObtained < -maxMarks) {
    throw AppError.badRequest(`Corrected marks must fall between -${maxMarks} and ${maxMarks}.`, {
      code: 'INVALID_MARKS_RANGE',
    });
  }

  const policySnap = {
    ...(result.policySnapshot?.toObject ? result.policySnapshot.toObject() : result.policySnapshot || {}),
    ...(payload.rankEnabled !== undefined ? { rankEnabled: Boolean(payload.rankEnabled) } : {}),
  };

  const metrics = resultPolicy.computeResultOutcomeMetrics({
    obtainedMarks: nextObtained,
    maximumMarks: maxMarks,
    policySnapshot: policySnap,
  });
  nextBreakdowns = resultPolicy.applyPolicyToSubjectBreakdowns({
    subjectBreakdowns: nextBreakdowns,
    policySnapshot: policySnap,
  });

  const saved = await resultLifecycle.recordTransitionAndAudit({
    instituteId,
    access,
    result,
    nextStatus: RESULT_STATUSES.CORRECTED,
    auditAction: RESULT_AUDIT_ACTIONS.CORRECTED,
    reason,
    mutateFields: {
      obtainedMarks: metrics.obtainedMarks,
      percentage: metrics.percentage,
      passed: metrics.passed,
      grade: metrics.grade,
      gradePoint: metrics.gradePoint,
      subjectBreakdowns: nextBreakdowns,
      policySnapshot: policySnap,
      ...(payload.teacherFeedback !== undefined ? { teacherFeedback: String(payload.teacherFeedback || '').trim() } : {}),
      correctionCount: (result.correctionCount || 0) + 1,
      lastCorrectedAt: new Date(),
      lastCorrectedBy: access.userId,
    },
  });

  await resultPolicy.recalculateCohortRanks({
    instituteId,
    cohortFilter: resultLifecycle.cohortFilterForResult(saved),
  });

  const finalDoc = await Result.findOne({ _id: saved._id }).byTenant(instituteId);
  await invalidateStudentAnalyticsCache({ instituteId, studentId: finalDoc.studentId });
  await invalidateBatchAnalyticsCache({ instituteId, batchId: finalDoc.batchId || null });
  await onResultCorrected(finalDoc);
  return finalDoc;
};

const bulkTransitionResults = async ({ access, resultIds = [], action, reason = '' }) => {
  const results = { succeededIds: [], failed: [] };

  for (const rId of resultIds) {
    try {
      let updated;
      if (action === 'submit_review') {
        updated = await resultLifecycle.submitForReview({ access, resultId: rId, reason });
      } else if (action === 'finalize') {
        updated = await resultLifecycle.finalizeResult({ access, resultId: rId, reason });
      } else if (action === 'publish') {
        updated = await publishResult({ access, resultId: rId, reason });
      } else if (action === 'archive') {
        updated = await resultLifecycle.archiveResult({ access, resultId: rId, reason });
      } else {
        throw AppError.badRequest('Unsupported bulk action.');
      }
      results.succeededIds.push(String(updated._id));
    } catch (err) {
      results.failed.push({ resultId: String(rId), message: err.message, code: err.code || 'ACTION_FAILED' });
    }
  }
  return results;
};

module.exports = {
  publishResult,
  unpublishResult,
  correctResult,
  bulkTransitionResults,
};
