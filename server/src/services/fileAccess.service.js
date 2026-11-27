// server/src/services/fileAccess.service.js
// Centralized tenant, branch, role, resource-relationship, and ownership security guard for Module 21 Files.

const Announcement = require('../models/Announcement');
const Assignment = require('../models/Assignment');
const AssignmentSubmission = require('../models/AssignmentSubmission');
const Batch = require('../models/Batch');
const CommunityPost = require('../models/CommunityPost');
const Institute = require('../models/Institute');
const Parent = require('../models/Parent');
const Student = require('../models/Student');
const StudentGuardian = require('../models/StudentGuardian');
const StudyMaterial = require('../models/StudyMaterial');
const Question = require('../models/Question');
const Tutor = require('../models/Tutor');
const TutorBranchAssignment = require('../models/TutorBranchAssignment');
const User = require('../models/User');
const { PERMISSIONS, roleHasPermission } = require('../authorization/permissions');
const { ROLES } = require('../authorization/roles');
const AppError = require('../utils/AppError');

const TUTOR_UPLOAD_CATEGORIES = new Set([
  'study_material',
  'assignment',
  'question_bank',
  'announcement',
  'community',
  'profile_avatar',
]);

const STUDENT_UPLOAD_CATEGORIES = new Set(['assignment', 'community', 'profile_avatar']);

const STAFF_BRANCH_OR_INST_ROLES = new Set([ROLES.INSTITUTE_ADMIN, ROLES.BRANCH_ADMIN]);

const assertBranchAdminGranted = (access) => {
  if (access.role === ROLES.BRANCH_ADMIN && (!access.branchGrants || access.branchGrants.size === 0)) {
    throw AppError.forbidden('You must be assigned to at least one branch to access institute files.', {
      code: 'BRANCH_ACCESS_REQUIRED',
    });
  }
};

const resolveFileActorContext = async (access, institute = null) => {
  const role = access?.role;
  const userIdStr = String(access?.userId || '');
  const instituteId = access?.instituteId;

  const ctx = {
    role,
    userIdStr,
    instituteId,
    branchGrants: new Set(
      access?.branchGrants instanceof Map
        ? [...access.branchGrants.keys()].map(String)
        : [...(access?.branchGrants || [])].map(String)
    ),
    tutor: null,
    tutorBranchIds: new Set(),
    assignedBatchIds: new Set(),
    studentId: null,
    studentBranchId: null,
    enrolledBatchIds: new Set(),
    parent: null,
    childBatchIds: new Set(),
    allowParentCommunity: false,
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
        ctx.studentId = String(stu._id);
        ctx.studentBranchId = stu.branchId ? String(stu.branchId) : null;
        const batches = await Batch.find({ 'students.studentId': stu._id, archivedAt: null })
          .byTenant(instituteId)
          .select('_id branchId')
          .lean();
        for (const b of batches) {
          ctx.enrolledBatchIds.add(String(b._id));
        }
      }
    }
    return ctx;
  }

  if (role === ROLES.PARENT) {
    const [instDoc, parentDoc] = await Promise.all([
      institute?.settings
        ? Promise.resolve(institute)
        : Institute.findById(instituteId).select('settings.communityAllowParentReadOnly').lean(),
      Parent.findOne({ linkedUserId: access.userId, archivedAt: null }).byTenant(instituteId).select('_id status').lean(),
    ]);
    ctx.allowParentCommunity = Boolean(instDoc?.settings?.communityAllowParentReadOnly);
    ctx.childIds = new Set();
    ctx.childBranchIds = new Set();
    if (parentDoc) {
      ctx.parent = parentDoc;
      const links = await StudentGuardian.find({ parentId: parentDoc._id, status: 'active' })
        .byTenant(instituteId)
        .select('studentId')
        .lean();
      const childIds = links.map((l) => l.studentId);
      if (childIds.length > 0) {
        const activeStudents = await Student.find({ _id: { $in: childIds }, archivedAt: null })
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
            .select('_id')
            .lean();
          for (const b of batches) ctx.childBatchIds.add(String(b._id));
        }
      }
    }
  }

  return ctx;
};

const resolveLinkedBatchId = async (instituteId, file) => {
  if (!file?.resourceId) return null;
  if (file.resourceTypeRef === 'Batch') return String(file.resourceId);
  if (file.resourceTypeRef === 'CommunityPost') {
    const post = await CommunityPost.findOne({ _id: file.resourceId }).byTenant(instituteId).select('batchId').lean();
    return post?.batchId ? String(post.batchId) : null;
  }
  return null;
};

