// server/src/services/results/resultLifecycle.service.js
// Result Lifecycle State Machine, Finalization Guards & Archival Service (Module 33).

const Result = require('../../models/Result');
const ResultAuditHistory = require('../../models/ResultAuditHistory');
const { RESULT_STATUSES, RESULT_COMPLETION_STATES } = Result;
const { RESULT_AUDIT_ACTIONS } = ResultAuditHistory;
const { PERMISSIONS, roleHasPermission } = require('../../authorization/permissions');
const AppError = require('../../utils/AppError');
const resultAccess = require('./resultAccess.service');
const resultPolicy = require('./resultPolicy.service');
const { buildMetricsSnapshot, resolveActorLabel } = require('./resultAggregation.service');
const { invalidateStudentAnalyticsCache } = require('../analytics/studentDashboardAnalytics.service');
const { invalidateBatchAnalyticsCache } = require('../analytics/batchDashboardAnalytics.service');

const ALLOWED_TRANSITIONS = Object.freeze({
  [RESULT_STATUSES.DRAFT]: new Set([
    RESULT_STATUSES.PENDING_REVIEW,
    RESULT_STATUSES.FINALIZED,
    RESULT_STATUSES.ARCHIVED,
  ]),
  [RESULT_STATUSES.PENDING_REVIEW]: new Set([
    RESULT_STATUSES.DRAFT,
    RESULT_STATUSES.FINALIZED,
    RESULT_STATUSES.ARCHIVED,
  ]),
  [RESULT_STATUSES.FINALIZED]: new Set([
    RESULT_STATUSES.PUBLISHED,
    RESULT_STATUSES.PENDING_REVIEW,
    RESULT_STATUSES.CORRECTED,
    RESULT_STATUSES.ARCHIVED,
  ]),
  [RESULT_STATUSES.PUBLISHED]: new Set([
    RESULT_STATUSES.FINALIZED,
    RESULT_STATUSES.CORRECTED,
    RESULT_STATUSES.ARCHIVED,
  ]),
  [RESULT_STATUSES.CORRECTED]: new Set([
    RESULT_STATUSES.PUBLISHED,
    RESULT_STATUSES.CORRECTED,
    RESULT_STATUSES.ARCHIVED,
  ]),
  [RESULT_STATUSES.ARCHIVED]: new Set([]),
});

const assertValidTransition = (fromStatus, toStatus) => {
  const allowed = ALLOWED_TRANSITIONS[fromStatus];
  if (!allowed || !allowed.has(toStatus)) {
    throw AppError.conflict(`Invalid result status transition from "${fromStatus}" to "${toStatus}".`, {
      code: 'INVALID_RESULT_TRANSITION',
    });
  }
};

const cohortFilterForResult = (result) => {
  if (result.sourceType === 'assessment' && result.assessmentId) {
    return { assessmentId: result.assessmentId };
  }
  if (result.sourceType === 'quiz' && result.quizId) {
    return { quizId: result.quizId };
  }
  return {
    batchId: result.batchId,
    termCode: result.termCode,
    sourceType: result.sourceType,
  };
};

const loadScopedResultForMutation = async ({ access, resultId, permission }) => {
  if (!roleHasPermission(access.role, permission)) {
    throw AppError.forbidden('You do not have permission to perform this result action.');
  }
  const instituteId = resultAccess.requireInstituteScope(access);
  const ctx = await resultAccess.resolveAttemptViewerContext(access);
  const result = await Result.findOne({ _id: resultId }).byTenant(instituteId);
  if (!result) throw AppError.notFound('Result record not found.');
  resultAccess.assertStaffCanManageResult({ access, ctx, result });
  return { instituteId, ctx, result };
};

const recordTransitionAndAudit = async ({
  instituteId,
  access,
  result,
  nextStatus,
  auditAction,
  reason = '',
  mutateFields = {},
}) => {
  const actorName = await resolveActorLabel(instituteId, access);
  const previousStatus = result.status;
  const previousMetrics = buildMetricsSnapshot(result);

  Object.assign(result, mutateFields, {
    status: nextStatus,
    currentVersion: (result.currentVersion || 1) + 1,
    updatedBy: access.userId,
  });
  await result.save();

  await ResultAuditHistory.create({
    instituteId,
    resultId: result._id,
    studentId: result.studentId,
    version: result.currentVersion,
    action: auditAction,
    previousStatus,
    nextStatus,
    previousMetrics,
    nextMetrics: buildMetricsSnapshot(result),
    reason: reason || `Status transitioned to ${nextStatus}`,
    actorId: access.userId,
    actorRole: access.role,
    actorName,
  });

  return result;
};

