// server/src/services/quizAccess.service.js
// Centralized tenant scope, branch/batch/tutor ownership & student/parent access verification for Module 32 Quizzes.

const AcademicSession = require('../models/AcademicSession');
const Batch = require('../models/Batch');
const Course = require('../models/Course');
const Student = require('../models/Student');
const Subject = require('../models/Subject');
const { QUIZ_STATUSES, QUIZ_VISIBILITIES } = require('../models/Quiz');
const { ROLES } = require('../authorization/roles');
const AppError = require('../utils/AppError');
const attemptAccess = require('./assessmentAttemptAccess.service');

const VISIBLE_STUDENT_QUIZ_STATUSES = new Set([
  QUIZ_STATUSES.PUBLISHED,
  QUIZ_STATUSES.ACTIVE,
  QUIZ_STATUSES.CLOSED,
]);

const assertQuizReferencesBelongToInstitute = async ({ instituteId, payload = {} }) => {
  const checks = [];
  if (payload.subjectId) {
    checks.push(
      Subject.exists({ _id: payload.subjectId, archivedAt: null }).byTenant(instituteId).then((ok) => {
        if (!ok) throw AppError.badRequest('Subject not found in your institute.', { code: 'INVALID_SUBJECT' });
      })
    );
  }
  if (payload.courseId) {
    checks.push(
      Course.exists({ _id: payload.courseId, archivedAt: null }).byTenant(instituteId).then((ok) => {
        if (!ok) throw AppError.badRequest('Course not found in your institute.', { code: 'INVALID_COURSE' });
      })
    );
  }
  if (payload.academicSessionId) {
    checks.push(
      AcademicSession.exists({ _id: payload.academicSessionId, archivedAt: null }).byTenant(instituteId).then((ok) => {
        if (!ok) throw AppError.badRequest('Academic session not found in your institute.', { code: 'INVALID_SESSION' });
      })
    );
  }
  if (Array.isArray(payload.batchIds) && payload.batchIds.length > 0) {
    const uniqueIds = [...new Set(payload.batchIds.map(String))];
    checks.push(
      Batch.find({ _id: { $in: uniqueIds }, archivedAt: null })
        .byTenant(instituteId)
        .select('_id branchId')
        .lean()
        .then((rows) => {
          if (rows.length !== uniqueIds.length) {
            throw AppError.badRequest('One or more assigned batches do not belong to your institute.', { code: 'INVALID_BATCH' });
          }
          return rows;
        })
    );
  }
  await Promise.all(checks);
};

const assertStaffCanManageQuiz = ({ access, ctx, quiz, targetBranchId = undefined, targetBatchIds = undefined }) => {
  if (!attemptAccess.STAFF_ROLES.has(access.role)) {
    throw AppError.forbidden('Only authorized faculty and administrators may manage quizzes.');
  }
  if (access.role === ROLES.INSTITUTE_ADMIN) return true;

  const branchId = targetBranchId !== undefined ? targetBranchId : quiz?.branchId;
  if (access.role === ROLES.BRANCH_ADMIN) {
    if (branchId && !ctx.branchGrants.has(String(branchId))) {
      throw AppError.notFound('Quiz not found.');
    }
    if (!branchId && quiz && String(quiz.createdBy) !== ctx.userIdStr) {
      throw AppError.notFound('Quiz not found.');
    }
    return true;
  }

  if (access.role === ROLES.TUTOR) {
    if (branchId && ctx.tutorBranchIds.size > 0 && !ctx.tutorBranchIds.has(String(branchId))) {
      throw AppError.forbidden('You can only manage quizzes in your assigned branches.');
    }
    if (quiz) {
      const isCreator = String(quiz.createdBy) === ctx.userIdStr;
      const inBatch = (quiz.batchIds || []).some((b) => ctx.assignedBatchIds.has(String(b)));
      if (!isCreator && !inBatch) {
        throw AppError.notFound('Quiz not found.');
      }
    }
    if (Array.isArray(targetBatchIds)) {
      for (const bId of targetBatchIds) {
        if (!ctx.assignedBatchIds.has(String(bId))) {
          throw AppError.forbidden('You can only assign quizzes to batches you teach.');
        }
      }
    }
    return true;
  }

  throw AppError.forbidden('Unauthorized quiz access.');
};

