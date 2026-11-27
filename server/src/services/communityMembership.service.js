// server/src/services/communityMembership.service.js
// Single authoritative access, batch-membership, parent read-only policy, and capability resolver for Batch Communities (Module 20).

const AcademicSession = require('../models/AcademicSession');
const Batch = require('../models/Batch');
const Branch = require('../models/Branch');
const Community = require('../models/Community');
const Institute = require('../models/Institute');
const Student = require('../models/Student');
const StudentGuardian = require('../models/StudentGuardian');
const Tutor = require('../models/Tutor');
const User = require('../models/User');
const { resolveLinkedParentForUser } = require('./parent.policy');
const { decide, REASONS, batchScopeFilter } = require('../authorization/accessContext');
const { PERMISSIONS } = require('../authorization/permissions');
const { ROLES, toCanonicalRole } = require('../authorization/roles');
const AppError = require('../utils/AppError');
const { parse, objectIdSchema } = require('../validators/community.validator');

const { COMMUNITY_STATUS, DEFAULT_COMMUNITY_POST_TYPES } = Community;

const sanitizeAuthor = (u) =>
  u
    ? {
        id: String(u._id),
        fullName: u.fullName || 'Community Member',
        role: toCanonicalRole(u.role) || u.role,
        avatarUrl: u.profile?.avatarUrl || '',
      }
    : { id: null, fullName: 'DIKSHA User', role: null, avatarUrl: '' };

const loadInstituteCommunityPolicy = async (instituteId) => {
  const inst = await Institute.findById(instituteId)
    .select('settings.communityPostTypes settings.communityAllowParentReadOnly')
    .lean();

  const configuredTypes = inst?.settings?.communityPostTypes;
  const postTypes =
    Array.isArray(configuredTypes) && configuredTypes.length > 0
      ? configuredTypes
      : [...DEFAULT_COMMUNITY_POST_TYPES];

  return {
    postTypes,
    allowParentReadOnly: Boolean(inst?.settings?.communityAllowParentReadOnly),
  };
};

const throwBranchDecisionError = (decision) => {
  if (decision.reason === REASONS.BRANCH_SUSPENDED) {
    throw AppError.forbidden('This branch is suspended.', { code: 'BRANCH_SUSPENDED' });
  }
  if (decision.reason === REASONS.BRANCH_ARCHIVED) {
    throw AppError.forbidden('This branch is archived.', { code: 'BRANCH_ARCHIVED' });
  }
  if (decision.reason === REASONS.OUT_OF_SCOPE) {
    throw AppError.notFound('Batch community not found.');
  }
  throw AppError.forbidden('You do not have permission to perform this action.');
};

const assertBranchAdminHasGrant = (access) => {
  if (access.role === ROLES.BRANCH_ADMIN && !access.branchGrants.size) {
    throw AppError.forbidden('You must be assigned to at least one active branch to access communities.', {
      code: 'BRANCH_ACCESS_REQUIRED',
    });
  }
};

