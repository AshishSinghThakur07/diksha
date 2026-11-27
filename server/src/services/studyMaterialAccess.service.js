// server/src/services/studyMaterialAccess.service.js
// Centralized tenant, branch, teacher-assignment, student-audience, parent-guardian, and academic reference guard (Module 22).

const AcademicSession = require('../models/AcademicSession');
const Batch = require('../models/Batch');
const Branch = require('../models/Branch');
const Course = require('../models/Course');
const CourseSubject = require('../models/CourseSubject');
const File = require('../models/File');
const Parent = require('../models/Parent');
const Student = require('../models/Student');
const StudentGuardian = require('../models/StudentGuardian');
const Subject = require('../models/Subject');
const Tutor = require('../models/Tutor');
const TutorBranchAssignment = require('../models/TutorBranchAssignment');
const User = require('../models/User');
const { MATERIAL_STATUS, MATERIAL_TYPES, AUDIENCE_TYPES } = require('../models/StudyMaterial');
const { PERMISSIONS, roleHasPermission } = require('../authorization/permissions');
const { ROLES } = require('../authorization/roles');
const AppError = require('../utils/AppError');

const isStaffAdmin = (role) => role === ROLES.INSTITUTE_ADMIN || role === ROLES.BRANCH_ADMIN;

const requireInstituteScope = (access) => {
  if (!access?.instituteId) {
    throw AppError.badRequest('An active institute scope is required for study material operations.', {
      code: 'INSTITUTE_SCOPE_REQUIRED',
    });
  }
  return access.instituteId;
};

/**
 * Resolve trusted actor identity & academic scope directly from database records.
 */
