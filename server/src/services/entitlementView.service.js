// server/src/services/entitlementView.service.js
// "What does our plan allow, and how much have we used?" — visible to EVERY role of the institute (entitlement.read), so
// the UI can hide features and show "487 / 500 students used" to tutors, branch admins and owners alike.
//
// Deliberately contains no billing data: no price, no currency, no billing period, no payment state. Those need
// subscription.read (institute admins and the platform).

const AppError = require('../utils/AppError');
const {
  PERMISSIONS, ALL_PERMISSIONS, BRANCH_PERMISSIONS, DASHBOARD_PERMISSIONS, STUDENT_PERMISSIONS, COURSE_PERMISSIONS, SUBJECT_PERMISSIONS, SESSION_PERMISSIONS, PARENT_PERMISSIONS, TUTOR_PERMISSIONS, BATCH_PERMISSIONS, USER_PERMISSIONS, PARENT_PORTAL_PERMISSIONS, TIMETABLE_PERMISSIONS, ATTENDANCE_PERMISSIONS, ANNOUNCEMENT_PERMISSIONS, COMMUNITY_PERMISSIONS, FILE_PERMISSIONS, STUDY_MATERIAL_PERMISSIONS, ASSIGNMENT_PERMISSIONS, NOTIFICATION_PERMISSIONS, QUESTION_PERMISSIONS, QUESTION_BANK_PERMISSIONS, ASSESSMENT_PERMISSIONS, ASSESSMENT_ATTEMPT_PERMISSIONS, EVALUATION_PERMISSIONS, QUIZ_PERMISSIONS, RESULT_PERMISSIONS, STUDENT_ANALYTICS_PERMISSIONS, BATCH_ANALYTICS_PERMISSIONS, FEE_PERMISSIONS, PAYMENT_PERMISSIONS,
} = require('../authorization/permissions');
const { decide } = require('../authorization/accessContext');
const { contextFor } = require('../subscription/gating');
const { toEntitlementList } = require('../subscription/entitlements');
const { getUsageSnapshot } = require('../subscription/usage');

// The subscription-domain permissions (branch ones are reported by /api/branches/context, dashboard ones by the dashboard
// resolver, course/subject/session/parent/tutor/batch/user/parent_portal ones by their own endpoints). UI hints only: every request is re-checked.
const SAAS_PERMISSIONS = ALL_PERMISSIONS.filter(
  (p) =>
    !BRANCH_PERMISSIONS.includes(p) &&
    !DASHBOARD_PERMISSIONS.includes(p) &&
    !STUDENT_PERMISSIONS.includes(p) &&
    !COURSE_PERMISSIONS.includes(p) &&
    !SUBJECT_PERMISSIONS.includes(p) &&
    !SESSION_PERMISSIONS.includes(p) &&
    !PARENT_PERMISSIONS.includes(p) &&
    !TUTOR_PERMISSIONS.includes(p) &&
    !BATCH_PERMISSIONS.includes(p) &&
    !USER_PERMISSIONS.includes(p) &&
    !PARENT_PORTAL_PERMISSIONS.includes(p) &&
    !TIMETABLE_PERMISSIONS.includes(p) &&
    !ATTENDANCE_PERMISSIONS.includes(p) &&
    !ANNOUNCEMENT_PERMISSIONS.includes(p) &&
    !COMMUNITY_PERMISSIONS.includes(p) &&
    !FILE_PERMISSIONS.includes(p) &&
    !STUDY_MATERIAL_PERMISSIONS.includes(p) &&
    !ASSIGNMENT_PERMISSIONS.includes(p) &&
    !NOTIFICATION_PERMISSIONS.includes(p) &&
    !QUESTION_PERMISSIONS.includes(p) &&
    !QUESTION_BANK_PERMISSIONS.includes(p) &&
    !ASSESSMENT_PERMISSIONS.includes(p) &&
    !ASSESSMENT_ATTEMPT_PERMISSIONS.includes(p) &&
    !EVALUATION_PERMISSIONS.includes(p) &&
    !QUIZ_PERMISSIONS.includes(p) &&
    !RESULT_PERMISSIONS.includes(p) &&
    !STUDENT_ANALYTICS_PERMISSIONS.includes(p) &&
    !BATCH_ANALYTICS_PERMISSIONS.includes(p) &&
    !FEE_PERMISSIONS.includes(p) &&
    !PAYMENT_PERMISSIONS.includes(p)
);

const getEntitlementsView = async (access) => {
  if (!decide(access, PERMISSIONS.ENTITLEMENT_READ).allowed) throw AppError.forbidden();
  const ctx = await contextFor(access);
  const usage = await getUsageSnapshot(access.instituteId);

  const entitlements = toEntitlementList(ctx.entitlements).map((e) => {
    if (e.type !== 'number') return e;
    const used = usage[e.key] === undefined ? null : usage[e.key];
    return {
      ...e,
      used, // null = this resource is not metered yet
      remaining: used === null || e.limit === null ? null : Math.max(0, e.limit - used),
      atLimit: used !== null && e.limit !== null && used >= e.limit,
    };
  });

  const trialEnd = ctx.subscription && ctx.subscription.trialEnd ? ctx.subscription.trialEnd : null;
  return {
    permissions: SAAS_PERMISSIONS.filter((p) => decide(access, p).allowed), // what this caller may do about plans / subscriptions
    active: ctx.active, // is anything granted right now?
    status: ctx.state.effectiveStatus,
    plan: ctx.plan ? { code: ctx.plan.code, name: ctx.plan.name } : null,
    trial: { active: ctx.state.isTrialActive, daysLeft: ctx.state.trialDaysLeft, endsAt: ctx.state.isTrialActive ? trialEnd : null },
    denial: ctx.active ? null : ctx.state.denial,
    entitlements,
  };
};

module.exports = { getEntitlementsView };