const isAnnouncementVisibleToActor = async (instituteId, file, ctx) => {
  if (file.resourceTypeRef !== 'Announcement' || !file.resourceId) {
    return file.accessLevel !== 'private';
  }
  const ann = await Announcement.findOne({ _id: file.resourceId })
    .byTenant(instituteId)
    .select('status audienceType targetRoles targetBatchIds targetUserIds branchId')
    .lean();
  if (!ann) return false;
  if (STAFF_BRANCH_OR_INST_ROLES.has(ctx.role)) return true;
  if (ann.status !== 'published') return false;

  if (ann.audienceType === 'institute') return true;
  if (ann.audienceType === 'roles') {
    return Array.isArray(ann.targetRoles) && ann.targetRoles.includes(ctx.role);
  }
  if (ann.audienceType === 'individual') {
    return Array.isArray(ann.targetUserIds) && ann.targetUserIds.some((id) => String(id) === ctx.userIdStr);
  }
  if (ann.audienceType === 'batches') {
    const targetIds = new Set((ann.targetBatchIds || []).map(String));
    const userBatches =
      ctx.role === ROLES.STUDENT
        ? ctx.enrolledBatchIds
        : ctx.role === ROLES.PARENT
          ? ctx.childBatchIds
          : ctx.assignedBatchIds;
    for (const bid of targetIds) {
      if (userBatches.has(bid)) return true;
    }
    return false;
  }
  return true;
};

const assertCanUploadFile = async ({ access, institute, metadata }) => {
  if (!roleHasPermission(access?.role, PERMISSIONS.FILE_UPLOAD)) {
    throw AppError.forbidden('Your role does not have permission to upload files.');
  }

  const ctx = await resolveFileActorContext(access, institute);
  const category = metadata?.category;
  const branchIdStr = metadata?.branchId ? String(metadata.branchId) : null;

  if (ctx.role === ROLES.INSTITUTE_ADMIN) {
    return ctx;
  }

  if (ctx.role === ROLES.BRANCH_ADMIN) {
    assertBranchAdminGranted(access);
    if (category === 'institute_branding' && metadata?.accessLevel === 'public_branding') {
      throw AppError.forbidden('Only institute administrators may publish public institute branding files.');
    }
    if (branchIdStr && !ctx.branchGrants.has(branchIdStr)) {
      throw AppError.forbidden('You cannot upload files into a branch you are not assigned to.', {
        code: 'BRANCH_OUT_OF_SCOPE',
      });
    }
    return ctx;
  }

  if (ctx.role === ROLES.TUTOR) {
    if (!TUTOR_UPLOAD_CATEGORIES.has(category)) {
      throw AppError.forbidden(`Tutors cannot upload files in category "${category}".`);
    }
    if (category === 'profile_avatar' && metadata?.ownerId && String(metadata.ownerId) !== ctx.userIdStr) {
      if (!ctx.tutor || String(metadata.ownerId) !== String(ctx.tutor._id)) {
        throw AppError.forbidden('Tutors can only upload avatars for their own profile.');
      }
    }
    if (branchIdStr && !ctx.tutorBranchIds.has(branchIdStr)) {
      throw AppError.forbidden('You cannot upload files to a branch you are not assigned to.');
    }
    if (metadata?.resourceTypeRef === 'Batch' && metadata?.resourceId) {
      if (!ctx.assignedBatchIds.has(String(metadata.resourceId))) {
        throw AppError.forbidden('Tutors can only upload resources for batches they are assigned to.');
      }
    }
    return ctx;
  }

  if (ctx.role === ROLES.STUDENT) {
    if (!STUDENT_UPLOAD_CATEGORIES.has(category)) {
      throw AppError.forbidden(`Students cannot upload files in category "${category}".`);
    }
    if (metadata?.ownerId && String(metadata.ownerId) !== ctx.userIdStr) {
      throw AppError.forbidden('Students can only upload files belonging to their own account.');
    }
    if (metadata?.accessLevel && ['institute', 'public_branding'].includes(metadata.accessLevel)) {
      throw AppError.forbidden('Students cannot publish institute-wide or public branding files.');
    }
    if (metadata?.resourceId && metadata?.resourceTypeRef === 'Batch') {
      if (!ctx.enrolledBatchIds.has(String(metadata.resourceId))) {
        throw AppError.forbidden('You can only upload files for batches you are enrolled in.');
      }
    }
    return ctx;
  }

  throw AppError.forbidden('File uploads are not allowed for your role.');
};