const resolveCallerIdentityLinks = async (access) => {
  const identity = {
    role: access.role,
    tutor: null,
    studentId: null,
    linkedChildIds: [],
    enrolledBatchIds: new Set(),
    assignedBatchIds: new Set(),
    childBatchIds: new Set(),
  };

  if (access.role === ROLES.TUTOR) {
    const tutor = await Tutor.findOne({ linkedUserId: access.userId, archivedAt: null })
      .byTenant(access.instituteId)
      .select('_id status')
      .lean();
    if (tutor && tutor.status === 'active') {
      identity.tutor = tutor;
      const batches = await Batch.find({
        'tutors.tutorId': tutor._id,
        archivedAt: null,
        ...batchScopeFilter(access),
      })
        .byTenant(access.instituteId)
        .select('_id')
        .lean();
      for (const b of batches) identity.assignedBatchIds.add(String(b._id));
    }
    return identity;
  }

  if (access.role === ROLES.STUDENT) {
    const userDoc = await User.findOne({ _id: access.userId, instituteId: access.instituteId, status: 'active' })
      .select('linkedStudentId')
      .lean();
    if (userDoc?.linkedStudentId) {
      const stu = await Student.findOne({ _id: userDoc.linkedStudentId, archivedAt: null })
        .byTenant(access.instituteId)
        .select('_id status')
        .lean();
      if (stu) {
        identity.studentId = stu._id;
        const batches = await Batch.find({ 'students.studentId': stu._id, archivedAt: null })
          .byTenant(access.instituteId)
          .select('_id')
          .lean();
        for (const b of batches) identity.enrolledBatchIds.add(String(b._id));
      }
    }
    return identity;
  }

  if (access.role === ROLES.PARENT) {
    const parent = await resolveLinkedParentForUser(access);
    const links = await StudentGuardian.find({ parentId: parent._id, status: 'active' })
      .byTenant(access.instituteId)
      .select('studentId')
      .lean();
    const childIds = links.map((l) => l.studentId);
    if (childIds.length) {
      const activeStudents = await Student.find({ _id: { $in: childIds }, archivedAt: null })
        .byTenant(access.instituteId)
        .select('_id')
        .lean();
      const validIds = activeStudents.map((s) => s._id);
      identity.linkedChildIds = validIds;
      if (validIds.length) {
        const batches = await Batch.find({ 'students.studentId': { $in: validIds }, archivedAt: null })
          .byTenant(access.instituteId)
          .select('_id')
          .lean();
        for (const b of batches) identity.childBatchIds.add(String(b._id));
      }
    }
  }

  return identity;
};

/**
 * Idempotently ensure active non-archived batches inside caller scope have a backing Community row.
 */
const ensureCommunityForBatch = async ({ instituteId, batch, actorId, defaultSessionId = null }) => {
  const existing = await Community.findOne({ batchId: batch._id }).byTenant(instituteId);
  if (existing) return existing;

  try {
    return await Community.create({
      instituteId,
      branchId: batch.branchId,
      batchId: batch._id,
      academicSessionId: defaultSessionId || null,
      title: `${batch.name} Community`,
      description: `Official academic discussion and study space for ${batch.name} (${batch.batchCode}).`,
      createdBy: actorId || null,
      updatedBy: actorId || null,
    });
  } catch (err) {
    if (err && err.code === 11000) {
      return Community.findOne({ batchId: batch._id }).byTenant(instituteId);
    }
    throw err;
  }
};

const ensureAccessibleBatchesHaveCommunities = async (access, identity) => {
  const query = { archivedAt: null };
  if (access.role === ROLES.INSTITUTE_ADMIN) {
    // all institute active/archived batches within query
  } else if (access.role === ROLES.BRANCH_ADMIN) {
    query.branchId = { $in: [...access.branchGrants.keys()] };
  } else if (access.role === ROLES.TUTOR) {
    const ids = [...identity.assignedBatchIds];
    if (!ids.length) return;
    query._id = { $in: ids };
  } else if (access.role === ROLES.STUDENT) {
    const ids = [...identity.enrolledBatchIds];
    if (!ids.length) return;
    query._id = { $in: ids };
  } else if (access.role === ROLES.PARENT) {
    const ids = [...identity.childBatchIds];
    if (!ids.length) return;
    query._id = { $in: ids };
  } else {
    return;
  }

  const batches = await Batch.find(query).byTenant(access.instituteId).select('_id branchId name batchCode').lean();
  if (!batches.length) return;

  const existing = await Community.find({ batchId: { $in: batches.map((b) => b._id) } })
    .byTenant(access.instituteId)
    .select('batchId')
    .lean();
  const existingBatchSet = new Set(existing.map((c) => String(c.batchId)));
  const missing = batches.filter((b) => !existingBatchSet.has(String(b._id)));
  if (!missing.length) return;

  const currentSession = await AcademicSession.findOne({ status: 'active', isCurrent: true, archivedAt: null })
    .byTenant(access.instituteId)
    .select('_id')
    .lean();

  await Promise.all(
    missing.map((batch) =>
      ensureCommunityForBatch({
        instituteId: access.instituteId,
        batch,
        actorId: access.userId,
        defaultSessionId: currentSession?._id || null,
      })
    )
  );
};

