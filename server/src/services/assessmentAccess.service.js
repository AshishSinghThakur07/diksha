// server/src/services/assessmentAccess.service.js
// Centralized tenant, branch, tutor-batch assignment, academic reference, student/parent visibility,
// and question-selection security guards for Assessment Builder (Module 29).

const AcademicSession = require('../models/AcademicSession');
const Batch = require('../models/Batch');
const Branch = require('../models/Branch');
const Course = require('../models/Course');
const CourseSubject = require('../models/CourseSubject');
const Parent = require('../models/Parent');
const QuestionBank = require('../models/QuestionBank');
const Student = require('../models/Student');
const StudentGuardian = require('../models/StudentGuardian');
const Subject = require('../models/Subject');
const Tutor = require('../models/Tutor');
const TutorBranchAssignment = require('../models/TutorBranchAssignment');
const User = require('../models/User');
const { ASSESSMENT_STATUSES, ASSESSMENT_VISIBILITY } = require('../models/Assessment');
const { QUESTION_STATUSES } = require('../models/Question');
const { PERMISSIONS, roleHasPermission } = require('../authorization/permissions');
const { ROLES } = require('../authorization/roles');
const AppError = require('../utils/AppError');

const STAFF_ROLES = new Set([ROLES.INSTITUTE_ADMIN, ROLES.BRANCH_ADMIN, ROLES.TUTOR]);
const STUDENT_VISIBLE_STATUSES = [
  ASSESSMENT_STATUSES.PUBLISHED,
  ASSESSMENT_STATUSES.ACTIVE,
  ASSESSMENT_STATUSES.CLOSED,
];

const requireInstituteScope = (access) => {
  if (!access?.instituteId) {
    throw AppError.badRequest('An active institute scope is required for assessment operations.', {
      code: 'INSTITUTE_SCOPE_REQUIRED',
    });
  }
  return access.instituteId;
};