const isStudyMaterialFileVisibleToActor = async (instituteId, file, ctx) => {
  const mat = await StudyMaterial.findOne({ _id: file.resourceId, status: { $ne: 'deleted' } })
    .byTenant(instituteId)
    .select('status branchId audienceType batchIds studentIds parentVisible createdBy')
    .lean();
  if (!mat) return false;
  if (ctx.role === ROLES.INSTITUTE_ADMIN) return true;
  if (ctx.role === ROLES.BRANCH_ADMIN) {
    if (String(mat.createdBy) === ctx.userIdStr) return true;
    return !mat.branchId || ctx.branchGrants.has(String(mat.branchId));
  }
  if (ctx.role === ROLES.TUTOR) {
    if (String(mat.createdBy) === ctx.userIdStr) return true;
    if (mat.status !== 'published') return false;
    if (mat.branchId && !ctx.tutorBranchIds.has(String(mat.branchId))) return false;
    if (mat.audienceType === 'batches') {
      return (mat.batchIds || []).some((id) => ctx.assignedBatchIds.has(String(id)));
    }
    return true;
  }
  if (ctx.role === ROLES.STUDENT) {
    if (!ctx.studentId || mat.status !== 'published') return false;
    if (mat.branchId && ctx.studentBranchId && String(mat.branchId) !== ctx.studentBranchId) return false;
    if (mat.audienceType === 'batches') {
      return (mat.batchIds || []).some((id) => ctx.enrolledBatchIds.has(String(id)));
    }
    if (mat.audienceType === 'students') {
      return (mat.studentIds || []).some((id) => String(id) === ctx.studentId);
    }
    return true;
  }
  if (ctx.role === ROLES.PARENT) {
    if (!ctx.parent || !ctx.childIds?.size) return false;
    if (mat.status !== 'published' || !mat.parentVisible) return false;
    if (mat.branchId && !ctx.childBranchIds?.has(String(mat.branchId))) return false;
    if (mat.audienceType === 'batches') {
      return (mat.batchIds || []).some((id) => ctx.childBatchIds.has(String(id)));
    }
    if (mat.audienceType === 'students') {
      return (mat.studentIds || []).some((id) => ctx.childIds.has(String(id)));
    }
    return true;
  }
  return false;
};

const isAssignmentFileVisibleToActor = async (instituteId, file, ctx) => {
  const asg = await Assignment.findOne({ _id: file.resourceId, status: { $ne: 'deleted' } })
    .byTenant(instituteId)
    .select('status branchId batchIds studentIds availableFrom createdBy')
    .lean();
  if (!asg) return false;
  if (ctx.role === ROLES.INSTITUTE_ADMIN) return true;
  if (ctx.role === ROLES.BRANCH_ADMIN) {
    if (String(asg.createdBy) === ctx.userIdStr) return true;
    return !asg.branchId || ctx.branchGrants.has(String(asg.branchId));
  }
  if (ctx.role === ROLES.TUTOR) {
    if (String(asg.createdBy) === ctx.userIdStr) return true;
    if (!['published', 'closed'].includes(asg.status)) return false;
    return (asg.batchIds || []).some((id) => ctx.assignedBatchIds.has(String(id)));
  }
  if (ctx.role === ROLES.STUDENT) {
    if (!ctx.studentId || !['published', 'closed'].includes(asg.status)) return false;
    if (asg.availableFrom && new Date(asg.availableFrom).getTime() > Date.now()) return false;
    if (asg.branchId && ctx.studentBranchId && String(asg.branchId) !== ctx.studentBranchId) return false;
    const inBatch = (asg.batchIds || []).some((id) => ctx.enrolledBatchIds.has(String(id)));
    const direct = (asg.studentIds || []).some((id) => String(id) === ctx.studentId);
    return inBatch || direct;
  }
  if (ctx.role === ROLES.PARENT) {
    if (!ctx.parent || !ctx.childIds?.size) return false;
    if (!['published', 'closed'].includes(asg.status)) return false;
    if (asg.availableFrom && new Date(asg.availableFrom).getTime() > Date.now()) return false;
    if (asg.branchId && !ctx.childBranchIds?.has(String(asg.branchId))) return false;
    const inBatch = (asg.batchIds || []).some((id) => ctx.childBatchIds.has(String(id)));
    const direct = (asg.studentIds || []).some((id) => ctx.childIds.has(String(id)));
    return inBatch || direct;
  }
  return false;
};