const checkRoleBranchPermission = (access, permission, branch) => {
  const isMemberRole = access.role === ROLES.STUDENT || access.role === ROLES.PARENT;
  if (!isMemberRole) {
    return decide(access, permission, branch);
  }
  const base = decide(access, permission, null);
  if (!base.allowed) return base;
  if (branch && String(branch.instituteId) !== String(access.instituteId)) {
    return { allowed: false, reason: REASONS.OUT_OF_SCOPE };
  }
  if (branch && permission !== PERMISSIONS.COMMUNITY_READ && permission !== PERMISSIONS.COMMUNITY_READ_CHILD_FEED) {
    if (branch.status === 'archived') return { allowed: false, reason: REASONS.BRANCH_ARCHIVED };
    if (branch.status === 'suspended') return { allowed: false, reason: REASONS.BRANCH_SUSPENDED };
  }
  return { allowed: true };
};

const computeCapabilities = ({ access, community, branch, isMemberModerator, isEnrolledStudent, isParentReadOnly }) => {
  const branchOperational = branch && branch.status !== 'archived' && (access.isInstituteWide || branch.status !== 'suspended');
  const communityActive = community.status === COMMUNITY_STATUS.ACTIVE;
  const isStaffManager = access.isInstituteWide || access.role === ROLES.BRANCH_ADMIN || isMemberModerator;
  const writableMember = isStaffManager || isEnrolledStudent;

  const canManage = Boolean(branchOperational && isStaffManager && checkRoleBranchPermission(access, PERMISSIONS.COMMUNITY_MANAGE, branch).allowed);
  const canModerate = Boolean(branchOperational && isStaffManager && checkRoleBranchPermission(access, PERMISSIONS.COMMUNITY_MODERATE, branch).allowed);
  const canPin = Boolean(branchOperational && isStaffManager && checkRoleBranchPermission(access, PERMISSIONS.COMMUNITY_PIN, branch).allowed);

  const canPost = Boolean(
    branchOperational &&
      communityActive &&
      writableMember &&
      !isParentReadOnly &&
      checkRoleBranchPermission(access, PERMISSIONS.COMMUNITY_POST, branch).allowed &&
      (isStaffManager || community.settings?.allowStudentPosts !== false)
  );
  const canComment = Boolean(
    branchOperational &&
      communityActive &&
      writableMember &&
      !isParentReadOnly &&
      checkRoleBranchPermission(access, PERMISSIONS.COMMUNITY_COMMENT, branch).allowed &&
      community.settings?.allowComments !== false
  );
  const canReply = Boolean(canComment && community.settings?.allowReplies !== false);
  const canReact = Boolean(
    branchOperational &&
      communityActive &&
      writableMember &&
      !isParentReadOnly &&
      checkRoleBranchPermission(access, PERMISSIONS.COMMUNITY_REACT, branch).allowed &&
      community.settings?.allowReactions !== false
  );
  const canAttach = Boolean(canPost && community.settings?.allowAttachments !== false);
  const canReport = Boolean(
    branchOperational &&
      communityActive &&
      writableMember &&
      !isParentReadOnly &&
      checkRoleBranchPermission(access, PERMISSIONS.COMMUNITY_REPORT, branch).allowed
  );

  return {
    canView: true,
    canManage,
    canModerate,
    canPin,
    canPost,
    canComment,
    canReply,
    canReact,
    canAttach,
    canReport,
    isParentReadOnly,
    isStaffModerator: isStaffManager,
  };
};

/**
 * Authorize caller for a specific community and permission, verifying tenant, branch, live batch membership, and parent opt-in policy.
 */
