// server/src/services/assignmentAccess.service.js
// Centralized tenant, branch, teacher-assignment, student enrollment, parent-guardian,
// and academic/file validation guards (Module 24).

const AcademicSession = require('../models/AcademicSession');
const Batch = require('../models/Batch');
const Branch = require('../models/Branch');
const Course = require('../models/Course');
const CourseSubject = require('../models/CourseSubject');
const File = require('../models/File');
const Parent = require('../models/Parent');
const Student = require('../models/Student');
const StudentGuardian = require('../models/StudentGuardian');
const StudyMaterial = require('../models/StudyMaterial');
const Subject = require('../models/Subject');
const Tutor = require('../models/Tutor');
const TutorBranchAssignment = require('../models/TutorBranchAssignment');
const User = require('../models/User');
const { ASSIGNMENT_STATUS } = require('../models/Assignment');
const { PERMISSIONS, roleHasPermission } = require('../authorization/permissions');
const { ROLES } = require('../authorization/roles');
const AppError = require('../utils/AppError');

const requireInstituteScope = (access) => {
  if (!access?.instituteId) {
    throw AppError.badRequest('An active institute scope is required for assignment operations.', {
      code: 'INSTITUTE_SCOPE_REQUIRED',
    });
  }
  return access.instituteId;
};

const resolveAssignmentActorContext = async (access) => {
  const role = access?.role;
  const instituteId = access?.instituteId;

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
    childIds: new Set(),
    childBranchIds: new Set(),
    childBatchIds: new Set(),
  };

  if (!instituteId || !role) return ctx;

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
          ctx.childIds.add(String(s._id));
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