const submitForReview = async ({ access, resultId, reason = '' }) => {
  const { instituteId, result } = await loadScopedResultForMutation({
    access,
    resultId,
    permission: PERMISSIONS.RESULT_CREATE,
  });
  assertValidTransition(result.status, RESULT_STATUSES.PENDING_REVIEW);

  return recordTransitionAndAudit({
    instituteId,
    access,
    result,
    nextStatus: RESULT_STATUSES.PENDING_REVIEW,
    auditAction: RESULT_AUDIT_ACTIONS.SUBMITTED_FOR_REVIEW,
    reason,
  });
};

const returnToDraft = async ({ access, resultId, reason = '' }) => {
  const { instituteId, result } = await loadScopedResultForMutation({
    access,
    resultId,
    permission: PERMISSIONS.RESULT_CREATE,
  });
  assertValidTransition(result.status, RESULT_STATUSES.DRAFT);

  return recordTransitionAndAudit({
    instituteId,
    access,
    result,
    nextStatus: RESULT_STATUSES.DRAFT,
    auditAction: RESULT_AUDIT_ACTIONS.RETURNED_TO_DRAFT,
    reason,
  });
};

const finalizeResult = async ({ access, resultId, reason = '' }) => {
  const { instituteId, result } = await loadScopedResultForMutation({
    access,
    resultId,
    permission: PERMISSIONS.RESULT_FINALIZE,
  });
  assertValidTransition(result.status, RESULT_STATUSES.FINALIZED);

  if (result.isProvisional || result.completionState !== RESULT_COMPLETION_STATES.COMPLETE) {
    throw AppError.conflict(
      'Provisional or incomplete results with pending evaluations cannot be finalized.',
      { code: 'PROVISIONAL_RESULT_CANNOT_FINALIZE' }
    );
  }

  const saved = await recordTransitionAndAudit({
    instituteId,
    access,
    result,
    nextStatus: RESULT_STATUSES.FINALIZED,
    auditAction: RESULT_AUDIT_ACTIONS.FINALIZED,
    reason,
    mutateFields: {
      finalizedAt: result.finalizedAt || new Date(),
      finalizedBy: result.finalizedBy || access.userId,
    },
  });

  await resultPolicy.recalculateCohortRanks({
    instituteId,
    cohortFilter: cohortFilterForResult(saved),
  });
  await invalidateStudentAnalyticsCache({ instituteId, studentId: saved.studentId });
  await invalidateBatchAnalyticsCache({ instituteId, batchId: saved.batchId || null });

  return Result.findOne({ _id: saved._id }).byTenant(instituteId);
};

const archiveResult = async ({ access, resultId, reason = '' }) => {
  const { instituteId, result } = await loadScopedResultForMutation({
    access,
    resultId,
    permission: PERMISSIONS.RESULT_ARCHIVE,
  });
  assertValidTransition(result.status, RESULT_STATUSES.ARCHIVED);

  const saved = await recordTransitionAndAudit({
    instituteId,
    access,
    result,
    nextStatus: RESULT_STATUSES.ARCHIVED,
    auditAction: RESULT_AUDIT_ACTIONS.ARCHIVED,
    reason,
    mutateFields: {
      archivedAt: new Date(),
      archivedBy: access.userId,
      rank: null,
    },
  });

  await resultPolicy.recalculateCohortRanks({
    instituteId,
    cohortFilter: cohortFilterForResult(saved),
  });
  await invalidateStudentAnalyticsCache({ instituteId, studentId: saved.studentId });
  await invalidateBatchAnalyticsCache({ instituteId, batchId: saved.batchId || null });

  return saved;
};

module.exports = {
  ALLOWED_TRANSITIONS,
  assertValidTransition,
  cohortFilterForResult,
  loadScopedResultForMutation,
  recordTransitionAndAudit,
  submitForReview,
  returnToDraft,
  finalizeResult,
  archiveResult,
};
