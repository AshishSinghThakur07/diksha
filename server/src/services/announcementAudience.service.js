// server/src/services/announcementAudience.service.js
// Strict server-side audience targeting validation, feed visibility resolution, and eligible recipient resolution (Module 19).

const AcademicSession = require('../models/AcademicSession');
const Batch = require('../models/Batch');
const Branch = require('../models/Branch');
const Parent = require('../models/Parent');
const Student = require('../models/Student');
const StudentGuardian = require('../models/StudentGuardian');
const Timetable = require('../models/Timetable');
const Tutor = require('../models/Tutor');
const User = require('../models/User');
const { AUDIENCE_TYPE, ANNOUNCEMENT_STATUS } = require('../models/Announcement');
const { ROLES, toCanonicalRole } = require('../authorization/roles');
const { batchScopeFilter } = require('../authorization/accessContext');
const AppError = require('../utils/AppError');

const uniqueIds = (ids = []) => [...new Set(ids.map((id) => String(id)))];

const loadTutorAssignedBatchIds = async (access) => {
  const tutor = await Tutor.findOne({ linkedUserId: access.userId, archivedAt: null })
    .byTenant(access.instituteId)
    .select('_id')
    .lean();
  if (!tutor) return { tutor: null, batchIds: [] };
  const batches = await Batch.find({
    'tutors.tutorId': tutor._id,
    archivedAt: null,
    ...batchScopeFilter(access),
  })
    .byTenant(access.instituteId)
    .select('_id branchId students.studentId')
    .lean();
  return { tutor, batches, batchIds: batches.map((b) => String(b._id)) };
};

/**
 * Validate every target reference on announcement creation/editing strictly on the backend.
 * Blocks cross-institute refs, invalid branches, unauthorized tutor institute broadcasts, and privileged targeting.
 */
