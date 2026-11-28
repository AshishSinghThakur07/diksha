// server/src/services/questionBankAccess.service.js
// Centralized tenant, branch, tutor assignment, academic mapping, Module 21 attachment,
// and answer-key security guard for Question Bank Management (Module 26).

const AcademicSession = require('../models/AcademicSession');
const Batch = require('../models/Batch');
const Branch = require('../models/Branch');
const Course = require('../models/Course');
const CourseSubject = require('../models/CourseSubject');
const File = require('../models/File');
const Subject = require('../models/Subject');
const Tutor = require('../models/Tutor');
const TutorBranchAssignment = require('../models/TutorBranchAssignment');
const { QUESTION_STATUSES } = require('../models/Question');
const { QUESTION_BANK_STATUS, QUESTION_BANK_VISIBILITY } = require('../models/QuestionBank');
const { PERMISSIONS, roleHasPermission } = require('../authorization/permissions');
const { ROLES } = require('../authorization/roles');
const AppError = require('../utils/AppError');

const STAFF_ROLES = new Set([ROLES.INSTITUTE_ADMIN, ROLES.BRANCH_ADMIN, ROLES.TUTOR]);

const requireInstituteScope = (access) => {
  if (!access?.instituteId) {
    throw AppError.badRequest('An active institute scope is required for question bank operations.', {
      code: 'INSTITUTE_SCOPE_REQUIRED',
    });
  }
  return access.instituteId;
};

const assertStaffRole = (access) => {
  if (!access || !STAFF_ROLES.has(access.role)) {
    throw AppError.forbidden('Only authorized institute staff and tutors may access the question bank.');
  }
};