const isAssignmentSubmissionFileVisibleToActor = async (instituteId, file, ctx) => {
  const sub = await AssignmentSubmission.findOne({ _id: file.resourceId })
    .byTenant(instituteId)
    .select('assignmentId studentId batchId submittedByUserId')
    .lean();
  if (!sub) return false;

  const asg = await Assignment.findOne({ _id: sub.assignmentId, status: { $ne: 'deleted' } })
    .byTenant(instituteId)
    .select('branchId batchIds createdBy')
    .lean();
  if (!asg) return false;

  if (ctx.role === ROLES.INSTITUTE_ADMIN) return true;
  if (ctx.role === ROLES.BRANCH_ADMIN) {
    if (String(asg.createdBy) === ctx.userIdStr) return true;
    if (asg.branchId && ctx.branchGrants.has(String(asg.branchId))) return true;
    if (sub.batchId) {
      const b = await Batch.findOne({ _id: sub.batchId }).byTenant(instituteId).select('branchId').lean();
      if (b && ctx.branchGrants.has(String(b.branchId))) return true;
    }
    return false;
  }
  if (ctx.role === ROLES.TUTOR) {
    if (String(asg.createdBy) === ctx.userIdStr) return true;
    return (asg.batchIds || []).some((id) => ctx.assignedBatchIds.has(String(id)));
  }
  if (ctx.role === ROLES.STUDENT) {
    return Boolean(ctx.studentId && String(sub.studentId) === ctx.studentId);
  }
  if (ctx.role === ROLES.PARENT) {
    return Boolean(ctx.parent && ctx.childIds?.has(String(sub.studentId)));
  }
  return false;
};

const isQuestionFileVisibleToActor = async (instituteId, file, ctx) => {
  if (![ROLES.INSTITUTE_ADMIN, ROLES.BRANCH_ADMIN, ROLES.TUTOR].includes(ctx.role)) {
    return false;
  }
  if (!file.resourceId || file.resourceTypeRef !== 'Question') {
    return file.accessLevel !== 'private';
  }
  const q = await Question.findOne({ _id: file.resourceId, status: { $ne: 'archived' } })
    .byTenant(instituteId)
    .select('status branchId createdBy')
    .lean();
  if (!q) return false;
  if (ctx.role === ROLES.INSTITUTE_ADMIN) return true;
  if (ctx.role === ROLES.BRANCH_ADMIN) {
    if (String(q.createdBy) === ctx.userIdStr) return true;
    return !q.branchId || ctx.branchGrants.has(String(q.branchId));
  }
  if (ctx.role === ROLES.TUTOR) {
    if (String(q.createdBy) === ctx.userIdStr) return true;
    if (q.status !== 'published') return false;
    return !q.branchId || ctx.tutorBranchIds.has(String(q.branchId));
  }
  return false;
};