const validateTargetAudience = async (access, payload) => {
  const {
    audienceType = AUDIENCE_TYPE.INSTITUTE,
    targetRoles = [],
    targetBatchIds = [],
    targetUserIds = [],
    academicSessionId = null,
    branchId = null,
  } = payload;

  const isTutor = access.role === ROLES.TUTOR;
  let effectiveBranchId = branchId || null;

  if (access.role === ROLES.BRANCH_ADMIN) {
    if (!access.branchGrants.size) {
      throw AppError.forbidden('You must be assigned to an active branch to target announcements.', {
        code: 'BRANCH_ACCESS_REQUIRED',
      });
    }
    if (!effectiveBranchId && audienceType === AUDIENCE_TYPE.INSTITUTE) {
      if (access.branchGrants.size === 1) {
        [effectiveBranchId] = [...access.branchGrants.keys()];
      } else {
        throw AppError.badRequest('Select a target branch for this announcement.', {
          code: 'BRANCH_SCOPE_REQUIRED',
        });
      }
    }
  }

  if (effectiveBranchId) {
    const br = await Branch.findOne({
      $and: [
        { _id: effectiveBranchId },
        ...(access.isInstituteWide ? [] : [{ _id: { $in: [...access.branchGrants.keys()] } }]),
      ],
    })
      .byTenant(access.instituteId)
      .select('_id')
      .lean();
    if (!br) throw AppError.notFound('Branch not found.');
  }

  let tutorInfo = null;
  if (isTutor) {
    tutorInfo = await loadTutorAssignedBatchIds(access);
    if (!tutorInfo.tutor) {
      throw AppError.forbidden('Link your teacher profile before publishing announcements.', {
        code: 'TUTOR_NOT_LINKED',
      });
    }
    if (audienceType === AUDIENCE_TYPE.INSTITUTE) {
      throw AppError.forbidden('Teachers cannot publish institute-wide announcements.', {
        code: 'TEACHER_INSTITUTE_SCOPE_FORBIDDEN',
      });
    }
    if (audienceType === AUDIENCE_TYPE.ROLES) {
      const forbidden = targetRoles.filter((r) => ![ROLES.STUDENT, ROLES.PARENT].includes(r));
      if (forbidden.length) {
        throw AppError.forbidden('Teachers can only target Student or Parent roles.', {
          code: 'TEACHER_ROLE_TARGET_FORBIDDEN',
        });
      }
      if (!tutorInfo.batchIds.length) {
        throw AppError.forbidden('You must be assigned to at least one batch to publish notices.', {
          code: 'TUTOR_NOT_ASSIGNED_TO_BATCH',
        });
      }
    }
  }

  let validatedBatchIds = [];
  if (audienceType === AUDIENCE_TYPE.BATCHES) {
    const cleanIds = uniqueIds(targetBatchIds);
    const batches = await Batch.find({
      $and: [{ _id: { $in: cleanIds }, archivedAt: null }, batchScopeFilter(access)],
    })
      .byTenant(access.instituteId)
      .select('_id branchId')
      .lean();
    if (batches.length !== cleanIds.length) {
      throw AppError.notFound('One or more target batches were not found in your scope.');
    }
    if (branchId && batches.some((b) => String(b.branchId) !== String(branchId))) {
      throw AppError.badRequest('All target batches must belong to the selected branch.', {
        code: 'BATCH_BRANCH_MISMATCH',
      });
    }
    if (isTutor) {
      const allowedSet = new Set(tutorInfo.batchIds);
      const unauthorized = cleanIds.find((id) => !allowedSet.has(id));
      if (unauthorized) {
        throw AppError.forbidden('Teachers can only target batches assigned to them.', {
          code: 'TUTOR_NOT_ASSIGNED_TO_BATCH',
        });
      }
    }
    validatedBatchIds = batches.map((b) => b._id);
  }

  if (audienceType === AUDIENCE_TYPE.ACADEMIC_SESSION) {
    if (!academicSessionId) {
      throw AppError.badRequest('Select a target academic session.', { code: 'VALIDATION_ERROR' });
    }
    const acad = await AcademicSession.findOne({ _id: academicSessionId, archivedAt: null })
      .byTenant(access.instituteId)
      .select('_id branchId')
      .lean();
    if (!acad) throw AppError.notFound('Academic session not found.');
    if (acad.branchId && !access.isInstituteWide && !access.branchGrants.has(String(acad.branchId))) {
      throw AppError.notFound('Academic session not found.');
    }
    if (isTutor && !tutorInfo.batchIds.length) {
      throw AppError.forbidden('You must be assigned to a batch to target an academic session.', {
        code: 'TUTOR_NOT_ASSIGNED_TO_BATCH',
      });
    }
  }

  let validatedUserIds = [];
  if (audienceType === AUDIENCE_TYPE.INDIVIDUAL) {
    const cleanUsers = uniqueIds(targetUserIds);
    const users = await User.find({
      _id: { $in: cleanUsers },
      instituteId: access.instituteId,
      status: 'active',
    })
      .select('_id role linkedStudentId')
      .lean();

    if (users.length !== cleanUsers.length) {
      throw AppError.notFound('One or more target recipients were not found in this institute.');
    }

    if (!access.isInstituteWide) {
      const privileged = users.find((u) => ['super_admin', 'owner'].includes(u.role));
      if (privileged) {
        throw AppError.forbidden('You do not have permission to target institute-level privileged accounts.', {
          code: 'PRIVILEGED_AUDIENCE_FORBIDDEN',
        });
      }
    }

    if (isTutor) {
      const assignedStudentIds = new Set();
      for (const b of tutorInfo.batches || []) {
        for (const s of b.students || []) assignedStudentIds.add(String(s.studentId));
      }
      const allowedParentUsers = new Set();
      if (assignedStudentIds.size > 0) {
        const links = await StudentGuardian.find({
          studentId: { $in: [...assignedStudentIds] },
          status: 'active',
        })
          .byTenant(access.instituteId)
          .select('parentId')
          .lean();
        if (links.length) {
          const parents = await Parent.find({
            _id: { $in: links.map((l) => l.parentId) },
            linkedUserId: { $ne: null },
            archivedAt: null,
          })
            .byTenant(access.instituteId)
            .select('linkedUserId')
            .lean();
          for (const p of parents) allowedParentUsers.add(String(p.linkedUserId));
        }
      }

      for (const u of users) {
        const canonical = toCanonicalRole(u.role);
        if (canonical === ROLES.STUDENT) {
          if (!u.linkedStudentId || !assignedStudentIds.has(String(u.linkedStudentId))) {
            throw AppError.forbidden('Teachers can only target students enrolled in their assigned batches.', {
              code: 'TUTOR_NOT_ASSIGNED_TO_BATCH',
            });
          }
        } else if (canonical === ROLES.PARENT) {
          if (!allowedParentUsers.has(String(u._id))) {
            throw AppError.forbidden('Teachers can only target parents of students in their assigned batches.', {
              code: 'TUTOR_NOT_ASSIGNED_TO_BATCH',
            });
          }
        } else {
          throw AppError.forbidden('Teachers can only target Student or Parent recipients individually.', {
            code: 'TEACHER_ROLE_TARGET_FORBIDDEN',
          });
        }
      }
    }

    validatedUserIds = users.map((u) => u._id);
  }

  return {
    branchId: effectiveBranchId,
    targetRoles: audienceType === AUDIENCE_TYPE.ROLES ? [...new Set(targetRoles)] : [],
    targetBatchIds: validatedBatchIds,
    targetUserIds: validatedUserIds,
    academicSessionId: audienceType === AUDIENCE_TYPE.ACADEMIC_SESSION ? academicSessionId : null,
  };
};