const validateAssignmentWrite = async ({ access, ctx, payload, existing = null }) => {
  const instituteId = requireInstituteScope(access);

  if (access.role === ROLES.BRANCH_ADMIN && ctx.branchGrants.size === 0) {
    throw AppError.forbidden('You must be assigned to at least one branch to manage assignments.', {
      code: 'BRANCH_ACCESS_REQUIRED',
    });
  }
  if (access.role === ROLES.TUTOR && !ctx.tutor) {
    throw AppError.forbidden('Your tutor profile is inactive or not linked to this institute.');
  }

  const branchId = payload.branchId !== undefined ? payload.branchId : existing?.branchId || null;
  const sessionId = payload.academicSessionId !== undefined ? payload.academicSessionId : existing?.academicSessionId || null;
  const courseId = payload.courseId !== undefined ? payload.courseId : existing?.courseId || null;
  const subjectId = payload.subjectId !== undefined ? payload.subjectId : existing?.subjectId || null;
  const batchIds = payload.batchIds !== undefined ? [...new Set(payload.batchIds.map(String))] : (existing?.batchIds || []).map(String);
  const studentIds = payload.studentIds !== undefined ? [...new Set(payload.studentIds.map(String))] : (existing?.studentIds || []).map(String);
  const referenceFileIds =
    payload.referenceFileIds !== undefined ? [...new Set(payload.referenceFileIds.map(String))] : (existing?.referenceFileIds || []).map(String);
  const referenceMaterialIds =
    payload.referenceMaterialIds !== undefined ? [...new Set(payload.referenceMaterialIds.map(String))] : (existing?.referenceMaterialIds || []).map(String);

  if (batchIds.length === 0 && studentIds.length === 0) {
    throw AppError.badRequest('Assign this assignment to at least one batch or target student.', {
      code: 'INVALID_AUDIENCE',
    });
  }

  if (branchId) {
    const branch = await Branch.findOne({ _id: branchId }).byTenant(instituteId).select('_id status').lean();
    if (!branch) throw AppError.badRequest('Selected branch does not exist in your institute.', { code: 'INVALID_ACADEMIC_REFERENCE' });
    if (branch.status === 'archived') {
      throw AppError.forbidden('Cannot modify assignments for an archived branch.', { code: 'BRANCH_ARCHIVED' });
    }
    if (branch.status === 'suspended' && !access.isInstituteWide) {
      throw AppError.forbidden('This branch is suspended; only institute administrators may modify its assignments.', {
        code: 'BRANCH_SUSPENDED',
      });
    }
    if (access.role === ROLES.BRANCH_ADMIN && !ctx.branchGrants.has(String(branchId))) {
      throw AppError.forbidden('You cannot manage assignments for an unassigned branch.');
    }
    if (access.role === ROLES.TUTOR && !ctx.tutorBranchIds.has(String(branchId))) {
      throw AppError.forbidden('Tutors can only create assignments for assigned branches.');
    }
  }

  if (sessionId) {
    const sess = await AcademicSession.findOne({ _id: sessionId, archivedAt: null }).byTenant(instituteId).select('_id branchId').lean();
    if (!sess) throw AppError.badRequest('Selected academic session was not found.', { code: 'INVALID_ACADEMIC_REFERENCE' });
    if (sess.branchId && branchId && String(sess.branchId) !== String(branchId)) {
      throw AppError.badRequest('Academic session belongs to a different branch.', { code: 'INVALID_ACADEMIC_REFERENCE' });
    }
  }

  if (courseId) {
    const course = await Course.findOne({ _id: courseId, archivedAt: null }).byTenant(instituteId).select('_id').lean();
    if (!course) throw AppError.badRequest('Selected course was not found.', { code: 'INVALID_ACADEMIC_REFERENCE' });
  }

  if (subjectId) {
    const subject = await Subject.findOne({ _id: subjectId, archivedAt: null }).byTenant(instituteId).select('_id').lean();
    if (!subject) throw AppError.badRequest('Selected subject was not found.', { code: 'INVALID_ACADEMIC_REFERENCE' });
  }

  if (courseId && subjectId) {
    const csLink = await CourseSubject.findOne({ courseId, subjectId, status: 'active' }).byTenant(instituteId).select('_id').lean();
    if (!csLink) {
      throw AppError.badRequest('Selected subject is not linked to the chosen course syllabus.', { code: 'INVALID_ACADEMIC_REFERENCE' });
    }
  }

  if (batchIds.length > 0) {
    const batches = await Batch.find({ _id: { $in: batchIds }, archivedAt: null })
      .byTenant(instituteId)
      .select('_id branchId')
      .lean();
    if (batches.length !== batchIds.length) {
      throw AppError.badRequest('One or more target batches were not found or are archived.', { code: 'INVALID_ACADEMIC_REFERENCE' });
    }
    for (const b of batches) {
      if (branchId && String(b.branchId) !== String(branchId)) {
        throw AppError.badRequest('Selected batch does not belong to the chosen branch.', { code: 'INVALID_ACADEMIC_REFERENCE' });
      }
      if (access.role === ROLES.BRANCH_ADMIN && !ctx.branchGrants.has(String(b.branchId))) {
        throw AppError.forbidden('Branch administrators cannot target unassigned branch batches.');
      }
      if (access.role === ROLES.TUTOR && !ctx.assignedBatchIds.has(String(b._id))) {
        throw AppError.forbidden('Tutors can only assign work to batches they are assigned to.');
      }
    }
  }

  if (studentIds.length > 0) {
    const students = await Student.find({ _id: { $in: studentIds }, archivedAt: null })
      .byTenant(instituteId)
      .select('_id branchId')
      .lean();
    if (students.length !== studentIds.length) {
      throw AppError.badRequest('One or more target students were not found.', { code: 'INVALID_ACADEMIC_REFERENCE' });
    }
    for (const st of students) {
      if (access.role === ROLES.BRANCH_ADMIN && !ctx.branchGrants.has(String(st.branchId))) {
        throw AppError.forbidden('Cannot target students outside assigned branches.');
      }
      if (access.role === ROLES.TUTOR) {
        const inAssignedBatch =
          ctx.assignedBatchIds.size > 0 &&
          Boolean(
            await Batch.exists({ _id: { $in: [...ctx.assignedBatchIds] }, 'students.studentId': st._id }).byTenant(instituteId)
          );
        if (!inAssignedBatch) {
          throw AppError.forbidden('Tutors can only target students enrolled in their assigned batches.');
        }
      }
    }
  }

  if (referenceFileIds.length > 0) {
    const files = await File.find({ _id: { $in: referenceFileIds }, status: 'active' }).byTenant(instituteId).select('_id uploadedBy accessLevel category').lean();
    if (files.length !== referenceFileIds.length) {
      throw AppError.badRequest('One or more reference files were not found or are deleted.', { code: 'INVALID_FILE_REFERENCE' });
    }
    for (const f of files) {
      if (access.role === ROLES.TUTOR && String(f.uploadedBy) !== ctx.userIdStr && f.accessLevel === 'private') {
        throw AppError.forbidden('Cannot attach another user’s private file.');
      }
    }
  }

  if (referenceMaterialIds.length > 0) {
    const mats = await StudyMaterial.find({ _id: { $in: referenceMaterialIds }, status: 'published' }).byTenant(instituteId).select('_id').lean();
    if (mats.length !== referenceMaterialIds.length) {
      throw AppError.badRequest('One or more reference study materials were not found or are unpublished.', {
        code: 'INVALID_ACADEMIC_REFERENCE',
      });
    }
  }

  return true;
};