const evaluateFileRead = async ({ access, file, ctx }) => {
  const isUploader = String(file.uploadedBy) === ctx.userIdStr;

  if (ctx.role === ROLES.SUPER_ADMIN) {
    return false;
  }
  if (ctx.role === ROLES.INSTITUTE_ADMIN) {
    return true;
  }
  if (ctx.role === ROLES.BRANCH_ADMIN) {
    assertBranchAdminGranted(access);
    if (isUploader) return true;
    if (file.category === 'assignment' && file.resourceTypeRef === 'Assignment' && file.resourceId) {
      return isAssignmentFileVisibleToActor(ctx.instituteId, file, ctx);
    }
    if (file.category === 'assignment' && file.resourceTypeRef === 'AssignmentSubmission' && file.resourceId) {
      return isAssignmentSubmissionFileVisibleToActor(ctx.instituteId, file, ctx);
    }
    if (file.category === 'question_bank') {
      return isQuestionFileVisibleToActor(ctx.instituteId, file, ctx);
    }
    if (file.branchId) return ctx.branchGrants.has(String(file.branchId));
    return ['institute', 'public_branding'].includes(file.accessLevel) || file.category === 'announcement';
  }
  if (file.accessLevel === 'public_branding' && file.category === 'institute_branding') {
    return true;
  }
  if (isUploader) {
    return true;
  }

  if (ctx.role === ROLES.TUTOR) {
    if (file.category === 'general_document' || (file.accessLevel === 'private' && !isUploader)) {
      return false;
    }
    if (file.category === 'profile_avatar') {
      return file.accessLevel === 'institute';
    }
    if (file.category === 'announcement') {
      return isAnnouncementVisibleToActor(ctx.instituteId, file, ctx);
    }
    if (file.category === 'study_material' && file.resourceTypeRef === 'StudyMaterial' && file.resourceId) {
      return isStudyMaterialFileVisibleToActor(ctx.instituteId, file, ctx);
    }
    if (file.category === 'assignment') {
      if (file.resourceTypeRef === 'Assignment' && file.resourceId) {
        return isAssignmentFileVisibleToActor(ctx.instituteId, file, ctx);
      }
      if (file.resourceTypeRef === 'AssignmentSubmission' && file.resourceId) {
        return isAssignmentSubmissionFileVisibleToActor(ctx.instituteId, file, ctx);
      }
      return false;
    }
    if (file.category === 'question_bank') {
      return isQuestionFileVisibleToActor(ctx.instituteId, file, ctx);
    }
    const linkedBatchId = await resolveLinkedBatchId(ctx.instituteId, file);
    if (linkedBatchId) return ctx.assignedBatchIds.has(linkedBatchId);
    if (file.branchId) return ctx.tutorBranchIds.has(String(file.branchId));
    return file.accessLevel === 'institute';
  }

  if (ctx.role === ROLES.STUDENT) {
    if (file.accessLevel === 'private' || file.category === 'general_document' || file.category === 'question_bank') {
      return false;
    }
    if (file.category === 'profile_avatar') {
      return file.accessLevel === 'institute';
    }
    if (file.category === 'announcement') {
      return isAnnouncementVisibleToActor(ctx.instituteId, file, ctx);
    }
    if (file.category === 'community') {
      const batchId = await resolveLinkedBatchId(ctx.instituteId, file);
      return Boolean(batchId && ctx.enrolledBatchIds.has(batchId));
    }
    if (file.category === 'assignment') {
      if (file.resourceTypeRef === 'Assignment' && file.resourceId) {
        return isAssignmentFileVisibleToActor(ctx.instituteId, file, ctx);
      }
      if (file.resourceTypeRef === 'AssignmentSubmission' && file.resourceId) {
        return isAssignmentSubmissionFileVisibleToActor(ctx.instituteId, file, ctx);
      }
      if (file.ownerType === 'student' && String(file.ownerId) !== ctx.userIdStr) {
        return false;
      }
      if (file.accessLevel === 'institute') return true;
      const batchId = await resolveLinkedBatchId(ctx.instituteId, file);
      return Boolean(batchId && ctx.enrolledBatchIds.has(batchId));
    }
    if (file.category === 'study_material') {
      if (file.resourceTypeRef === 'StudyMaterial' && file.resourceId) {
        return isStudyMaterialFileVisibleToActor(ctx.instituteId, file, ctx);
      }
      if (file.accessLevel === 'institute') return true;
      const batchId = await resolveLinkedBatchId(ctx.instituteId, file);
      if (batchId) return ctx.enrolledBatchIds.has(batchId);
      return Boolean(file.branchId && ctx.studentBranchId && String(file.branchId) === ctx.studentBranchId);
    }
    return false;
  }

  if (ctx.role === ROLES.PARENT) {
    if (file.accessLevel === 'private' || file.category === 'question_bank') return false;
    if (file.category === 'announcement') {
      return isAnnouncementVisibleToActor(ctx.instituteId, file, ctx);
    }
    if (file.category === 'study_material' && file.resourceTypeRef === 'StudyMaterial' && file.resourceId) {
      return isStudyMaterialFileVisibleToActor(ctx.instituteId, file, ctx);
    }
    if (file.category === 'assignment') {
      if (file.resourceTypeRef === 'Assignment' && file.resourceId) {
        return isAssignmentFileVisibleToActor(ctx.instituteId, file, ctx);
      }
      if (file.resourceTypeRef === 'AssignmentSubmission' && file.resourceId) {
        return isAssignmentSubmissionFileVisibleToActor(ctx.instituteId, file, ctx);
      }
      return false;
    }
    if (file.category === 'community') {
      if (!ctx.allowParentCommunity) return false;
      const batchId = await resolveLinkedBatchId(ctx.instituteId, file);
      return Boolean(batchId && ctx.childBatchIds.has(batchId));
    }
    if (file.category === 'profile_avatar' && file.ownerType === 'parent' && String(file.ownerId) === ctx.userIdStr) {
      return true;
    }
    return false;
  }

  return false;
};