/**
 * Resolve caller's exact live links for visibility checks (always using live DB batches/guardian links).
 */
const resolveCallerVisibilityContext = async (access) => {
  const canonicalRole = access.role;
  const branchIds = [...access.branchGrants.keys()];
  const ctx = {
    userId: access.userId,
    instituteId: access.instituteId,
    canonicalRole,
    isInstituteWide: Boolean(access.isInstituteWide),
    branchIds,
    relevantBatchIds: [],
    relevantBranchIds: [...branchIds],
    childUserIds: [],
    academicSessionIds: [],
  };

  if (canonicalRole === ROLES.INSTITUTE_ADMIN) {
    const activeSessions = await AcademicSession.find({ archivedAt: null, status: { $in: ['active', 'upcoming'] } })
      .byTenant(access.instituteId)
      .select('_id')
      .lean();
    ctx.academicSessionIds = activeSessions.map((s) => s._id);
    return ctx;
  }

  if (canonicalRole === ROLES.BRANCH_ADMIN) {
    const [batches, sessions] = await Promise.all([
      branchIds.length
        ? Batch.find({ branchId: { $in: branchIds }, archivedAt: null }).byTenant(access.instituteId).select('_id').lean()
        : [],
      AcademicSession.find({
        archivedAt: null,
        $or: [{ branchId: null }, { branchId: { $in: branchIds } }],
      })
        .byTenant(access.instituteId)
        .select('_id')
        .lean(),
    ]);
    ctx.relevantBatchIds = batches.map((b) => b._id);
    ctx.academicSessionIds = sessions.map((s) => s._id);
    return ctx;
  }

  if (canonicalRole === ROLES.TUTOR) {
    const { batches } = await loadTutorAssignedBatchIds(access);
    ctx.relevantBatchIds = (batches || []).map((b) => b._id);
    if (ctx.relevantBatchIds.length) {
      const tts = await Timetable.distinct('academicSessionId', {
        batchId: { $in: ctx.relevantBatchIds },
        status: 'active',
        academicSessionId: { $ne: null },
      }).byTenant(access.instituteId);
      ctx.academicSessionIds = tts;
    }
    return ctx;
  }

  if (canonicalRole === ROLES.STUDENT) {
    const userDoc = await User.findOne({ _id: access.userId, instituteId: access.instituteId, status: 'active' })
      .select('linkedStudentId')
      .lean();
    if (userDoc?.linkedStudentId) {
      const [studentDoc, enrolledBatches] = await Promise.all([
        Student.findOne({ _id: userDoc.linkedStudentId, archivedAt: null })
          .byTenant(access.instituteId)
          .select('branchId')
          .lean(),
        Batch.find({ 'students.studentId': userDoc.linkedStudentId, archivedAt: null })
          .byTenant(access.instituteId)
          .select('_id branchId')
          .lean(),
      ]);
      if (studentDoc?.branchId) ctx.relevantBranchIds.push(String(studentDoc.branchId));
      ctx.relevantBatchIds = enrolledBatches.map((b) => b._id);
      if (ctx.relevantBatchIds.length) {
        const tts = await Timetable.distinct('academicSessionId', {
          batchId: { $in: ctx.relevantBatchIds },
          status: 'active',
          academicSessionId: { $ne: null },
        }).byTenant(access.instituteId);
        const sessions = await AcademicSession.find({
          archivedAt: null,
          status: 'active',
          isCurrent: true,
        })
          .byTenant(access.instituteId)
          .select('_id')
          .lean();
        ctx.academicSessionIds = [...tts, ...sessions.map((s) => s._id)];
      }
    }
    ctx.relevantBranchIds = uniqueIds(ctx.relevantBranchIds);
    return ctx;
  }

  if (canonicalRole === ROLES.PARENT) {
    const parent = await Parent.findOne({ linkedUserId: access.userId, archivedAt: null })
      .byTenant(access.instituteId)
      .select('_id')
      .lean();
    if (parent) {
      const links = await StudentGuardian.find({ parentId: parent._id, status: 'active' })
        .byTenant(access.instituteId)
        .select('studentId')
        .lean();
      const studentIds = links.map((l) => l.studentId);
      if (studentIds.length) {
        const [students, enrolledBatches, linkedUsers] = await Promise.all([
          Student.find({ _id: { $in: studentIds }, archivedAt: null })
            .byTenant(access.instituteId)
            .select('branchId')
            .lean(),
          Batch.find({ 'students.studentId': { $in: studentIds }, archivedAt: null })
            .byTenant(access.instituteId)
            .select('_id branchId')
            .lean(),
          User.find({ linkedStudentId: { $in: studentIds }, instituteId: access.instituteId, status: 'active' })
            .select('_id')
            .lean(),
        ]);
        for (const s of students) if (s.branchId) ctx.relevantBranchIds.push(String(s.branchId));
        for (const b of enrolledBatches) ctx.relevantBatchIds.push(b._id);
        ctx.childUserIds = linkedUsers.map((u) => u._id);
        if (ctx.relevantBatchIds.length) {
          const tts = await Timetable.distinct('academicSessionId', {
            batchId: { $in: ctx.relevantBatchIds },
            status: 'active',
            academicSessionId: { $ne: null },
          }).byTenant(access.instituteId);
          const cur = await AcademicSession.find({ archivedAt: null, status: 'active', isCurrent: true })
            .byTenant(access.instituteId)
            .select('_id')
            .lean();
          ctx.academicSessionIds = [...tts, ...cur.map((s) => s._id)];
        }
      }
    }
    ctx.relevantBranchIds = uniqueIds(ctx.relevantBranchIds);
    return ctx;
  }

  return ctx;
};

