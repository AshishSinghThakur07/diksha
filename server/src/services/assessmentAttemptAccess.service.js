// server/src/services/assessmentAttemptAccess.service.js
// Centralized Student identity resolution, eligibility guards, batch/schedule enforcement & attempt ACL (Module 30).

const Batch = require('../models/Batch');
const Parent = require('../models/Parent');
const Student = require('../models/Student');
const StudentGuardian = require('../models/StudentGuardian');
const Tutor = require('../models/Tutor');
const TutorBranchAssignment = require('../models/TutorBranchAssignment');
const User = require('../models/User');
const { ASSESSMENT_STATUSES, ASSESSMENT_VISIBILITY } = require('../models/Assessment');
const { ROLES } = require('../authorization/roles');
const AppError = require('../utils/AppError');

const STAFF_ROLES = new Set([ROLES.INSTITUTE_ADMIN, ROLES.BRANCH_ADMIN, ROLES.TUTOR]);

const requireInstituteScope = (access) => {
  if (!access?.instituteId) {
    throw AppError.badRequest('An active institute scope is required for assessment attempts.', {
      code: 'INSTITUTE_SCOPE_REQUIRED',
    });
  }
  return access.instituteId;
};

const resolveStudentContext = async (access, { requireStudentRole = true } = {}) => {
  const instituteId = requireInstituteScope(access);
  if (requireStudentRole && access.role !== ROLES.STUDENT) {
    throw AppError.forbidden('Only authenticated students may start or execute examination attempts.');
  }

  const userDoc = await User.findOne({ _id: access.userId, instituteId, status: 'active' })
    .select('linkedStudentId')
    .lean();
  if (!userDoc?.linkedStudentId) {
    throw AppError.forbidden('Your account is not linked to an active student profile in this institute.', {
      code: 'STUDENT_PROFILE_REQUIRED',
    });
  }

  const student = await Student.findOne({ _id: userDoc.linkedStudentId, archivedAt: null })
    .byTenant(instituteId)
    .select('_id instituteId branchId status firstName lastName admissionNumber')
    .lean();
  if (!student || student.status !== 'active') {
    throw AppError.forbidden('Only active students may participate in assessments.', {
      code: 'STUDENT_INACTIVE',
    });
  }

  const batches = await Batch.find({ 'students.studentId': student._id, archivedAt: null })
    .byTenant(instituteId)
    .select('_id branchId')
    .lean();

  return {
    instituteId,
    userIdStr: String(access.userId),
    student,
    studentIdStr: String(student._id),
    enrolledBatchIds: new Set(batches.map((b) => String(b._id))),
  };
};

const resolveAttemptViewerContext = async (access) => {
  const instituteId = requireInstituteScope(access);
  const role = access?.role;

  const ctx = {
    instituteId,
    role,
    userIdStr: String(access?.userId || ''),
    branchGrants: new Set(
      access?.branchGrants instanceof Map
        ? [...access.branchGrants.keys()].map(String)
        : [...(access?.branchGrants || [])].map(String)
    ),
    student: null,
    childStudentIds: new Set(),
    tutorBranchIds: new Set(),
    assignedBatchIds: new Set(),
  };

  if (role === ROLES.STUDENT) {
    const sCtx = await resolveStudentContext(access, { requireStudentRole: true });
    ctx.student = sCtx.student;
    ctx.enrolledBatchIds = sCtx.enrolledBatchIds;
    return ctx;
  }

  if (role === ROLES.PARENT) {
    const parentDoc = await Parent.findOne({ linkedUserId: access.userId, archivedAt: null })
      .byTenant(instituteId)
      .select('_id')
      .lean();
    if (parentDoc) {
      const links = await StudentGuardian.find({ parentId: parentDoc._id, status: 'active' })
        .byTenant(instituteId)
        .select('studentId')
        .lean();
      for (const l of links) ctx.childStudentIds.add(String(l.studentId));
    }
    return ctx;
  }

  if (role === ROLES.TUTOR) {
    const tutor = await Tutor.findOne({ linkedUserId: access.userId, archivedAt: null })
      .byTenant(instituteId)
      .select('_id status')
      .lean();
    if (tutor && tutor.status === 'active') {
      const [assignments, batches] = await Promise.all([
        TutorBranchAssignment.find({ tutorId: tutor._id }).byTenant(instituteId).select('branchId').lean(),
        Batch.find({ 'tutors.tutorId': tutor._id, archivedAt: null }).byTenant(instituteId).select('_id branchId').lean(),
      ]);
      for (const a of assignments) ctx.tutorBranchIds.add(String(a.branchId));
      for (const b of batches) {
        ctx.assignedBatchIds.add(String(b._id));
        if (b.branchId) ctx.tutorBranchIds.add(String(b.branchId));
      }
    }
  }

  return ctx;
};