const resolveQuestionBankActorContext = async (access) => {
  assertStaffRole(access);
  const role = access.role;
  const instituteId = requireInstituteScope(access);

  const ctx = {
    role,
    userIdStr: String(access.userId || ''),
    instituteId,
    branchGrants: new Set(
      access.branchGrants instanceof Map
        ? [...access.branchGrants.keys()].map(String)
        : [...(access.branchGrants || [])].map(String)
    ),
    tutor: null,
    tutorBranchIds: new Set(),
    assignedBatchIds: new Set(),
  };

  if (role === ROLES.BRANCH_ADMIN && ctx.branchGrants.size === 0) {
    throw AppError.forbidden('You must be assigned to at least one branch to access the question bank.', {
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
  }

  return ctx;
};

const validateAcademicAndFileReferences = async ({ access, ctx, payload, existing = null }) => {
  const instituteId = requireInstituteScope(access);

  if (access.role === ROLES.TUTOR && !ctx.tutor) {
    throw AppError.forbidden('Your tutor profile is inactive or not linked to this institute.');
  }

  const branchId = payload.branchId !== undefined ? payload.branchId : existing?.branchId || null;
  const sessionId = payload.academicSessionId !== undefined ? payload.academicSessionId : existing?.academicSessionId || null;
  const courseId = payload.courseId !== undefined ? payload.courseId : existing?.courseId || null;
  const subjectId = payload.subjectId !== undefined ? payload.subjectId : existing?.subjectId || null;

  if (branchId) {
    const branch = await Branch.findOne({ _id: branchId }).byTenant(instituteId).select('_id status').lean();
    if (!branch) {
      throw AppError.badRequest('Selected branch does not exist in your institute.', {
        code: 'INVALID_ACADEMIC_REFERENCE',
      });
    }
    if (branch.status === 'archived') {
      throw AppError.forbidden('Cannot create or modify question bank items in an archived branch.', {
        code: 'BRANCH_ARCHIVED',
      });
    }
    if (branch.status === 'suspended' && !access.isInstituteWide) {
      throw AppError.forbidden('This branch is suspended; only institute administrators may modify its question bank.', {
        code: 'BRANCH_SUSPENDED',
      });
    }
    if (access.role === ROLES.BRANCH_ADMIN && !ctx.branchGrants.has(String(branchId))) {
      throw AppError.forbidden('You cannot manage question bank items for an unassigned branch.');
    }
    if (access.role === ROLES.TUTOR && !ctx.tutorBranchIds.has(String(branchId))) {
      throw AppError.forbidden('Tutors can only scope question bank items to branches they are assigned to.');
    }
  }

  if (sessionId) {
    const sess = await AcademicSession.findOne({ _id: sessionId, archivedAt: null })
      .byTenant(instituteId)
      .select('_id branchId')
      .lean();
    if (!sess) {
      throw AppError.badRequest('Selected academic session was not found in your institute.', {
        code: 'INVALID_ACADEMIC_REFERENCE',
      });
    }
    if (sess.branchId && branchId && String(sess.branchId) !== String(branchId)) {
      throw AppError.badRequest('Selected academic session belongs to a different branch.', {
        code: 'INVALID_ACADEMIC_REFERENCE',
      });
    }
  }

  if (courseId) {
    const course = await Course.findOne({ _id: courseId, archivedAt: null }).byTenant(instituteId).select('_id').lean();
    if (!course) {
      throw AppError.badRequest('Selected course was not found in your institute.', {
        code: 'INVALID_ACADEMIC_REFERENCE',
      });
    }
  }

  if (subjectId) {
    const subject = await Subject.findOne({ _id: subjectId, archivedAt: null }).byTenant(instituteId).select('_id').lean();
    if (!subject) {
      throw AppError.badRequest('Selected subject was not found in your institute.', {
        code: 'INVALID_ACADEMIC_REFERENCE',
      });
    }
  }

  if (courseId && subjectId) {
    const csLink = await CourseSubject.findOne({ courseId, subjectId, status: 'active' })
      .byTenant(instituteId)
      .select('_id')
      .lean();
    if (!csLink) {
      throw AppError.badRequest('Selected subject is not linked to the chosen course syllabus.', {
        code: 'INVALID_ACADEMIC_REFERENCE',
      });
    }
  }

  // Validate Module 21 File references (question, options, matching items, passage media, subQuestions)
  const attachmentFileIds =
    payload.attachmentFileIds !== undefined
      ? payload.attachmentFileIds.map(String)
      : (existing?.attachmentFileIds || []).map(String);
  const optionFileIds = (payload.options !== undefined ? payload.options : existing?.options || [])
    .map((o) => o?.attachmentFileId)
    .filter(Boolean)
    .map(String);
  const effectiveConfig = payload.typeConfig !== undefined ? payload.typeConfig : existing?.typeConfig || {};
  const matchingLeftFiles = (effectiveConfig?.matching?.leftItems || []).map((i) => i?.attachmentFileId).filter(Boolean).map(String);
  const matchingRightFiles = (effectiveConfig?.matching?.rightItems || []).map((i) => i?.attachmentFileId).filter(Boolean).map(String);
  const passageFiles = (effectiveConfig?.passage?.attachmentFileIds || []).filter(Boolean).map(String);
  const subOptionFiles = (effectiveConfig?.subQuestions || [])
    .flatMap((sq) => (sq?.options || []).map((o) => o?.attachmentFileId))
    .filter(Boolean)
    .map(String);
  const allFileIds = [
    ...new Set([...attachmentFileIds, ...optionFileIds, ...matchingLeftFiles, ...matchingRightFiles, ...passageFiles, ...subOptionFiles]),
  ];

  if (allFileIds.length > 0) {
    const files = await File.find({ _id: { $in: allFileIds }, status: 'active' })
      .byTenant(instituteId)
      .select('_id uploadedBy accessLevel category')
      .lean();
    if (files.length !== allFileIds.length) {
      throw AppError.badRequest('One or more attached files were not found or are not active in your institute.', {
        code: 'INVALID_FILE_REFERENCE',
      });
    }
    for (const f of files) {
      if (!['question_bank', 'study_material'].includes(f.category)) {
        throw AppError.badRequest('Question attachments must use the "question_bank" or "study_material" category.', {
          code: 'INVALID_FILE_CATEGORY',
        });
      }
      if (access.role === ROLES.TUTOR && String(f.uploadedBy) !== ctx.userIdStr && f.accessLevel === 'private') {
        throw AppError.forbidden('You cannot attach another user’s private file.');
      }
    }
  }

  return { allFileIds };
};

const buildQuestionReadScopeFilter = ({ ctx }) => {
  if (ctx.role === ROLES.INSTITUTE_ADMIN) {
    return {};
  }
  if (ctx.role === ROLES.BRANCH_ADMIN) {
    return {
      $or: [
        { branchId: null },
        { branchId: { $in: [...ctx.branchGrants] } },
        { createdBy: ctx.userIdStr },
      ],
    };
  }
  if (ctx.role === ROLES.TUTOR) {
    const branchIds = [...ctx.tutorBranchIds];
    return {
      $or: [
        { createdBy: ctx.userIdStr },
        {
          status: QUESTION_STATUSES.PUBLISHED,
          ...(branchIds.length ? { $or: [{ branchId: null }, { branchId: { $in: branchIds } }] } : { branchId: null }),
        },
      ],
    };
  }
  return { _id: null };
};

const canActorReadQuestion = ({ access, ctx, question }) => {
  if (!roleHasPermission(access?.role, PERMISSIONS.QUESTION_READ)) return false;
  if (!STAFF_ROLES.has(ctx.role)) return false;
  if (ctx.role === ROLES.INSTITUTE_ADMIN) return true;
  if (String(question.createdBy) === ctx.userIdStr) return true;
  if (ctx.role === ROLES.BRANCH_ADMIN) {
    return !question.branchId || ctx.branchGrants.has(String(question.branchId));
  }
  if (ctx.role === ROLES.TUTOR) {
    if (question.status !== QUESTION_STATUSES.PUBLISHED) return false;
    return !question.branchId || ctx.tutorBranchIds.has(String(question.branchId));
  }
  return false;
};

const canActorViewAnswerKey = ({ access, ctx, question }) => {
  if (!canActorReadQuestion({ access, ctx, question })) return false;
  if (ctx.role === ROLES.INSTITUTE_ADMIN || ctx.role === ROLES.BRANCH_ADMIN) return true;
  if (ctx.role === ROLES.TUTOR) {
    // Tutors can see answer keys on questions they authored or published questions in their scope
    return String(question.createdBy) === ctx.userIdStr || question.status === QUESTION_STATUSES.PUBLISHED;
  }
  return false;
};

const assertCanMutateQuestion = async ({ access, ctx, question, permission }) => {
  if (!roleHasPermission(access?.role, permission)) {
    throw AppError.forbidden('Your role does not have permission to perform this question action.');
  }
  assertStaffRole(access);

  if (question.branchId) {
    const branch = await Branch.findOne({ _id: question.branchId }).byTenant(ctx.instituteId).select('status').lean();
    if (branch?.status === 'archived') {
      throw AppError.forbidden('Cannot modify questions belonging to an archived branch.', {
        code: 'BRANCH_ARCHIVED',
      });
    }
    if (branch?.status === 'suspended' && !access.isInstituteWide) {
      throw AppError.forbidden('This branch is suspended; only institute administrators may modify its questions.', {
        code: 'BRANCH_SUSPENDED',
      });
    }
  }

  if (ctx.role === ROLES.INSTITUTE_ADMIN) return true;

  if (ctx.role === ROLES.BRANCH_ADMIN) {
    if (String(question.createdBy) === ctx.userIdStr) return true;
    if (!question.branchId || ctx.branchGrants.has(String(question.branchId))) return true;
    throw AppError.forbidden('Branch administrators can only modify questions in their granted branches.');
  }

  if (ctx.role === ROLES.TUTOR) {
    if (!ctx.tutor) throw AppError.forbidden('Your tutor profile is inactive or unlinked.');
    if (String(question.createdBy) !== ctx.userIdStr) {
      throw AppError.forbidden('Tutors can only modify or archive questions they created.');
    }
    if (question.branchId && !ctx.tutorBranchIds.has(String(question.branchId))) {
      throw AppError.forbidden('This question belongs to a branch you are no longer assigned to.');
    }
    return true;
  }

  throw AppError.forbidden();
};

const buildBankReadScopeFilter = ({ ctx }) => {
  if (ctx.role === ROLES.INSTITUTE_ADMIN) {
    return {};
  }
  if (ctx.role === ROLES.BRANCH_ADMIN) {
    return {
      $or: [
        { ownerId: ctx.userIdStr },
        { visibility: QUESTION_BANK_VISIBILITY.INSTITUTE },
        {
          visibility: QUESTION_BANK_VISIBILITY.DEPARTMENT,
          $or: [{ branchId: null }, { branchId: { $in: [...ctx.branchGrants] } }],
        },
      ],
    };
  }
  if (ctx.role === ROLES.TUTOR) {
    const branchIds = [...ctx.tutorBranchIds];
    return {
      $or: [
        { ownerId: ctx.userIdStr },
        { status: QUESTION_BANK_STATUS.ACTIVE, visibility: QUESTION_BANK_VISIBILITY.INSTITUTE },
        {
          status: QUESTION_BANK_STATUS.ACTIVE,
          visibility: QUESTION_BANK_VISIBILITY.DEPARTMENT,
          ...(branchIds.length ? { $or: [{ branchId: null }, { branchId: { $in: branchIds } }] } : { branchId: null }),
        },
      ],
    };
  }
  return { _id: null };
};

const canActorReadBank = ({ access, ctx, bank }) => {
  if (!roleHasPermission(access?.role, PERMISSIONS.QUESTION_BANK_READ)) return false;
  if (!STAFF_ROLES.has(ctx.role)) return false;
  if (ctx.role === ROLES.INSTITUTE_ADMIN) return true;
  if (String(bank.ownerId) === ctx.userIdStr) return true;
  if (bank.visibility === QUESTION_BANK_VISIBILITY.PRIVATE) return false;
  if (ctx.role === ROLES.BRANCH_ADMIN) {
    return bank.visibility === QUESTION_BANK_VISIBILITY.INSTITUTE || !bank.branchId || ctx.branchGrants.has(String(bank.branchId));
  }
  if (ctx.role === ROLES.TUTOR) {
    if (bank.status !== QUESTION_BANK_STATUS.ACTIVE) return false;
    if (bank.visibility === QUESTION_BANK_VISIBILITY.INSTITUTE) return true;
    return !bank.branchId || ctx.tutorBranchIds.has(String(bank.branchId));
  }
  return false;
};

const assertCanMutateBank = async ({ access, ctx, bank, permission }) => {
  if (!roleHasPermission(access?.role, permission)) {
    throw AppError.forbidden('Your role does not have permission to modify this question bank.');
  }
  assertStaffRole(access);

  if (bank.branchId) {
    const branch = await Branch.findOne({ _id: bank.branchId }).byTenant(ctx.instituteId).select('status').lean();
    if (branch?.status === 'archived') {
      throw AppError.forbidden('Cannot modify question banks belonging to an archived branch.', {
        code: 'BRANCH_ARCHIVED',
      });
    }
    if (branch?.status === 'suspended' && !access.isInstituteWide) {
      throw AppError.forbidden('This branch is suspended; only institute administrators may modify its question banks.', {
        code: 'BRANCH_SUSPENDED',
      });
    }
  }

  if (ctx.role === ROLES.INSTITUTE_ADMIN) return true;

  if (ctx.role === ROLES.BRANCH_ADMIN) {
    if (String(bank.ownerId) === ctx.userIdStr) return true;
    if (bank.visibility === QUESTION_BANK_VISIBILITY.PRIVATE) {
      throw AppError.forbidden('Only the owner or an institute administrator can modify a private question bank.');
    }
    if (!bank.branchId || ctx.branchGrants.has(String(bank.branchId))) return true;
    throw AppError.forbidden('Branch administrators can only modify question banks in their granted branches.');
  }

  if (ctx.role === ROLES.TUTOR) {
    if (!ctx.tutor) throw AppError.forbidden('Your tutor profile is inactive or unlinked.');
    if (String(bank.ownerId) !== ctx.userIdStr) {
      throw AppError.forbidden('Tutors can only modify or manage items in question banks they own.');
    }
    return true;
  }

  throw AppError.forbidden();
};

module.exports = {
  STAFF_ROLES,
  requireInstituteScope,
  assertStaffRole,
  resolveQuestionBankActorContext,
  validateAcademicAndFileReferences,
  buildQuestionReadScopeFilter,
  canActorReadQuestion,
  canActorViewAnswerKey,
  assertCanMutateQuestion,
  buildBankReadScopeFilter,
  canActorReadBank,
  assertCanMutateBank,
};