/**
 * MongoDB filter predicate limiting feed visibility strictly to caller's authorized audience rules.
 */
const buildFeedVisibilityFilter = (visCtx, now = new Date()) => {
  const baseFilter = {
    archivedAt: null,
    status: ANNOUNCEMENT_STATUS.PUBLISHED,
    publishedAt: { $lte: now },
    $or: [{ expiresAt: null }, { expiresAt: { $gt: now } }],
  };

  if (visCtx.isInstituteWide) {
    return baseFilter;
  }

  const branchClause = visCtx.relevantBranchIds.length
    ? { $or: [{ branchId: null }, { branchId: { $in: visCtx.relevantBranchIds } }] }
    : { branchId: null };

  const audienceOr = [
    { $and: [{ audienceType: AUDIENCE_TYPE.INSTITUTE }, branchClause] },
    { $and: [{ audienceType: AUDIENCE_TYPE.ROLES, targetRoles: visCtx.canonicalRole }, branchClause] },
    {
      $and: [
        { audienceType: AUDIENCE_TYPE.INDIVIDUAL },
        {
          $or: [
            { targetUserIds: visCtx.userId },
            ...(visCtx.childUserIds.length ? [{ targetUserIds: { $in: visCtx.childUserIds } }] : []),
          ],
        },
      ],
    },
  ];

  if (visCtx.relevantBatchIds.length) {
    audienceOr.push({ audienceType: AUDIENCE_TYPE.BATCHES, targetBatchIds: { $in: visCtx.relevantBatchIds } });
  }
  if (visCtx.academicSessionIds.length) {
    audienceOr.push({
      $and: [{ audienceType: AUDIENCE_TYPE.ACADEMIC_SESSION, academicSessionId: { $in: visCtx.academicSessionIds } }, branchClause],
    });
  }
  if (visCtx.canonicalRole === ROLES.TUTOR) {
    audienceOr.push({ createdBy: visCtx.userId });
  }

  return {
    $and: [baseFilter, { $or: audienceOr }],
  };
};