const assertCanMutateAssignment = async ({ access, ctx, assignment, permission }) => {
  if (!roleHasPermission(access?.role, permission)) {
    throw AppError.forbidden('Your role does not have permission to perform this assignment action.');
  }
  if (access.role === ROLES.SUPER_ADMIN) {
    throw AppError.forbidden('Platform administrators cannot modify tenant assignments.');
  }

  if (assignment.branchId) {
    const branch = await Branch.findOne({ _id: assignment.branchId }).byTenant(ctx.instituteId).select('status').lean();
    if (branch?.status === 'archived') {
      throw AppError.forbidden('Cannot modify assignments for an archived branch.', { code: 'BRANCH_ARCHIVED' });
    }
    if (branch?.status === 'suspended' && !access.isInstituteWide) {
      throw AppError.forbidden('Branch is suspended; only institute admins may modify its assignments.', { code: 'BRANCH_SUSPENDED' });
    }
  }

  if (access.role === ROLES.INSTITUTE_ADMIN) return true;

  if (access.role === ROLES.BRANCH_ADMIN) {
    if (ctx.branchGrants.size === 0) throw AppError.forbidden('Branch assignment is required.');
    if (String(assignment.createdBy) === ctx.userIdStr) return true;
    if (assignment.branchId && ctx.branchGrants.has(String(assignment.branchId))) return true;
    if (!assignment.branchId && assignment.batchIds?.length > 0) {
      const hasGranted = await Batch.exists({ _id: { $in: assignment.batchIds }, branchId: { $in: [...ctx.branchGrants] } }).byTenant(ctx.instituteId);
      if (hasGranted) return true;
    }
    throw AppError.forbidden('Branch administrators can only manage assignments in their assigned branches.');
  }

  if (access.role === ROLES.TUTOR) {
    if (!ctx.tutor) throw AppError.forbidden('Tutor profile is inactive or unlinked.');
    const isCreator = String(assignment.createdBy) === ctx.userIdStr;
    const assignedToTargetBatch = (assignment.batchIds || []).some((id) => ctx.assignedBatchIds.has(String(id)));
    if (!isCreator && !assignedToTargetBatch) {
      throw AppError.forbidden('Tutors can only manage or evaluate assignments for their assigned batches.');
    }
    if (isCreator && Array.isArray(assignment.batchIds) && assignment.batchIds.length > 0 && !assignedToTargetBatch) {
      throw AppError.forbidden('You are no longer assigned to the target batches of this assignment.');
    }
    return true;
  }

  throw AppError.forbidden('You do not have permission to manage assignments.');
};

