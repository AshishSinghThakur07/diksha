// server/src/services/evaluation/evaluationAccess.service.js
// Centralized tenant isolation, tutor/branch scope & result-release access checks for Evaluation Engine (Module 31).

const Assessment = require('../../models/Assessment');
const AppError = require('../../utils/AppError');
const { ROLES } = require('../../authorization/roles');
const { EVALUATION_STATUSES } = require('../../models/AssessmentEvaluation');
const attemptAccess = require('../assessmentAttemptAccess.service');

const { RESULT_RELEASE_POLICIES } = Assessment;

const assertStaffCanEvaluateAssessment = ({ access, ctx, assessment, attempt }) => {
  if (!attemptAccess.STAFF_ROLES.has(access.role)) {
    throw AppError.forbidden('Only authorized faculty and administrators may evaluate assessments.');
  }
  if (!attempt || String(attempt.instituteId) !== String(access.instituteId)) {
    throw AppError.notFound('Assessment attempt not found.');
  }

  if (access.role === ROLES.INSTITUTE_ADMIN) return true;

  const branchId = attempt.branchId || assessment?.branchId;
  if (access.role === ROLES.BRANCH_ADMIN) {
    if (!branchId || ctx.branchGrants.has(String(branchId))) return true;
    throw AppError.notFound('Assessment attempt not found.');
  }

  if (access.role === ROLES.TUTOR) {
    const isCreator = assessment && String(assessment.createdBy) === ctx.userIdStr;
    const isAssignedBatch =
      assessment && Array.isArray(assessment.batchIds) && assessment.batchIds.some((b) => ctx.assignedBatchIds.has(String(b)));
    if (isCreator || isAssignedBatch) return true;
    throw AppError.notFound('Assessment attempt not found.');
  }

  throw AppError.forbidden('Unauthorized evaluation access.');
};

const filterAuthorizedAssessmentIdsForStaff = ({ access, ctx, assessments = [] }) => {
  const allowedIds = [];
  for (const asm of assessments) {
    if (access.role === ROLES.INSTITUTE_ADMIN) {
      allowedIds.push(asm._id);
    } else if (access.role === ROLES.BRANCH_ADMIN) {
      if (!asm.branchId || ctx.branchGrants.has(String(asm.branchId))) allowedIds.push(asm._id);
    } else if (access.role === ROLES.TUTOR) {
      const isCreator = String(asm.createdBy) === ctx.userIdStr;
      const isAssignedBatch = (asm.batchIds || []).some((b) => ctx.assignedBatchIds.has(String(b)));
      if (isCreator || isAssignedBatch) allowedIds.push(asm._id);
    }
  }
  return allowedIds;
};

const assertStudentOrParentCanViewEvaluation = ({ access, ctx, attempt, assessment, evaluation, now = new Date() }) => {
  attemptAccess.assertActorCanReadAttempt({ access, ctx, attempt, assessment });

  if (attemptAccess.STAFF_ROLES.has(access.role)) return true;

  if (!evaluation) {
    throw AppError.notFound('Evaluation is not available yet.');
  }

  const isCompleted =
    evaluation.evaluationStatus === EVALUATION_STATUSES.EVALUATED ||
    evaluation.evaluationStatus === EVALUATION_STATUSES.RE_EVALUATED;
  if (!isCompleted) {
    throw AppError.forbidden('Evaluation is still pending review and cannot be viewed yet.', {
      code: 'EVALUATION_PENDING_REVIEW',
    });
  }

  const releasePolicy =
    evaluation.policySnapshot?.resultReleasePolicy ||
    attempt.assessmentSnapshot?.resultReleasePolicy ||
    assessment?.resultReleasePolicy ||
    RESULT_RELEASE_POLICIES.IMMEDIATE;

  if (releasePolicy === RESULT_RELEASE_POLICIES.MANUAL) {
    throw AppError.forbidden('Results will be released manually by your institute.', {
      code: 'EVALUATION_NOT_RELEASED',
    });
  }

  if (releasePolicy === RESULT_RELEASE_POLICIES.AFTER_CLOSE) {
    const windowClosed =
      assessment?.status === Assessment.ASSESSMENT_STATUSES.CLOSED ||
      (assessment?.endsAt && new Date(assessment.endsAt) <= now);
    if (!windowClosed) {
      throw AppError.forbidden('Evaluation results will be available once the assessment window closes.', {
        code: 'EVALUATION_NOT_RELEASED',
      });
    }
  }

  return true;
};

module.exports = {
  STAFF_ROLES: attemptAccess.STAFF_ROLES,
  requireInstituteScope: attemptAccess.requireInstituteScope,
  resolveAttemptViewerContext: attemptAccess.resolveAttemptViewerContext,
  assertStaffCanEvaluateAssessment,
  filterAuthorizedAssessmentIdsForStaff,
  assertStudentOrParentCanViewEvaluation,
};