const resolveCommunityAccess = async (access, communityId, requiredPermission = PERMISSIONS.COMMUNITY_READ) => {
  parse(objectIdSchema, communityId);

  if (access.role === ROLES.SUPER_ADMIN || !access.role) {
    throw AppError.forbidden('You do not have permission to access institute communities.');
  }

  assertBranchAdminHasGrant(access);

  const community = await Community.findOne({ _id: communityId }).byTenant(access.instituteId).lean();
  if (!community) {
    throw AppError.notFound('Community not found.');
  }

  const [batch, branch, policy] = await Promise.all([
    Batch.findOne({ _id: community.batchId }).byTenant(access.instituteId).lean(),
    Branch.findOne({ _id: community.branchId }).byTenant(access.instituteId).select('name code status instituteId').lean(),
    loadInstituteCommunityPolicy(access.instituteId),
  ]);

  if (!batch || !branch) {
    throw AppError.notFound('Community not found.');
  }

  // Parents may never hold write/react/report/moderate/pin/manage capabilities
  if (access.role === ROLES.PARENT) {
    if (requiredPermission !== PERMISSIONS.COMMUNITY_READ && requiredPermission !== PERMISSIONS.COMMUNITY_READ_CHILD_FEED) {
      throw AppError.forbidden('Parents do not have write or moderation access in batch communities.', {
        code: 'PARENT_READ_ONLY',
      });
    }
    const parentAllowedByPolicy =
      policy.allowParentReadOnly && Boolean(community.settings?.allowParentReadOnly);
    if (!parentAllowedByPolicy) {
      throw AppError.forbidden('Parent community read-only access is disabled for this batch.', {
        code: 'PARENT_COMMUNITY_DISABLED',
      });
    }
    const decision = checkRoleBranchPermission(access, PERMISSIONS.COMMUNITY_READ_CHILD_FEED, branch);
    if (!decision.allowed) throwBranchDecisionError(decision);

    const identity = await resolveCallerIdentityLinks(access);
    if (!identity.childBatchIds.has(String(batch._id))) {
      throw AppError.forbidden('You do not have a linked enrolled child in this batch community.', {
        code: 'NOT_BATCH_MEMBER',
      });
    }

    return {
      community,
      batch,
      branch,
      policy,
      capabilities: computeCapabilities({
        access,
        community,
        branch,
        isMemberModerator: false,
        isEnrolledStudent: false,
        isParentReadOnly: true,
      }),
    };
  }

  // Standard role permission check + branch scope check via checkRoleBranchPermission()
  const decision = checkRoleBranchPermission(access, requiredPermission, branch);
  if (!decision.allowed) {
    throwBranchDecisionError(decision);
  }

  let isMemberModerator = false;
  let isEnrolledStudent = false;

  if (access.role === ROLES.TUTOR) {
    const identity = await resolveCallerIdentityLinks(access);
    if (!identity.tutor) {
      throw AppError.forbidden('Your account must be linked to an active teacher profile.', { code: 'TUTOR_NOT_LINKED' });
    }
    if (!identity.assignedBatchIds.has(String(batch._id))) {
      throw AppError.forbidden('Teachers can only access communities for batches assigned to them.', {
        code: 'TUTOR_NOT_ASSIGNED_TO_BATCH',
      });
    }
    isMemberModerator = true;
  } else if (access.role === ROLES.STUDENT) {
    const identity = await resolveCallerIdentityLinks(access);
    if (!identity.studentId || !identity.enrolledBatchIds.has(String(batch._id))) {
      throw AppError.forbidden('You must be enrolled in this batch to access its community.', {
        code: 'NOT_BATCH_MEMBER',
      });
    }
    isEnrolledStudent = true;
  }

  return {
    community,
    batch,
    branch,
    policy,
    capabilities: computeCapabilities({
      access,
      community,
      branch,
      isMemberModerator,
      isEnrolledStudent,
      isParentReadOnly: false,
    }),
  };
};

module.exports = {
  sanitizeAuthor,
  loadInstituteCommunityPolicy,
  assertBranchAdminHasGrant,
  resolveCallerIdentityLinks,
  ensureCommunityForBatch,
  ensureAccessibleBatchesHaveCommunities,
  computeCapabilities,
  resolveCommunityAccess,
};
