// server/src/services/branchMember.service.js
// Branch membership: which existing users of the institute are scoped to which branch.
//
// Reuses the existing Membership model (userId, instituteId, role, branchIds[], status) — no new
// collection, no new role system. Branch membership flows THROUGH institute membership: only users
// who already belong to the caller's institute can be attached to one of its branches.
//
// Rules
//  • The membership role is DERIVED FROM THE USER'S OWN ROLE on the server. The client sends only a userId,
//    so a request can never grant a role (no privilege escalation through assignment).
//  • Assignable roles: BRANCH_ADMIN and TUTOR (docs/security/authorization.md role-assignment rules).
//    Institute admins/platform admins already see every branch; students/parents join branches through
//    their own modules later.
//  • Only institute admins and platform admins assign/remove members (branch.manage_members).

const User = require('../models/User');
const Membership = require('../models/Membership');
const AppError = require('../utils/AppError');
const { ROLES, LEGACY_ROLE_MAP, toCanonicalRole } = require('../authorization/roles');
const { PERMISSIONS } = require('../authorization/permissions');
const { loadScopedBranch, assertAllowed } = require('./branch.policy');
const { parse, memberAssignmentSchema, objectIdSchema, candidateQuerySchema } = require('../validators/branch.validator');

const ASSIGNABLE_ROLES = Object.freeze([ROLES.BRANCH_ADMIN, ROLES.TUTOR]);
const ASSIGNABLE_LEGACY_ROLES = Object.entries(LEGACY_ROLE_MAP)
  .filter(([, canonical]) => ASSIGNABLE_ROLES.includes(canonical))
  .map(([legacy]) => legacy);

const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const toMemberDTO = (user, membership) => ({
  userId: String(user._id),
  fullName: user.fullName,
  email: user.email || '',
  role: toCanonicalRole(user.role),
  since: membership ? membership.createdAt : null,
});

// ─── list ─────────────────────────────────────────────────────────────────────
const getBranchMembers = async (access, branchId) => {
  assertAllowed(access, PERMISSIONS.BRANCH_READ_MEMBERS);
  const branch = await loadScopedBranch(access, branchId);
  assertAllowed(access, PERMISSIONS.BRANCH_READ_MEMBERS, branch);

  const memberships = await Membership.find({ branchIds: branch._id, status: 'active' })
    .byTenant(access.instituteId)
    .lean();
  const users = await User.find({
    _id: { $in: memberships.map((m) => m.userId) },
    instituteId: access.instituteId,
    status: 'active',
  }).lean();
  const byId = new Map(users.map((u) => [String(u._id), u]));

  const members = [];
  for (const m of memberships) {
    const user = byId.get(String(m.userId));
    // A membership only counts when its role matches the user's own role (stale/tampered rows are ignored).
    if (user && toCanonicalRole(user.role) === m.role) members.push(toMemberDTO(user, m));
  }
  members.sort((a, b) => a.fullName.localeCompare(b.fullName));
  return { members };
};

// ─── candidates (who could be assigned) ───────────────────────────────────────
const listMemberCandidates = async (access, branchId, query = {}) => {
  assertAllowed(access, PERMISSIONS.BRANCH_MANAGE_MEMBERS);
  const branch = await loadScopedBranch(access, branchId);
  assertAllowed(access, PERMISSIONS.BRANCH_MANAGE_MEMBERS, branch);
  const { search } = parse(candidateQuerySchema, query);

  const already = await Membership.distinct('userId', { branchIds: branch._id }).byTenant(access.instituteId);

  const filter = {
    instituteId: access.instituteId,
    status: 'active',
    role: { $in: ASSIGNABLE_LEGACY_ROLES },
    _id: { $nin: already },
  };
  if (search) {
    const rx = new RegExp(escapeRegex(search), 'i');
    filter.$or = [{ fullName: rx }, { email: rx }];
  }
  const users = await User.find(filter).sort({ fullName: 1 }).limit(20).lean();
  return { candidates: users.map((u) => toMemberDTO(u, null)) };
};

// ─── assign ───────────────────────────────────────────────────────────────────
const assignBranchMember = async (access, branchId, body) => {
  assertAllowed(access, PERMISSIONS.BRANCH_MANAGE_MEMBERS);
  const branch = await loadScopedBranch(access, branchId);
  assertAllowed(access, PERMISSIONS.BRANCH_MANAGE_MEMBERS, branch);
  const { userId } = parse(memberAssignmentSchema, body);

  // Must already belong to THIS institute (membership flows through institute membership).
  const user = await User.findOne({ _id: userId, instituteId: access.instituteId }).lean();
  if (!user) throw AppError.notFound('User not found.');
  if (user.status !== 'active') {
    throw AppError.conflict('This user account is not active.', { code: 'USER_INACTIVE' });
  }

  const role = toCanonicalRole(user.role); // derived from the user, never from the request
  if (role === ROLES.INSTITUTE_ADMIN || role === ROLES.SUPER_ADMIN) {
    throw AppError.conflict('Institute administrators already have access to every branch.', {
      code: 'ROLE_NOT_ASSIGNABLE',
    });
  }
  if (!ASSIGNABLE_ROLES.includes(role)) {
    throw AppError.conflict('Only branch administrators and tutors can be assigned to a branch.', {
      code: 'ROLE_NOT_ASSIGNABLE',
    });
  }

  const existing = await Membership.findOne({ userId: user._id, role }).byTenant(access.instituteId).lean();
  if (existing && existing.status !== 'active') {
    throw AppError.conflict('This user’s institute membership is not active.', { code: 'MEMBERSHIP_INACTIVE' });
  }
  const alreadyMember = !!existing && (existing.branchIds || []).some((id) => String(id) === String(branch._id));

  if (!alreadyMember) {
    const upsert = () =>
      Membership.findOneAndUpdate(
        { userId: user._id, role },
        {
          $addToSet: { branchIds: branch._id },
          // instituteId is taken from the (tenant-scoped) filter on insert
          $setOnInsert: { status: 'active', joinedAt: new Date() },
        },
        { upsert: true, new: true }
      ).byTenant(access.instituteId);
    try {
      await upsert();
    } catch (err) {
      if (err && err.code === 11000) await upsert(); // lost a race on the unique (user, institute, role) index
      else throw err;
    }
  }

  const membership = await Membership.findOne({ userId: user._id, role }).byTenant(access.instituteId).lean();
  return { member: toMemberDTO(user, membership), created: !alreadyMember };
};

// ─── remove ───────────────────────────────────────────────────────────────────
const removeBranchMember = async (access, branchId, userId) => {
  assertAllowed(access, PERMISSIONS.BRANCH_MANAGE_MEMBERS);
  const branch = await loadScopedBranch(access, branchId);
  assertAllowed(access, PERMISSIONS.BRANCH_MANAGE_MEMBERS, branch);
  parse(objectIdSchema, userId);

  const result = await Membership.updateMany({ userId, branchIds: branch._id }, { $pull: { branchIds: branch._id } })
    .byTenant(access.instituteId);
  if (result.modifiedCount === 0) throw AppError.notFound('Member not found.');
  return { removed: true };
};

module.exports = {
  ASSIGNABLE_ROLES,
  getBranchMembers,
  listMemberCandidates,
  assignBranchMember,
  removeBranchMember,
};