const isStudentOrParentScopedToQuiz = ({ access, ctx, quiz }) => {
  if (!quiz || String(quiz.instituteId) !== String(ctx.instituteId)) return false;

  if (quiz.isSelfPractice) {
    if (access.role === ROLES.STUDENT) {
      return Boolean(ctx.student && String(quiz.ownerStudentId) === String(ctx.student._id));
    }
    if (access.role === ROLES.PARENT) {
      return ctx.childStudentIds.has(String(quiz.ownerStudentId));
    }
    return false;
  }

  if (!VISIBLE_STUDENT_QUIZ_STATUSES.has(quiz.status)) return false;

  if (quiz.visibility === QUIZ_VISIBILITIES.INSTITUTE_WIDE) return true;
  if (access.role === ROLES.STUDENT && ctx.student) {
    if (quiz.visibility === QUIZ_VISIBILITIES.BRANCH_WIDE) {
      return !quiz.branchId || String(ctx.student.branchId) === String(quiz.branchId);
    }
    if (quiz.visibility === QUIZ_VISIBILITIES.BATCH_RESTRICTED) {
      return (quiz.batchIds || []).some((b) => ctx.enrolledBatchIds?.has(String(b)));
    }
  }
  if (access.role === ROLES.PARENT) {
    if (!ctx.childStudentIds || ctx.childStudentIds.size === 0) return false;
    if (ctx.targetChildStudent) {
      if (quiz.visibility === QUIZ_VISIBILITIES.BRANCH_WIDE) {
        return !quiz.branchId || String(ctx.targetChildStudent.branchId) === String(quiz.branchId);
      }
      if (quiz.visibility === QUIZ_VISIBILITIES.BATCH_RESTRICTED) {
        return (quiz.batchIds || []).some((b) => ctx.enrolledBatchIds?.has(String(b)));
      }
    }
    return true;
  }
  return false;
};

const resolveParentTargetStudentScope = async ({ instituteId, ctx, requestedStudentId = null }) => {
  if (!ctx.childStudentIds || ctx.childStudentIds.size === 0) {
    return null;
  }
  const targetId = requestedStudentId ? String(requestedStudentId) : [...ctx.childStudentIds][0];
  if (!ctx.childStudentIds.has(targetId)) {
    throw AppError.forbidden('You can only access quiz information for your linked children.');
  }

  const [student, batches] = await Promise.all([
    Student.findOne({ _id: targetId, archivedAt: null })
      .byTenant(instituteId)
      .select('_id branchId firstName lastName status')
      .lean(),
    Batch.find({ 'students.studentId': targetId, archivedAt: null })
      .byTenant(instituteId)
      .select('_id branchId')
      .lean(),
  ]);

  if (!student) {
    throw AppError.notFound('Linked student record not found.');
  }

  return {
    student,
    studentIdStr: String(student._id),
    enrolledBatchIds: new Set(batches.map((b) => String(b._id))),
  };
};

module.exports = {
  STAFF_ROLES: attemptAccess.STAFF_ROLES,
  VISIBLE_STUDENT_QUIZ_STATUSES,
  requireInstituteScope: attemptAccess.requireInstituteScope,
  resolveStudentContext: attemptAccess.resolveStudentContext,
  resolveAttemptViewerContext: attemptAccess.resolveAttemptViewerContext,
  assertQuizReferencesBelongToInstitute,
  assertStaffCanManageQuiz,
  isStudentOrParentScopedToQuiz,
  resolveParentTargetStudentScope,
};