const resolveAssessmentActorContext = async (access) => {
  const instituteId = requireInstituteScope(access);
  const role = access?.role;

  const ctx = {
    role,
    userIdStr: String(access?.userId || ''),
    instituteId,
    branchGrants: new Set(
      access?.branchGrants instanceof Map
        ? [...access.branchGrants.keys()].map(String)
        : [...(access?.branchGrants || [])].map(String)
    ),
    tutor: null,
    tutorBranchIds: new Set(),
    assignedBatchIds: new Set(),
    student: null,
    enrolledBatchIds: new Set(),
    parent: null,
    childBatchIds: new Set(),
    childBranchIds: new Set(),
  };

  if (role === ROLES.BRANCH_ADMIN && ctx.branchGrants.size === 0) {
    throw AppError.forbidden('You must be assigned to at least one branch to manage assessments.', {
      code: 'BRANCH_ACCESS_REQUIRED',
    });
  }

  if (role === ROLES.TUTOR) {
    const tutor = await Tutor.findOne({ linkedUserId: access.userId, archivedAt: null })
      .byTenant(instituteId)
      .select('_id status')
      .lean();
    if (tutor && tutor.status === 'active') {
      ctx.tutor = tutor;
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
    return ctx;
  }

  if (role === ROLES.STUDENT) {
    const userDoc = await User.findOne({ _id: access.userId, instituteId, status: 'active' })
      .select('linkedStudentId')
      .lean();
    if (userDoc?.linkedStudentId) {
      const stu = await Student.findOne({ _id: userDoc.linkedStudentId, archivedAt: null })
        .byTenant(instituteId)
        .select('_id branchId status')
        .lean();
      if (stu) {
        ctx.student = stu;
        const batches = await Batch.find({ 'students.studentId': stu._id, archivedAt: null })
          .byTenant(instituteId)
          .select('_id branchId')
          .lean();
        for (const b of batches) ctx.enrolledBatchIds.add(String(b._id));
      }
    }
    return ctx;
  }

  if (role === ROLES.PARENT) {
    const parentDoc = await Parent.findOne({ linkedUserId: access.userId, archivedAt: null })
      .byTenant(instituteId)
      .select('_id status')
      .lean();
    if (parentDoc) {
      ctx.parent = parentDoc;
      const links = await StudentGuardian.find({ parentId: parentDoc._id, status: 'active' })
        .byTenant(instituteId)
        .select('studentId')
        .lean();
      const linkedStudentIds = links.map((l) => l.studentId);
      if (linkedStudentIds.length > 0) {
        const activeStudents = await Student.find({ _id: { $in: linkedStudentIds }, archivedAt: null })
          .byTenant(instituteId)
          .select('_id branchId')
          .lean();
        for (const s of activeStudents) {
          if (s.branchId) ctx.childBranchIds.add(String(s.branchId));
        }
        const validIds = activeStudents.map((s) => s._id);
        if (validIds.length > 0) {
          const batches = await Batch.find({ 'students.studentId': { $in: validIds }, archivedAt: null })
            .byTenant(instituteId)
            .select('_id branchId')
            .lean();
          for (const b of batches) ctx.childBatchIds.add(String(b._id));
        }
      }
    }
  }

  return ctx;
};

const validateAssessmentScopeAndBatches = async ({ access, ctx, payload, existing = null }) => {
  const instituteId = requireInstituteScope(access);

  if (!STAFF_ROLES.has(access.role)) {
    throw AppError.forbidden('Only institute administrators or teachers may author assessments.');
  }
  if (access.role === ROLES.TUTOR && !ctx.tutor) {
    throw AppError.forbidden('Your tutor profile is inactive or not linked to this institute.');
  }

  const branchId = payload.branchId !== undefined ? payload.branchId : existing?.branchId || null;
  const sessionId = payload.academicSessionId !== undefined ? payload.academicSessionId : existing?.academicSessionId || null;
  const courseId = payload.courseId !== undefined ? payload.courseId : existing?.courseId || null;
  const subjectId = payload.subjectId !== undefined ? payload.subjectId : existing?.subjectId || null;
  const batchIds = payload.batchIds !== undefined ? [...new Set(payload.batchIds.map(String))] : (existing?.batchIds || []).map(String);

  if (branchId) {
    const branch = await Branch.findOne({ _id: branchId }).byTenant(instituteId).select('_id status').lean();
    if (!branch) {
      throw AppError.badRequest('Selected branch does not exist in your institute.', { code: 'INVALID_ACADEMIC_REFERENCE' });
    }
    if (branch.status === 'archived') {
      throw AppError.forbidden('Cannot assign assessments to an archived branch.', { code: 'BRANCH_ARCHIVED' });
    }
    if (branch.status === 'suspended' && !access.isInstituteWide) {
      throw AppError.forbidden('This branch is suspended; only institute administrators may modify its assessments.', {
        code: 'BRANCH_SUSPENDED',
      });
    }
    if (access.role === ROLES.BRANCH_ADMIN && !ctx.branchGrants.has(String(branchId))) {
      throw AppError.forbidden('You cannot manage assessments for an unassigned branch.');
    }
    if (access.role === ROLES.TUTOR && !ctx.tutorBranchIds.has(String(branchId))) {
      throw AppError.forbidden('Tutors can only create assessments within assigned branches.');
    }
  }

  if (sessionId) {
    const sess = await AcademicSession.findOne({ _id: sessionId, archivedAt: null }).byTenant(instituteId).select('_id branchId').lean();
    if (!sess) {
      throw AppError.badRequest('Selected academic session was not found in your institute.', { code: 'INVALID_ACADEMIC_REFERENCE' });
    }
    if (sess.branchId && branchId && String(sess.branchId) !== String(branchId)) {
      throw AppError.badRequest('Selected academic session belongs to a different branch.', { code: 'INVALID_ACADEMIC_REFERENCE' });
    }
  }

  if (courseId) {
    const course = await Course.findOne({ _id: courseId, archivedAt: null }).byTenant(instituteId).select('_id').lean();
    if (!course) {
      throw AppError.badRequest('Selected course was not found in your institute.', { code: 'INVALID_ACADEMIC_REFERENCE' });
    }
  }

  if (subjectId) {
    const subject = await Subject.findOne({ _id: subjectId, archivedAt: null }).byTenant(instituteId).select('_id').lean();
    if (!subject) {
      throw AppError.badRequest('Selected subject was not found in your institute.', { code: 'INVALID_ACADEMIC_REFERENCE' });
    }
  }

  if (courseId && subjectId) {
    const csLink = await CourseSubject.findOne({ courseId, subjectId, status: 'active' }).byTenant(instituteId).select('_id').lean();
    if (!csLink) {
      throw AppError.badRequest('Selected subject is not linked to the chosen course syllabus.', {
        code: 'INVALID_ACADEMIC_REFERENCE',
      });
    }
  }

  if (batchIds.length > 0) {
    const batches = await Batch.find({ _id: { $in: batchIds }, archivedAt: null })
      .byTenant(instituteId)
      .select('_id branchId')
      .lean();
    if (batches.length !== batchIds.length) {
      throw AppError.badRequest('One or more assigned batches do not exist or are archived in your institute.', {
        code: 'INVALID_BATCH_REFERENCE',
      });
    }
    for (const b of batches) {
      if (branchId && String(b.branchId) !== String(branchId)) {
        throw AppError.badRequest('Assigned batches must belong to the assessment branch scope.', {
          code: 'INVALID_BATCH_REFERENCE',
        });
      }
      if (access.role === ROLES.BRANCH_ADMIN && !ctx.branchGrants.has(String(b.branchId))) {
        throw AppError.forbidden('You cannot assign an assessment to batches outside your branch grants.');
      }
      if (access.role === ROLES.TUTOR && !ctx.assignedBatchIds.has(String(b._id))) {
        throw AppError.forbidden('Tutors can only assign assessments to batches they teach.');
      }
    }
  }

  return { branchId, sessionId, courseId, subjectId, batchIds };
};

const buildAssessmentReadScopeFilter = ({ ctx }) => {
  if (ctx.role === ROLES.INSTITUTE_ADMIN) {
    return {};
  }

  if (ctx.role === ROLES.BRANCH_ADMIN) {
    const grantIds = [...ctx.branchGrants];
    return {
      $or: [{ branchId: null }, { branchId: { $in: grantIds } }, { createdBy: ctx.userIdStr }],
    };
  }

  if (ctx.role === ROLES.TUTOR) {
    const tutorBranches = [...ctx.tutorBranchIds];
    const tutorBatches = [...ctx.assignedBatchIds];
    return {
      $or: [
        { createdBy: ctx.userIdStr },
        ...(tutorBatches.length ? [{ batchIds: { $in: tutorBatches } }] : []),
        ...(tutorBranches.length ? [{ branchId: { $in: tutorBranches }, visibility: { $ne: ASSESSMENT_VISIBILITY.BATCH_RESTRICTED } }] : []),
      ],
    };
  }

  if (ctx.role === ROLES.STUDENT) {
    const batchIds = [...ctx.enrolledBatchIds];
    const studentBranchId = ctx.student?.branchId ? String(ctx.student.branchId) : null;
    const orClauses = [{ visibility: ASSESSMENT_VISIBILITY.INSTITUTE_WIDE }];
    if (batchIds.length > 0) orClauses.push({ batchIds: { $in: batchIds } });
    if (studentBranchId) orClauses.push({ visibility: ASSESSMENT_VISIBILITY.BRANCH_WIDE, branchId: studentBranchId });
    return {
      status: { $in: STUDENT_VISIBLE_STATUSES },
      $or: orClauses,
    };
  }

  if (ctx.role === ROLES.PARENT) {
    const batchIds = [...ctx.childBatchIds];
    const branchIds = [...ctx.childBranchIds];
    const orClauses = [{ visibility: ASSESSMENT_VISIBILITY.INSTITUTE_WIDE }];
    if (batchIds.length > 0) orClauses.push({ batchIds: { $in: batchIds } });
    if (branchIds.length > 0) orClauses.push({ visibility: ASSESSMENT_VISIBILITY.BRANCH_WIDE, branchId: { $in: branchIds } });
    return {
      status: { $in: STUDENT_VISIBLE_STATUSES },
      $or: orClauses,
    };
  }

  return { _id: null };
};

const canActorReadAssessment = ({ access, ctx, assessment }) => {
  if (!assessment || String(assessment.instituteId) !== String(access.instituteId)) return false;

  if (access.role === ROLES.INSTITUTE_ADMIN) return true;

  if (access.role === ROLES.BRANCH_ADMIN) {
    return (
      String(assessment.createdBy) === ctx.userIdStr ||
      !assessment.branchId ||
      ctx.branchGrants.has(String(assessment.branchId))
    );
  }

  if (access.role === ROLES.TUTOR) {
    if (String(assessment.createdBy) === ctx.userIdStr) return true;
    const hasBatch = (assessment.batchIds || []).some((id) => ctx.assignedBatchIds.has(String(id)));
    if (hasBatch) return true;
    if (
      assessment.visibility !== ASSESSMENT_VISIBILITY.BATCH_RESTRICTED &&
      assessment.branchId &&
      ctx.tutorBranchIds.has(String(assessment.branchId))
    ) {
      return true;
    }
    return false;
  }

  if (access.role === ROLES.STUDENT || access.role === ROLES.PARENT) {
    if (!STUDENT_VISIBLE_STATUSES.includes(assessment.status)) return false;
    if (assessment.visibility === ASSESSMENT_VISIBILITY.INSTITUTE_WIDE) return true;
    const allowedBatches = access.role === ROLES.STUDENT ? ctx.enrolledBatchIds : ctx.childBatchIds;
    if ((assessment.batchIds || []).some((id) => allowedBatches.has(String(id)))) return true;
    const allowedBranches =
      access.role === ROLES.STUDENT
        ? new Set(ctx.student?.branchId ? [String(ctx.student.branchId)] : [])
        : ctx.childBranchIds;
    if (assessment.visibility === ASSESSMENT_VISIBILITY.BRANCH_WIDE && assessment.branchId && allowedBranches.has(String(assessment.branchId))) {
      return true;
    }
    return false;
  }

  return false;
};

const assertActorCanMutateAssessment = ({ access, ctx, assessment, permission }) => {
  if (!STAFF_ROLES.has(access.role) || !roleHasPermission(access.role, permission)) {
    throw AppError.forbidden('You do not have permission to perform this assessment action.');
  }
  if (access.role === ROLES.INSTITUTE_ADMIN) return true;

  const isCreator = String(assessment.createdBy) === ctx.userIdStr;
  if (access.role === ROLES.BRANCH_ADMIN) {
    if (isCreator || !assessment.branchId || ctx.branchGrants.has(String(assessment.branchId))) return true;
    throw AppError.forbidden('You cannot modify assessments outside your assigned branch.');
  }

  if (access.role === ROLES.TUTOR) {
    const sharesBatch = (assessment.batchIds || []).some((id) => ctx.assignedBatchIds.has(String(id)));
    if (isCreator || sharesBatch) return true;
    throw AppError.forbidden('Tutors can only manage assessments they created or for their assigned batches.');
  }

  throw AppError.forbidden('Unauthorized assessment modification.');
};

const canActorViewAnswerKeys = ({ access, ctx, assessment }) => {
  if (!STAFF_ROLES.has(access.role) || !roleHasPermission(access.role, PERMISSIONS.QUESTION_READ)) {
    return false;
  }
  return canActorReadAssessment({ access, ctx, assessment });
};

const canTutorOrAdminSelectQuestion = ({ access, ctx, question }) => {
  if (!question || question.status === QUESTION_STATUSES.ARCHIVED) return false;
  if (access.role === ROLES.INSTITUTE_ADMIN) return true;
  if (access.role === ROLES.BRANCH_ADMIN) {
    return (
      String(question.createdBy) === ctx.userIdStr ||
      !question.branchId ||
      ctx.branchGrants.has(String(question.branchId))
    );
  }
  if (access.role === ROLES.TUTOR) {
    if (String(question.createdBy) === ctx.userIdStr) return true;
    if (question.status === QUESTION_STATUSES.PUBLISHED) {
      return !question.branchId || ctx.tutorBranchIds.has(String(question.branchId));
    }
    return false;
  }
  return false;
};

const assertTutorOrAdminBankReadable = async ({ access, ctx, bankId, instituteId }) => {
  const bank = await QuestionBank.findOne({ _id: bankId, status: 'active' }).byTenant(instituteId).lean();
  if (!bank) {
    throw AppError.notFound('Question bank collection was not found.');
  }
  if (access.role === ROLES.INSTITUTE_ADMIN) return bank;
  if (String(bank.ownerId) === ctx.userIdStr) return bank;
  if (bank.visibility === 'institute') return bank;
  if (bank.visibility === 'department') {
    if (access.role === ROLES.BRANCH_ADMIN && (!bank.branchId || ctx.branchGrants.has(String(bank.branchId)))) return bank;
    if (access.role === ROLES.TUTOR && (!bank.branchId || ctx.tutorBranchIds.has(String(bank.branchId)))) return bank;
  }
  throw AppError.forbidden('You do not have access to sample from this private question bank.');
};

module.exports = {
  STAFF_ROLES,
  STUDENT_VISIBLE_STATUSES,
  requireInstituteScope,
  resolveAssessmentActorContext,
  validateAssessmentScopeAndBatches,
  buildAssessmentReadScopeFilter,
  canActorReadAssessment,
  assertActorCanMutateAssessment,
  canActorViewAnswerKeys,
  canTutorOrAdminSelectQuestion,
  assertTutorOrAdminBankReadable,
};