const resolveMaterialActorContext = async (access) => {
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
    assignedBatches: [],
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
        ctx.assignedBatches.push(b);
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

/**
 * Validate every academic reference, Module 21 file reference, and actor write authorization.
 */
const validateAcademicAndActorWrite = async ({ access, ctx, payload, existing = null }) => {
  const instituteId = requireInstituteScope(access);

  if (access.role === ROLES.BRANCH_ADMIN && ctx.branchGrants.size === 0) {
    throw AppError.forbidden('You must be assigned to at least one branch to manage study materials.', {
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
  const materialType = payload.materialType || existing?.materialType || MATERIAL_TYPES.FILE;
  const fileId = payload.fileId !== undefined ? payload.fileId : existing?.fileId || null;
  const audienceType = payload.audienceType || existing?.audienceType || AUDIENCE_TYPES.INSTITUTE;
  const batchIds = payload.batchIds !== undefined ? [...new Set(payload.batchIds.map(String))] : (existing?.batchIds || []).map(String);
  const studentIds = payload.studentIds !== undefined ? [...new Set(payload.studentIds.map(String))] : (existing?.studentIds || []).map(String);

  // Branch validation + actor branch scope
  if (branchId) {
    const branch = await Branch.findOne({ _id: branchId }).byTenant(instituteId).select('_id status').lean();
    if (!branch) throw AppError.badRequest('Selected branch does not exist in your institute.', { code: 'INVALID_ACADEMIC_REFERENCE' });
    if (branch.status === 'archived') {
      throw AppError.forbidden('Cannot modify study materials for an archived branch.', { code: 'BRANCH_ARCHIVED' });
    }
    if (branch.status === 'suspended' && !access.isInstituteWide) {
      throw AppError.forbidden('This branch is suspended; only institute administrators may modify its materials.', {
        code: 'BRANCH_SUSPENDED',
      });
    }
    if (access.role === ROLES.BRANCH_ADMIN && !ctx.branchGrants.has(String(branchId))) {
      throw AppError.forbidden('You cannot manage study materials for a branch you are not assigned to.');
    }
    if (access.role === ROLES.TUTOR && !ctx.tutorBranchIds.has(String(branchId))) {
      throw AppError.forbidden('Tutors can only create materials for branches they are assigned to.');
    }
  }

  // Academic Session check
  if (sessionId) {
    const sess = await AcademicSession.findOne({ _id: sessionId, archivedAt: null })
      .byTenant(instituteId)
      .select('_id branchId')
      .lean();
    if (!sess) throw AppError.badRequest('Selected academic session was not found in your institute.', { code: 'INVALID_ACADEMIC_REFERENCE' });
    if (sess.branchId && branchId && String(sess.branchId) !== String(branchId)) {
      throw AppError.badRequest('Selected academic session belongs to a different branch.', { code: 'INVALID_ACADEMIC_REFERENCE' });
    }
  }

  // Course check
  if (courseId) {
    const course = await Course.findOne({ _id: courseId, archivedAt: null }).byTenant(instituteId).select('_id').lean();
    if (!course) throw AppError.badRequest('Selected course was not found in your institute.', { code: 'INVALID_ACADEMIC_REFERENCE' });
  }

  // Subject check
  if (subjectId) {
    const subject = await Subject.findOne({ _id: subjectId, archivedAt: null }).byTenant(instituteId).select('_id').lean();
    if (!subject) throw AppError.badRequest('Selected subject was not found in your institute.', { code: 'INVALID_ACADEMIC_REFERENCE' });
  }

  // Course <-> Subject syllabus check when both are explicitly chosen
  if (courseId && subjectId) {
    const csLink = await CourseSubject.findOne({ courseId, subjectId, status: 'active' }).byTenant(instituteId).select('_id').lean();
    if (!csLink) {
      throw AppError.badRequest('Selected subject is not linked to the chosen course syllabus.', {
        code: 'INVALID_ACADEMIC_REFERENCE',
      });
    }
  }

  // Audience checks
  if (audienceType === AUDIENCE_TYPES.INSTITUTE && access.role === ROLES.TUTOR) {
    // Tutors cannot broadcast institute-wide unless assigned; restrict tutor to their batches or require explicit batch/subject targeting
    if (batchIds.length === 0 && !branchId && !subjectId) {
      throw AppError.forbidden('Tutors must scope study materials to assigned branches, subjects, or batches.');
    }
  }

  let validatedBatches = [];
  if (batchIds.length > 0) {
    validatedBatches = await Batch.find({ _id: { $in: batchIds }, archivedAt: null })
      .byTenant(instituteId)
      .select('_id branchId students')
      .lean();
    if (validatedBatches.length !== batchIds.length) {
      throw AppError.badRequest('One or more target batches were not found or are archived in your institute.', {
        code: 'INVALID_ACADEMIC_REFERENCE',
      });
    }
    for (const b of validatedBatches) {
      if (branchId && String(b.branchId) !== String(branchId)) {
        throw AppError.badRequest('Selected batch does not belong to the chosen branch.', { code: 'INVALID_ACADEMIC_REFERENCE' });
      }
      if (access.role === ROLES.BRANCH_ADMIN && !ctx.branchGrants.has(String(b.branchId))) {
        throw AppError.forbidden('Branch administrators cannot target batches outside their assigned branches.');
      }
      if (access.role === ROLES.TUTOR && !ctx.assignedBatchIds.has(String(b._id))) {
        throw AppError.forbidden('Tutors can only associate study materials with batches they are assigned to.');
      }
    }
  }

  if (audienceType === AUDIENCE_TYPES.BATCHES && validatedBatches.length === 0) {
    throw AppError.badRequest('At least one active batch must be selected when audienceType is batches.', {
      code: 'INVALID_AUDIENCE',
    });
  }

  if (studentIds.length > 0) {
    const students = await Student.find({ _id: { $in: studentIds }, archivedAt: null })
      .byTenant(instituteId)
      .select('_id branchId')
      .lean();
    if (students.length !== studentIds.length) {
      throw AppError.badRequest('One or more target students were not found in your institute.', {
        code: 'INVALID_ACADEMIC_REFERENCE',
      });
    }
    for (const st of students) {
      if (access.role === ROLES.BRANCH_ADMIN && !ctx.branchGrants.has(String(st.branchId))) {
        throw AppError.forbidden('Branch administrators cannot target students outside their assigned branches.');
      }
      if (access.role === ROLES.TUTOR) {
        const inAssignedBatch =
          ctx.assignedBatchIds.size > 0 &&
          Boolean(
            await Batch.exists({
              _id: { $in: [...ctx.assignedBatchIds] },
              'students.studentId': st._id,
            }).byTenant(instituteId)
          );
        if (!inAssignedBatch && !ctx.tutorBranchIds.has(String(st.branchId))) {
          throw AppError.forbidden('Tutors can only target students within their assigned branch/batch scope.');
        }
      }
    }
  }

  // Validate Module 21 File reference when file-backed
  let fileDoc = null;
  if (materialType === MATERIAL_TYPES.FILE) {
    if (!fileId) {
      throw AppError.badRequest('A Module 21 file (fileId) is required for file-backed study materials.', {
        code: 'FILE_REQUIRED',
      });
    }
    fileDoc = await File.findOne({ _id: fileId, status: 'active' }).byTenant(instituteId);
    if (!fileDoc) {
      throw AppError.badRequest('Referenced file was not found or is not active in your institute.', {
        code: 'INVALID_FILE_REFERENCE',
      });
    }
    if (fileDoc.category !== 'study_material') {
      throw AppError.badRequest('Attached file must belong to the "study_material" category.', {
        code: 'INVALID_FILE_CATEGORY',
      });
    }
    if (
      access.role === ROLES.TUTOR &&
      String(fileDoc.uploadedBy) !== ctx.userIdStr &&
      fileDoc.accessLevel === 'private'
    ) {
      throw AppError.forbidden('You cannot attach another teacher’s private file.');
    }
  }

  return { fileDoc, validatedBatches };
};

/**
 * Evaluate whether caller can modify/manage/delete an existing StudyMaterial document.
 */
const assertCanMutateMaterial = async ({ access, ctx, material, permission }) => {
  if (!roleHasPermission(access?.role, permission)) {
    throw AppError.forbidden('Your role does not have permission to perform this study material action.');
  }
  if (access.role === ROLES.SUPER_ADMIN) {
    throw AppError.forbidden('Platform administrators cannot modify tenant study materials.');
  }

  if (material.branchId) {
    const branch = await Branch.findOne({ _id: material.branchId }).byTenant(ctx.instituteId).select('status').lean();
    if (branch?.status === 'archived') {
      throw AppError.forbidden('Cannot modify study materials belonging to an archived branch.', {
        code: 'BRANCH_ARCHIVED',
      });
    }
    if (branch?.status === 'suspended' && !access.isInstituteWide) {
      throw AppError.forbidden('This branch is suspended; only institute administrators may modify its materials.', {
        code: 'BRANCH_SUSPENDED',
      });
    }
  }

  if (access.role === ROLES.INSTITUTE_ADMIN) return true;

  if (access.role === ROLES.BRANCH_ADMIN) {
    if (ctx.branchGrants.size === 0) {
      throw AppError.forbidden('Branch assignment is required.', { code: 'BRANCH_ACCESS_REQUIRED' });
    }
    const isCreator = String(material.createdBy) === ctx.userIdStr;
    if (isCreator) return true;
    if (material.branchId && ctx.branchGrants.has(String(material.branchId))) return true;
    if (!material.branchId && material.batchIds?.length > 0) {
      const hasGrantedBatch = await Batch.exists({
        _id: { $in: material.batchIds },
        branchId: { $in: [...ctx.branchGrants] },
      }).byTenant(ctx.instituteId);
      if (hasGrantedBatch) return true;
    }
    throw AppError.forbidden('Branch administrators can only manage materials within their granted branches.');
  }

  if (access.role === ROLES.TUTOR) {
    if (!ctx.tutor) throw AppError.forbidden('Your tutor profile is inactive or unlinked.');
    const isCreator = String(material.createdBy) === ctx.userIdStr;
    if (!isCreator) {
      throw AppError.forbidden('Tutors can only modify, publish, archive, or delete study materials they created.');
    }
    if (material.branchId && !ctx.tutorBranchIds.has(String(material.branchId))) {
      throw AppError.forbidden('This material belongs to a branch you are no longer assigned to.');
    }
    if (Array.isArray(material.batchIds) && material.batchIds.length > 0) {
      const allAssigned = material.batchIds.every((id) => ctx.assignedBatchIds.has(String(id)));
      if (!allAssigned) {
        throw AppError.forbidden('You can no longer manage a material assigned to a batch you were removed from.');
      }
    }
    return true;
  }

  throw AppError.forbidden('You do not have permission to manage study materials.');
};

/**
 * Evaluate read visibility of a single StudyMaterial for any authenticated role.
 */
const canActorReadMaterial = ({ access, ctx, material }) => {
  if (!roleHasPermission(access?.role, PERMISSIONS.STUDY_MATERIAL_READ)) return false;
  if (material.status === MATERIAL_STATUS.DELETED) return false;

  if (ctx.role === ROLES.INSTITUTE_ADMIN) return true;

  if (ctx.role === ROLES.BRANCH_ADMIN) {
    if (ctx.branchGrants.size === 0) return false;
    if (String(material.createdBy) === ctx.userIdStr) return true;
    if (material.branchId) return ctx.branchGrants.has(String(material.branchId));
    return true;
  }

  if (ctx.role === ROLES.TUTOR) {
    if (String(material.createdBy) === ctx.userIdStr) return true;
    if (material.status !== MATERIAL_STATUS.PUBLISHED) return false;
    if (material.branchId && !ctx.tutorBranchIds.has(String(material.branchId))) return false;
    if (material.audienceType === AUDIENCE_TYPES.BATCHES) {
      return (material.batchIds || []).some((id) => ctx.assignedBatchIds.has(String(id)));
    }
    return true;
  }

  if (ctx.role === ROLES.STUDENT) {
    if (!ctx.student || material.status !== MATERIAL_STATUS.PUBLISHED) return false;
    if (material.branchId && String(material.branchId) !== String(ctx.student.branchId)) return false;

    if (material.audienceType === AUDIENCE_TYPES.BATCHES) {
      return (material.batchIds || []).some((id) => ctx.enrolledBatchIds.has(String(id)));
    }
    if (material.audienceType === AUDIENCE_TYPES.STUDENTS) {
      return (material.studentIds || []).some((id) => String(id) === String(ctx.student._id));
    }
    // institute / academic_session / course / subject: visible to active student (subject/course branch filter already checked)
    return true;
  }

  if (ctx.role === ROLES.PARENT) {
    if (!ctx.parent || ctx.childIds.size === 0) return false;
    if (material.status !== MATERIAL_STATUS.PUBLISHED || !material.parentVisible) return false;
    if (material.branchId && !ctx.childBranchIds.has(String(material.branchId))) return false;

    if (material.audienceType === AUDIENCE_TYPES.BATCHES) {
      return (material.batchIds || []).some((id) => ctx.childBatchIds.has(String(id)));
    }
    if (material.audienceType === AUDIENCE_TYPES.STUDENTS) {
      return (material.studentIds || []).some((id) => ctx.childIds.has(String(id)));
    }
    return true;
  }

  return false;
};

/**
 * Mongo filter fragment restricting candidate StudyMaterial documents by actor scope before final evaluation.
 */
const buildMaterialReadScopeFilter = ({ ctx }) => {
  if (ctx.role === ROLES.INSTITUTE_ADMIN) {
    return { status: { $ne: MATERIAL_STATUS.DELETED } };
  }

  if (ctx.role === ROLES.BRANCH_ADMIN) {
    return {
      status: { $ne: MATERIAL_STATUS.DELETED },
      $or: [
        { branchId: null },
        { branchId: { $in: [...ctx.branchGrants] } },
        { createdBy: ctx.userIdStr },
      ],
    };
  }

  if (ctx.role === ROLES.TUTOR) {
    const branchIds = [...ctx.tutorBranchIds];
    const batchIds = [...ctx.assignedBatchIds];
    return {
      $or: [
        { createdBy: ctx.userIdStr, status: { $ne: MATERIAL_STATUS.DELETED } },
        {
          status: MATERIAL_STATUS.PUBLISHED,
          ...(branchIds.length ? { $or: [{ branchId: null }, { branchId: { $in: branchIds } }] } : { branchId: null }),
          ...(batchIds.length
            ? { $or: [{ audienceType: { $ne: AUDIENCE_TYPES.BATCHES } }, { batchIds: { $in: batchIds } }] }
            : { audienceType: { $ne: AUDIENCE_TYPES.BATCHES } }),
        },
      ],
    };
  }

  if (ctx.role === ROLES.STUDENT) {
    if (!ctx.student) return { _id: null };
    return {
      status: MATERIAL_STATUS.PUBLISHED,
      $and: [
        { $or: [{ branchId: null }, { branchId: ctx.student.branchId }] },
        {
          $or: [
            { audienceType: { $in: [AUDIENCE_TYPES.INSTITUTE, AUDIENCE_TYPES.ACADEMIC_SESSION, AUDIENCE_TYPES.COURSE, AUDIENCE_TYPES.SUBJECT] } },
            { audienceType: AUDIENCE_TYPES.BATCHES, batchIds: { $in: [...ctx.enrolledBatchIds] } },
            { audienceType: AUDIENCE_TYPES.STUDENTS, studentIds: ctx.student._id },
          ],
        },
      ],
    };
  }

  if (ctx.role === ROLES.PARENT) {
    if (!ctx.parent || ctx.childIds.size === 0) return { _id: null };
    return {
      status: MATERIAL_STATUS.PUBLISHED,
      parentVisible: true,
      $and: [
        { $or: [{ branchId: null }, { branchId: { $in: [...ctx.childBranchIds] } }] },
        {
          $or: [
            { audienceType: { $in: [AUDIENCE_TYPES.INSTITUTE, AUDIENCE_TYPES.ACADEMIC_SESSION, AUDIENCE_TYPES.COURSE, AUDIENCE_TYPES.SUBJECT] } },
            { audienceType: AUDIENCE_TYPES.BATCHES, batchIds: { $in: [...ctx.childBatchIds] } },
            { audienceType: AUDIENCE_TYPES.STUDENTS, studentIds: { $in: [...ctx.childIds] } },
          ],
        },
      ],
    };
  }

  return { _id: null };
};

const assertCanBrowseSubject = async ({ instituteId, subjectId }) => {
  const exists = await Subject.exists({ _id: subjectId, archivedAt: null }).byTenant(instituteId);
  if (!exists) {
    throw AppError.notFound('Subject not found in your institute.');
  }
};

const assertCanBrowseBatch = async ({ access, ctx, batchId }) => {
  const batch = await Batch.findOne({ _id: batchId, archivedAt: null })
    .byTenant(ctx.instituteId)
    .select('_id branchId')
    .lean();
  if (!batch) {
    throw AppError.notFound('Batch not found in your institute.');
  }
  if (ctx.role === ROLES.BRANCH_ADMIN) {
    if (!ctx.branchGrants.has(String(batch.branchId))) {
      throw AppError.forbidden('Requested batch is outside your assigned branches.');
    }
  } else if (ctx.role === ROLES.TUTOR) {
    if (!ctx.assignedBatchIds.has(String(batch._id))) {
      throw AppError.forbidden('Tutors can only browse materials for batches they are assigned to.');
    }
  } else if (ctx.role === ROLES.STUDENT) {
    if (!ctx.enrolledBatchIds.has(String(batch._id))) {
      throw AppError.forbidden('You can only browse materials for batches you are enrolled in.');
    }
  } else if (ctx.role === ROLES.PARENT) {
    if (!ctx.childBatchIds.has(String(batch._id))) {
      throw AppError.forbidden('You can only browse materials for batches your linked child is enrolled in.');
    }
  } else if (access.role === ROLES.SUPER_ADMIN) {
    throw AppError.forbidden('Platform administrators cannot browse institute batch materials.');
  }
  return batch;
};

module.exports = {
  isStaffAdmin,
  requireInstituteScope,
  resolveMaterialActorContext,
  validateAcademicAndActorWrite,
  assertCanMutateMaterial,
  canActorReadMaterial,
  buildMaterialReadScopeFilter,
  assertCanBrowseSubject,
  assertCanBrowseBatch,
};