/**
 * Compute intended active users in institute for read-receipt completion & unread recipient analytics.
 */
const resolveExpectedAudienceUsers = async (instituteId, announcement) => {
  const { audienceType, targetRoles = [], targetBatchIds = [], targetUserIds = [], branchId = null } = announcement;

  if (audienceType === AUDIENCE_TYPE.INDIVIDUAL) {
    return User.find({
      _id: { $in: targetUserIds },
      instituteId,
      status: 'active',
    })
      .select('fullName email role')
      .lean();
  }

  if (audienceType === AUDIENCE_TYPE.BATCHES) {
    const batches = await Batch.find({ _id: { $in: targetBatchIds }, archivedAt: null })
      .byTenant(instituteId)
      .select('students.studentId tutors.tutorId')
      .lean();
    const stuIds = new Set();
    const tutorIds = new Set();
    for (const b of batches) {
      for (const s of b.students || []) stuIds.add(s.studentId);
      for (const t of b.tutors || []) tutorIds.add(t.tutorId);
    }
    const [studentUsers, tutorDocs, links] = await Promise.all([
      stuIds.size ? User.find({ linkedStudentId: { $in: [...stuIds] }, instituteId, status: 'active' }).select('fullName email role').lean() : [],
      tutorIds.size ? Tutor.find({ _id: { $in: [...tutorIds] }, linkedUserId: { $ne: null } }).byTenant(instituteId).select('linkedUserId').lean() : [],
      stuIds.size ? StudentGuardian.find({ studentId: { $in: [...stuIds] }, status: 'active' }).byTenant(instituteId).select('parentId').lean() : [],
    ]);
    const extraUserIds = new Set(tutorDocs.map((t) => t.linkedUserId));
    if (links.length) {
      const parents = await Parent.find({ _id: { $in: links.map((l) => l.parentId) }, linkedUserId: { $ne: null }, archivedAt: null })
        .byTenant(instituteId)
        .select('linkedUserId')
        .lean();
      for (const p of parents) extraUserIds.add(p.linkedUserId);
    }
    const extraUsers = extraUserIds.size
      ? await User.find({ _id: { $in: [...extraUserIds] }, instituteId, status: 'active' }).select('fullName email role').lean()
      : [];
    const merged = new Map();
    for (const u of [...studentUsers, ...extraUsers]) merged.set(String(u._id), u);
    return [...merged.values()];
  }

  // Institute, Roles, or Academic Session: load active users inside institute matching role filters
  const roleMap = {
    [ROLES.INSTITUTE_ADMIN]: 'owner',
    [ROLES.BRANCH_ADMIN]: 'admin',
    [ROLES.TUTOR]: 'teacher',
    [ROLES.STUDENT]: 'student',
    [ROLES.PARENT]: 'parent',
  };
  const userQuery = { instituteId, status: 'active', role: { $ne: 'super_admin' } };
  if (audienceType === AUDIENCE_TYPE.ROLES && targetRoles.length) {
    userQuery.role = { $in: targetRoles.map((r) => roleMap[r]).filter(Boolean) };
  }
  const users = await User.find(userQuery).select('fullName email role linkedStudentId').lean();
  if (!branchId) return users;

  // When scoped to branchId, refine student users by branch
  const branchStudents = await Student.distinct('_id', { branchId, archivedAt: null }).byTenant(instituteId);
  const branchStuSet = new Set(branchStudents.map(String));
  return users.filter((u) => (u.role === 'student' ? u.linkedStudentId && branchStuSet.has(String(u.linkedStudentId)) : true));
};

module.exports = {
  loadTutorAssignedBatchIds,
  validateTargetAudience,
  resolveCallerVisibilityContext,
  buildFeedVisibilityFilter,
  resolveExpectedAudienceUsers,
};