const isStudentScopedToAssessment = ({ studentCtx, assessment }) => {
  if (!assessment || String(assessment.instituteId) !== String(studentCtx.instituteId)) return false;
  if (assessment.visibility === ASSESSMENT_VISIBILITY.INSTITUTE_WIDE) return true;
  if (assessment.visibility === ASSESSMENT_VISIBILITY.BRANCH_WIDE) {
    return !assessment.branchId || String(assessment.branchId) === String(studentCtx.student.branchId);
  }
  return (assessment.batchIds || []).some((bid) => studentCtx.enrolledBatchIds.has(String(bid)));
};

const evaluateStudentEligibility = ({ studentCtx, assessment, usedAttemptsCount = 0, hasActiveAttempt = false, now = new Date() }) => {
  if (!isStudentScopedToAssessment({ studentCtx, assessment })) {
    return { eligible: false, code: 'BATCH_MEMBERSHIP_REQUIRED', reason: 'You are not assigned to this assessment.' };
  }

  if (![ASSESSMENT_STATUSES.PUBLISHED, ASSESSMENT_STATUSES.ACTIVE].includes(assessment.status)) {
    return {
      eligible: false,
      code: assessment.status === ASSESSMENT_STATUSES.CLOSED ? 'ASSESSMENT_CLOSED' : 'ASSESSMENT_NOT_AVAILABLE',
      reason: assessment.status === ASSESSMENT_STATUSES.CLOSED ? 'This assessment window has closed.' : 'This assessment is not currently open.',
    };
  }

  if (hasActiveAttempt) {
    return { eligible: true, code: 'RESUME_ACTIVE', reason: 'You have an in-progress attempt ready to resume.' };
  }

  if (assessment.startsAt && now < new Date(assessment.startsAt)) {
    return {
      eligible: false,
      code: 'ASSESSMENT_NOT_STARTED',
      reason: 'This assessment has not started yet.',
    };
  }

  if (assessment.endsAt && now >= new Date(assessment.endsAt)) {
    return {
      eligible: false,
      code: 'ASSESSMENT_WINDOW_ENDED',
      reason: 'The availability window for this assessment has expired.',
    };
  }

  if (assessment.startsAt && Number(assessment.lateStartGraceMinutes || 0) > 0) {
    const cutoff = new Date(new Date(assessment.startsAt).getTime() + Number(assessment.lateStartGraceMinutes) * 60000);
    if (now > cutoff) {
      return {
        eligible: false,
        code: 'LATE_START_WINDOW_EXPIRED',
        reason: `Late-start grace window (${assessment.lateStartGraceMinutes} min) has elapsed.`,
      };
    }
  }

  if (usedAttemptsCount >= Number(assessment.maxAttempts || 1)) {
    return {
      eligible: false,
      code: 'ATTEMPT_LIMIT_REACHED',
      reason: `Maximum allowed attempts (${assessment.maxAttempts}) already used.`,
    };
  }

  return { eligible: true, code: 'ELIGIBLE', reason: 'Ready to start attempt.' };
};

const assertActorCanReadAttempt = ({ access, ctx, attempt, assessment = null }) => {
  if (!attempt || String(attempt.instituteId) !== String(access.instituteId)) {
    throw AppError.notFound('Assessment attempt not found.');
  }
  if (access.role === ROLES.STUDENT) {
    if (!ctx.student || String(attempt.studentId) !== String(ctx.student._id)) {
      throw AppError.notFound('Assessment attempt not found.');
    }
    return true;
  }
  if (access.role === ROLES.PARENT) {
    if (!ctx.childStudentIds.has(String(attempt.studentId))) {
      throw AppError.notFound('Assessment attempt not found.');
    }
    return true;
  }
  if (access.role === ROLES.INSTITUTE_ADMIN) return true;
  if (access.role === ROLES.BRANCH_ADMIN) {
    if (!attempt.branchId || ctx.branchGrants.has(String(attempt.branchId))) return true;
    throw AppError.notFound('Assessment attempt not found.');
  }
  if (access.role === ROLES.TUTOR) {
    const createdByTutor = assessment && String(assessment.createdBy) === ctx.userIdStr;
    const assignedBatch = assessment && (assessment.batchIds || []).some((b) => ctx.assignedBatchIds.has(String(b)));
    if (createdByTutor || assignedBatch || (!attempt.branchId && createdByTutor)) return true;
    throw AppError.notFound('Assessment attempt not found.');
  }
  throw AppError.forbidden('Unauthorized attempt access.');
};

const assertStudentOwnsActiveAttempt = ({ access, studentCtx, attempt }) => {
  if (access.role !== ROLES.STUDENT || !studentCtx?.student) {
    throw AppError.forbidden('Only the owning student may modify or submit this attempt.');
  }
  if (!attempt || String(attempt.instituteId) !== String(access.instituteId) || String(attempt.studentId) !== String(studentCtx.student._id)) {
    throw AppError.notFound('Assessment attempt not found.');
  }
};

module.exports = {
  STAFF_ROLES,
  requireInstituteScope,
  resolveStudentContext,
  resolveAttemptViewerContext,
  isStudentScopedToAssessment,
  evaluateStudentEligibility,
  assertActorCanReadAttempt,
  assertStudentOwnsActiveAttempt,
};