const assertCanAccessFile = async ({ access, institute, file }) => {
  if (!roleHasPermission(access?.role, PERMISSIONS.FILE_READ)) {
    throw AppError.forbidden('Your role does not have permission to read files.');
  }
  const ctx = await resolveFileActorContext(access, institute);
  const allowed = await evaluateFileRead({ access, institute, file, ctx });
  if (!allowed) {
    throw AppError.forbidden('You do not have permission to access this file.');
  }
  return ctx;
};

const assertCanModifyFile = async ({ access, institute, file, action = 'modify' }) => {
  const requiredPerm = action === 'manage' ? PERMISSIONS.FILE_MANAGE : PERMISSIONS.FILE_DELETE;
  if (!roleHasPermission(access?.role, requiredPerm)) {
    throw AppError.forbidden('You do not have permission to modify or delete this file.');
  }
  if (access.role === ROLES.SUPER_ADMIN) {
    throw AppError.forbidden('Platform administrators cannot modify tenant files.');
  }

  const ctx = await resolveFileActorContext(access, institute);
  const isUploader = String(file.uploadedBy) === ctx.userIdStr;

  if (ctx.role === ROLES.INSTITUTE_ADMIN) {
    return ctx;
  }
  if (ctx.role === ROLES.BRANCH_ADMIN) {
    assertBranchAdminGranted(access);
    if (isUploader) return ctx;
    if (file.branchId && ctx.branchGrants.has(String(file.branchId))) {
      return ctx;
    }
    throw AppError.forbidden('Branch administrators can only modify files belonging to their assigned branches.');
  }
  if (ctx.role === ROLES.TUTOR) {
    if (isUploader && TUTOR_UPLOAD_CATEGORIES.has(file.category)) {
      return ctx;
    }
    throw AppError.forbidden('Tutors can only modify or delete files they uploaded.');
  }
  if (ctx.role === ROLES.STUDENT) {
    if (isUploader && STUDENT_UPLOAD_CATEGORIES.has(file.category)) {
      return ctx;
    }
    throw AppError.forbidden('Students can only modify or delete their own uploaded files.');
  }

  throw AppError.forbidden('You do not have permission to modify this file.');
};

/**
 * Produces a conservative MongoDB filter limiting candidate files visible to the caller on list queries
 * (paired with `evaluateFileRead` refinement for live Announcement audience & Batch membership verification).
 */
const buildScopedListFilter = ({ access, ctx }) => {
  const role = access?.role;
  if (role === ROLES.INSTITUTE_ADMIN) return {};

  if (role === ROLES.BRANCH_ADMIN) {
    const grantIds = [...ctx.branchGrants];
    return {
      $or: [
        { uploadedBy: access.userId },
        { branchId: { $in: grantIds } },
        { branchId: null, accessLevel: { $in: ['institute', 'public_branding'] } },
        { branchId: null, category: 'announcement' },
      ],
    };
  }

  if (role === ROLES.TUTOR) {
    const branchIds = [...ctx.tutorBranchIds];
    return {
      $or: [
        { uploadedBy: access.userId },
        { accessLevel: 'public_branding' },
        {
          category: { $in: ['study_material', 'assignment', 'announcement', 'community'] },
          accessLevel: { $ne: 'private' },
          ...(branchIds.length ? { $or: [{ branchId: { $in: branchIds } }, { branchId: null }] } : { branchId: null }),
        },
      ],
    };
  }

  if (role === ROLES.STUDENT) {
    return {
      $or: [
        { uploadedBy: access.userId },
        { accessLevel: 'public_branding' },
        { category: { $in: ['study_material', 'assignment', 'announcement', 'community'] }, accessLevel: { $ne: 'private' } },
      ],
    };
  }

  if (role === ROLES.PARENT) {
    return {
      $or: [
        { uploadedBy: access.userId },
        { accessLevel: 'public_branding' },
        {
          category: {
            $in: ctx.allowParentCommunity ? ['announcement', 'community', 'study_material'] : ['announcement', 'study_material'],
          },
          accessLevel: { $ne: 'private' },
        },
      ],
    };
  }

  return { _id: null };
};

module.exports = {
  TUTOR_UPLOAD_CATEGORIES,
  STUDENT_UPLOAD_CATEGORIES,
  resolveFileActorContext,
  assertCanUploadFile,
  assertCanAccessFile,
  assertCanModifyFile,
  evaluateFileRead,
  buildScopedListFilter,
};