const canActorReadAssignment = ({ access, ctx, assignment }) => {
  if (!roleHasPermission(access?.role, PERMISSIONS.ASSIGNMENT_READ)) return false;
  if (assignment.status === ASSIGNMENT_STATUS.DELETED) return false;

  if (ctx.role === ROLES.INSTITUTE_ADMIN) return true;

  if (ctx.role === ROLES.BRANCH_ADMIN) {
    if (ctx.branchGrants.size === 0) return false;
    if (String(assignment.createdBy) === ctx.userIdStr) return true;
    if (assignment.branchId) return ctx.branchGrants.has(String(assignment.branchId));
    return true;
  }

  if (ctx.role === ROLES.TUTOR) {
    if (String(assignment.createdBy) === ctx.userIdStr) return true;
    if (![ASSIGNMENT_STATUS.PUBLISHED, ASSIGNMENT_STATUS.CLOSED].includes(assignment.status)) return false;
    return (assignment.batchIds || []).some((id) => ctx.assignedBatchIds.has(String(id)));
  }

  if (ctx.role === ROLES.STUDENT) {
    if (!ctx.student) return false;
    if (![ASSIGNMENT_STATUS.PUBLISHED, ASSIGNMENT_STATUS.CLOSED].includes(assignment.status)) return false;
    if (assignment.availableFrom && new Date(assignment.availableFrom).getTime() > Date.now()) return false;
    if (assignment.branchId && String(assignment.branchId) !== String(ctx.student.branchId)) return false;
    const inBatch = (assignment.batchIds || []).some((id) => ctx.enrolledBatchIds.has(String(id)));
    const targetedDirectly = (assignment.studentIds || []).some((id) => String(id) === String(ctx.student._id));
    return inBatch || targetedDirectly;
  }

  if (ctx.role === ROLES.PARENT) {
    if (!ctx.parent || ctx.childIds.size === 0) return false;
    if (![ASSIGNMENT_STATUS.PUBLISHED, ASSIGNMENT_STATUS.CLOSED].includes(assignment.status)) return false;
    if (assignment.availableFrom && new Date(assignment.availableFrom).getTime() > Date.now()) return false;
    const inBatch = (assignment.batchIds || []).some((id) => ctx.childBatchIds.has(String(id)));
    const targetedChild = (assignment.studentIds || []).some((id) => ctx.childIds.has(String(id)));
    return inBatch || targetedChild;
  }

  return false;
};

const buildAssignmentReadScopeFilter = ({ ctx }) => {
  if (ctx.role === ROLES.INSTITUTE_ADMIN) {
    return { status: { $ne: ASSIGNMENT_STATUS.DELETED } };
  }
  if (ctx.role === ROLES.BRANCH_ADMIN) {
    return {
      status: { $ne: ASSIGNMENT_STATUS.DELETED },
      $or: [
        { branchId: null },
        { branchId: { $in: [...ctx.branchGrants] } },
        { createdBy: ctx.userIdStr },
      ],
    };
  }
  if (ctx.role === ROLES.TUTOR) {
    return {
      $or: [
        { createdBy: ctx.userIdStr, status: { $ne: ASSIGNMENT_STATUS.DELETED } },
        {
          status: { $in: [ASSIGNMENT_STATUS.PUBLISHED, ASSIGNMENT_STATUS.CLOSED] },
          batchIds: { $in: [...ctx.assignedBatchIds] },
        },
      ],
    };
  }
  if (ctx.role === ROLES.STUDENT) {
    if (!ctx.student) return { _id: null };
    const now = new Date();
    return {
      status: { $in: [ASSIGNMENT_STATUS.PUBLISHED, ASSIGNMENT_STATUS.CLOSED] },
      $and: [
        { $or: [{ availableFrom: null }, { availableFrom: { $lte: now } }] },
        { $or: [{ branchId: null }, { branchId: ctx.student.branchId }] },
        {
          $or: [
            { batchIds: { $in: [...ctx.enrolledBatchIds] } },
            { studentIds: ctx.student._id },
          ],
        },
      ],
    };
  }
  if (ctx.role === ROLES.PARENT) {
    if (!ctx.parent || ctx.childIds.size === 0) return { _id: null };
    const now = new Date();
    return {
      status: { $in: [ASSIGNMENT_STATUS.PUBLISHED, ASSIGNMENT_STATUS.CLOSED] },
      $and: [
        { $or: [{ availableFrom: null }, { availableFrom: { $lte: now } }] },
        {
          $or: [
            { batchIds: { $in: [...ctx.childBatchIds] } },
            { studentIds: { $in: [...ctx.childIds] } },
          ],
        },
      ],
    };
  }
  return { _id: null };
};

module.exports = {
  requireInstituteScope,
  resolveAssignmentActorContext,
  validateAssignmentWrite,
  assertCanMutateAssignment,
  canActorReadAssignment,
  buildAssignmentReadScopeFilter,
};
