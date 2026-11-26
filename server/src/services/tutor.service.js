// server/src/services/tutor.service.js
// Tutor business logic.  Route → Controller → Service → Model → MongoDB
//
// EVERY exported function takes the AccessContext first and authorizes before touching data. Controllers cannot skip a check because they never
// decide anything. Order of checks (docs/modules/module-11/AUTHORIZATION.md §4):
//   1. the role holds the permission at all                        (403)
//   2. the target exists inside the caller's tenant/assignment scope  (404 otherwise — existence is never confirmed)
//   3. for branch-association operations: the permission on the target branch and its status (403 with a reason code)
//   4. the record is not archived (except when reinstating it)        (409)
//   5. input validation                                              (400)
//   6. the plan (create, reinstate)                                  (403)
//   7. the write, with the current status pinned in the filter       (409 on a duplicate or a concurrent change)
//   8. the audit event
//
// SCOPE NOTE (unlike Student, which has one immutable branchId): a tutor may be assigned to several branches, so a branch-scoped caller's
// visible set is "tutors with at least one assignment to a branch I am granted" (tutor.policy.js). This creates one real constraint, handled
// deliberately rather than by accident: a BRANCH_ADMIN cannot "discover" a tutor that has no assignment yet (there is nothing in their scope to
// match). So `createTutor` REQUIRES at least one branch — inside the caller's own scope — when the caller is not institute-wide; an
// institute-wide caller may create one with no branch yet (an institute-wide placement decision for later). See §"branch-scoped creation" below.

const Tutor = require('../models/Tutor');
const Branch = require('../models/Branch');
const TutorBranchAssignment = require('../models/TutorBranchAssignment');
const User = require('../models/User');
const AppError = require('../utils/AppError');
const clock = require('../subscription/clock');
const { STATUS, ROLES } = require('../utils/schema/baseSchema');
const { PERMISSIONS } = require('../authorization/permissions');
const { loadScopedBranch } = require('./branch.policy');
const userService = require('./user.service');
const { canTransition, isReinstatement } = require('../tutor/lifecycle');
const { searchTermsFor, searchTokens } = require('../tutor/derive');
const { assertTutorCapacity, enforceTutorLimitAfterWrite } = require('../tutor/capacity');
const { recordTutorEvent } = require('../tutor/events');
const { nextTutorCode, MAX_ATTEMPTS } = require('../tutor/identification');
const { toTutorDTO, toTutorListItem, canSeeSensitive } = require('./tutor.dto');
const {
  tutorScopeFilter, loadScopedTutor, assertAllowed, assertNotArchived, mapWriteError, isTutorCodeConflict,
} = require('./tutor.policy');
const {
  parse, SENSITIVE_FIELDS, createTutorSchema, updateTutorSchema, expertiseSchema, changeStatusSchema, archiveSchema,
  branchAssignSchema, parseLinkTutorAccount, unlinkTutorAccountSchema, listQuerySchema,
} = require('../validators/tutor.validator');

const SORTS = {
  name:          { firstName: 1, lastName: 1 },
  '-name':       { firstName: -1, lastName: -1 },
  tutorCode:     { tutorCode: 1 },
  '-tutorCode':  { tutorCode: -1 },
  createdAt:     { createdAt: 1 },
  '-createdAt':  { createdAt: -1 },
};

const staleError = () => AppError.conflict('This tutor was changed by someone else. Reload and try again.', { code: 'STALE_TUTOR' });
const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Branch refs ({id,name,code,status}) for a set of tutor ids, keyed by tutor id. */
const loadBranchesForTutors = async (access, tutorIds) => {
  const map = new Map(tutorIds.map((id) => [String(id), []]));
  if (tutorIds.length === 0) return map;
  const rows = await TutorBranchAssignment.find({ tutorId: { $in: tutorIds } }).byTenant(access.instituteId).select('tutorId branchId').lean();
  if (rows.length === 0) return map;
  const branchIds = [...new Set(rows.map((r) => String(r.branchId)))];
  const branches = await Branch.find({ _id: { $in: branchIds } }).byTenant(access.instituteId).select('name code status').limit(500).lean();
  const branchById = new Map(branches.map((b) => [String(b._id), b]));
  for (const row of rows) {
    const branch = branchById.get(String(row.branchId));
    if (!branch) continue;
    const list = map.get(String(row.tutorId)) || [];
    list.push({ id: String(branch._id), name: branch.name, code: branch.code, status: branch.status });
    map.set(String(row.tutorId), list);
  }
  return map;
};

// ─── list / search ─────────────────────────────────────────────────────────────
const listTutors = async (access, query = {}) => {
  assertAllowed(access, PERMISSIONS.TUTOR_READ);
  const { search, status, branch, sort, page, limit } = parse(listQuerySchema, query);

  // The scope filter comes first and cannot be widened by anything below: a tutor outside scope never appears.
  const and = [await tutorScopeFilter(access)];
  and.push(status ? { status } : { status: { $ne: 'archived' } }); // the default list hides archived tutors; an explicit filter can ask for them
  if (branch) {
    await loadScopedBranch(access, branch); // 404 outside the caller's tenant / branch scope
    const ids = await TutorBranchAssignment.distinct('tutorId', { branchId: branch }).byTenant(access.instituteId);
    and.push({ _id: { $in: ids } });
  }
  const tokens = search ? searchTokens(search) : [];
  if (tokens.length > 0) {
    and.push({ searchTerms: { $all: tokens.map((t) => new RegExp(`^${escapeRegex(t)}`)) } });
  }
  const filter = { $and: and };

  const [tutors, total] = await Promise.all([
    Tutor.find(filter).byTenant(access.instituteId).sort({ ...SORTS[sort], _id: 1 }).skip((page - 1) * limit).limit(limit).lean(),
    Tutor.countDocuments(filter).byTenant(access.instituteId),
  ]);
  const branchMap = await loadBranchesForTutors(access, tutors.map((t) => t._id));
  const sensitive = canSeeSensitive(access);

  return {
    tutors: tutors.map((t) => toTutorListItem(t, { sensitive, branches: branchMap.get(String(t._id)) || [] })),
    pagination: { total, page, limit, pages: Math.max(1, Math.ceil(total / limit)) },
  };
};

/** Same authorization and filters as listTutors — a thin, documented alias so the service exposes the name the spec expects. */
const searchTutors = (access, query = {}) => listTutors(access, query);

// ─── get ──────────────────────────────────────────────────────────────────────
const getTutor = async (access, id) => {
  assertAllowed(access, PERMISSIONS.TUTOR_READ);
  const tutor = await loadScopedTutor(access, id);
  const [branchMap, linkedUser] = await Promise.all([
    loadBranchesForTutors(access, [tutor._id]),
    tutor.linkedUserId
      ? User.findOne({ _id: tutor.linkedUserId, instituteId: access.instituteId }).select('fullName email phone role status').lean()
      : null,
  ]);
  const branches = branchMap.get(String(tutor._id)) || [];
  return toTutorDTO(tutor, access, { branches, linkedUser });
};

const getTutorBranches = async (access, id) => {
  assertAllowed(access, PERMISSIONS.TUTOR_READ);
  const tutor = await loadScopedTutor(access, id);
  const branches = (await loadBranchesForTutors(access, [tutor._id])).get(String(tutor._id)) || [];
  return { branches };
};

// ─── create ────────────────────────────────────────────────────────────────────
/**
 * Create a tutor.   permission → validate → (branch-scoped callers: resolve + authorize their branches) → PLAN → code → ONE insert → verify →
 * event → (optional) assignments.
 *
 *   • `branchIds` is OPTIONAL for an institute-wide caller (an unplaced record, assigned later) but REQUIRED — and must resolve inside the
 *     caller's own branch grants — for a branch-scoped caller, because their own later reads are scoped to assigned tutors (tutor.policy.js);
 *     without this rule a branch administrator could create a tutor they could never see again.
 *   • the tutor code is the server's own (generated after every refusal that could still happen, so a refused request consumes no code);
 *   • the plan is checked BEFORE the write (a refusal consumes no code) and verified AFTER it (concurrent creations can all pass the pre-check;
 *     each writer counts again and removes its own record if the total is over the limit);
 *   • no account is created: a tutor record is not a login.
 */
const createTutor = async (access, body) => {
  assertAllowed(access, PERMISSIONS.TUTOR_CREATE); // role-level: 403 before anything is read
  const input = parse(createTutorSchema, body);

  if (!input.phone && !input.email) {
    throw AppError.badRequest('Validation failed. Please check the highlighted fields.', {
      code: 'VALIDATION_ERROR',
      errors: { phone: 'Provide a phone number or an email address.' },
    });
  }

  const requestedBranchIds = [...new Set((input.branchIds || []).map(String))];
  if (!access.isInstituteWide && requestedBranchIds.length === 0) {
    throw AppError.badRequest('Select at least one of your branches for this tutor.', {
      code: 'VALIDATION_ERROR',
      errors: { branchIds: 'Select at least one branch.' },
    });
  }

  // Resolve and authorize every requested branch BEFORE writing anything (a refusal here leaves nothing to roll back).
  const branches = [];
  for (const branchId of requestedBranchIds) {
    const branch = await loadScopedBranch(access, branchId); // 404 outside tenant/branch scope
    assertAllowed(access, PERMISSIONS.TUTOR_MANAGE_BRANCHES, branch); // the branch status gate
    branches.push(branch);
  }

  await assertTutorCapacity(access); // permission says WHO may create; the plan says whether there is room

  const now = clock.now();
  const doc = {
    instituteId: access.instituteId,
    createdBy: access.userId,
    updatedBy: access.userId,
    firstName: input.firstName,
    middleName: input.middleName || '',
    lastName: input.lastName || '',
    phone: input.phone || '',
    email: input.email || '',
    alternatePhone: input.alternatePhone || '',
    dateOfBirth: input.dateOfBirth || null,
    qualificationSummary: input.qualificationSummary || '',
    experienceYears: input.experienceYears ?? null,
    specialization: input.specialization || '',
    bio: input.bio || '',
    employmentType: input.employmentType || null,
    joiningDate: input.joiningDate || null,
    employmentEndDate: input.employmentEndDate || null,
    status: 'active',
  };

  // The code is issued only now, after every refusal that could still happen. If the unique index says it is taken, take the next one.
  let created;
  for (let attempt = 1; !created; attempt += 1) {
    const tutorCode = await nextTutorCode(access.instituteId, now);
    try {
      created = await Tutor.create({ ...doc, tutorCode });
    } catch (err) {
      if (isTutorCodeConflict(err) && attempt < MAX_ATTEMPTS) continue;
      throw mapWriteError(err);
    }
  }

  // Verify the plan AFTER the write: concurrent creations can all pass the pre-check; the last writer sees every survivor.
  await enforceTutorLimitAfterWrite(access, () => Tutor.deleteOne({ _id: created._id }).byTenant(access.instituteId));

  const tutor = created.toObject();
  await recordTutorEvent(access, tutor, { type: 'TUTOR_CREATED' });

  const branchRefs = [];
  for (const branch of branches) {
    try {
      await TutorBranchAssignment.create({ instituteId: access.instituteId, tutorId: tutor._id, branchId: branch._id, assignedAt: now, assignedBy: access.userId });
      await recordTutorEvent(access, tutor, { type: 'TUTOR_BRANCH_ASSIGNED', branchId: branch._id });
      branchRefs.push({ id: String(branch._id), name: branch.name, code: branch.code, status: branch.status });
    } catch (err) {
      if (!(err && err.code === 11000)) throw err; // a genuine duplicate on a fresh tutor id cannot happen; anything else is a real failure
    }
  }

  return toTutorDTO(tutor, access, { branches: branchRefs });
};

// ─── update ───────────────────────────────────────────────────────────────────
const changedFieldNames = (tutor, input) => {
  const names = [];
  for (const [key, value] of Object.entries(input)) {
    if (value === undefined) continue;
    if (key === 'dateOfBirth' || key === 'joiningDate' || key === 'employmentEndDate') {
      const before = tutor[key] ? new Date(tutor[key]).getTime() : null;
      const after = value ? new Date(value).getTime() : null;
      if (before !== after) names.push(key);
    } else if ((tutor[key] ?? (typeof value === 'number' ? null : '')) !== value) {
      names.push(key);
    }
  }
  return names;
};

const updateTutor = async (access, id, body) => {
  assertAllowed(access, PERMISSIONS.TUTOR_UPDATE); // a role that may never update → 403 before anything else
  const tutor = await loadScopedTutor(access, id);
  assertNotArchived(tutor);
  const input = parse(updateTutorSchema, body);

  // Personal / internal details are read AND changed only with tutor.view_sensitive_fields.
  const touchesSensitive = SENSITIVE_FIELDS.some((f) => input[f] !== undefined);
  if (touchesSensitive && !canSeeSensitive(access)) throw AppError.forbidden('You do not have permission to change personal details.');

  const merged = { ...tutor, ...input };
  if (!merged.phone && !merged.email) {
    throw AppError.badRequest('Validation failed. Please check the highlighted fields.', {
      code: 'VALIDATION_ERROR',
      errors: { phone: 'Provide a phone number or an email address.' },
    });
  }
  if (merged.employmentEndDate && merged.joiningDate && new Date(merged.employmentEndDate) < new Date(merged.joiningDate)) {
    throw AppError.badRequest('Validation failed. Please check the highlighted fields.', {
      code: 'VALIDATION_ERROR',
      errors: { employmentEndDate: 'Employment end date cannot be before the joining date.' },
    });
  }

  const changed = changedFieldNames(tutor, input);
  if (changed.length === 0) {
    const branches = (await loadBranchesForTutors(access, [tutor._id])).get(String(tutor._id)) || [];
    return toTutorDTO(tutor, access, { branches }); // nothing to change: no write, no event, no new updatedAt
  }

  const $set = { ...input, searchTerms: searchTermsFor(merged), updatedBy: access.userId };

  let updated;
  try {
    updated = await Tutor.findOneAndUpdate({ _id: tutor._id, archivedAt: null }, { $set }, { new: true, runValidators: true })
      .byTenant(access.instituteId)
      .lean();
  } catch (err) {
    throw mapWriteError(err);
  }
  if (!updated) throw staleError();

  await recordTutorEvent(access, updated, { type: 'TUTOR_UPDATED', fields: changed });
  const branches = (await loadBranchesForTutors(access, [updated._id])).get(String(updated._id)) || [];
  return toTutorDTO(updated, access, { branches });
};

// ─── expertise ──────────────────────────────────────────────────────────────────
const updateTutorExpertise = async (access, id, body) => {
  assertAllowed(access, PERMISSIONS.TUTOR_UPDATE);
  const tutor = await loadScopedTutor(access, id);
  assertNotArchived(tutor);
  const input = parse(expertiseSchema, body);

  const updated = await Tutor.findOneAndUpdate(
    { _id: tutor._id, archivedAt: null },
    { $set: { expertiseSubjects: input.expertiseSubjects, updatedBy: access.userId } },
    { new: true, runValidators: true }
  ).byTenant(access.instituteId).lean();
  if (!updated) throw staleError();

  await recordTutorEvent(access, updated, { type: 'TUTOR_UPDATED', fields: ['expertiseSubjects'] });
  const branches = (await loadBranchesForTutors(access, [updated._id])).get(String(updated._id)) || [];
  return toTutorDTO(updated, access, { branches });
};

// ─── status ───────────────────────────────────────────────────────────────────
/**
 * Change a tutor's status among active / inactive / suspended, or REINSTATE from archived. A direct target of `archived` is refused here —
 * archiving is its own permission and endpoint (archiveTutor). Reinstating consumes a plan seat again, so it is capacity-checked before and
 * verified after the write.
 */
const updateTutorStatus = async (access, id, body) => {
  assertAllowed(access, PERMISSIONS.TUTOR_MANAGE_STATUS);
  const tutor = await loadScopedTutor(access, id);
  const input = parse(changeStatusSchema, body);

  if (input.status === 'archived') {
    throw AppError.conflict('Use the archive action to retire a tutor.', { code: 'USE_ARCHIVE_ACTION' });
  }

  const from = tutor.status;
  const to = input.status;
  if (!canTransition(from, to)) {
    throw AppError.conflict(`A ${from} tutor cannot be changed to ${to}.`, { code: 'INVALID_TRANSITION' });
  }

  const reinstating = isReinstatement(from, to);
  if (reinstating) await assertTutorCapacity(access);

  const reason = input.reason || '';
  const $set = { status: to, updatedBy: access.userId };
  if (reinstating) { $set.archivedAt = null; $set.archivedBy = null; }

  const updated = await Tutor.findOneAndUpdate({ _id: tutor._id, status: from }, { $set }, { new: true, runValidators: true })
    .byTenant(access.instituteId)
    .lean();
  if (!updated) throw staleError();

  if (reinstating) {
    await enforceTutorLimitAfterWrite(access, () =>
      Tutor.updateOne({ _id: tutor._id }, { $set: { status: from, archivedAt: tutor.archivedAt, archivedBy: tutor.archivedBy } }).byTenant(access.instituteId)
    );
  }

  await recordTutorEvent(access, updated, { type: 'TUTOR_STATUS_CHANGED', fromStatus: from, toStatus: to, reason });
  const branches = (await loadBranchesForTutors(access, [updated._id])).get(String(updated._id)) || [];
  return toTutorDTO(updated, access, { branches });
};

// ─── archive ──────────────────────────────────────────────────────────────────
/**
 * Archive a tutor: hidden from the default list, read-only, never counted against the plan. Nothing is deleted.
 */
const archiveTutor = async (access, id, body) => {
  assertAllowed(access, PERMISSIONS.TUTOR_ARCHIVE);
  const tutor = await loadScopedTutor(access, id);
  assertNotArchived(tutor);
  const input = parse(archiveSchema, body);

  const updated = await Tutor.findOneAndUpdate(
    { _id: tutor._id, status: tutor.status, archivedAt: null },
    { $set: { status: 'archived', archivedAt: clock.now(), archivedBy: access.userId, updatedBy: access.userId } },
    { new: true, runValidators: true }
  ).byTenant(access.instituteId).lean();
  if (!updated) throw staleError();

  await recordTutorEvent(access, updated, { type: 'TUTOR_ARCHIVED', fromStatus: tutor.status, toStatus: 'archived', reason: input.reason || '' });
  const branches = (await loadBranchesForTutors(access, [updated._id])).get(String(updated._id)) || [];
  return toTutorDTO(updated, access, { branches });
};

// ─── branch associations ───────────────────────────────────────────────────────
/**
 * Assign a tutor to a branch. The tutor must already be visible to the caller (scope); the TARGET branch is resolved and authorized
 * independently (tenant + branch scope + status gate) — a branch outside the caller's own grant is a 404, never a way to reach into another
 * branch they do not administer.
 */
const assignTutorToBranch = async (access, tutorId, body) => {
  assertAllowed(access, PERMISSIONS.TUTOR_MANAGE_BRANCHES);
  const tutor = await loadScopedTutor(access, tutorId);
  assertNotArchived(tutor);
  const { branchId } = parse(branchAssignSchema, body);
  const branch = await loadScopedBranch(access, branchId);
  assertAllowed(access, PERMISSIONS.TUTOR_MANAGE_BRANCHES, branch);

  const now = clock.now();
  try {
    await TutorBranchAssignment.create({ instituteId: access.instituteId, tutorId: tutor._id, branchId: branch._id, assignedAt: now, assignedBy: access.userId });
  } catch (err) {
    if (err && err.code === 11000) {
      throw AppError.conflict('This tutor is already assigned to this branch.', { code: 'ALREADY_ASSIGNED' });
    }
    throw err;
  }
  await recordTutorEvent(access, tutor, { type: 'TUTOR_BRANCH_ASSIGNED', branchId: branch._id });

  const branches = (await loadBranchesForTutors(access, [tutor._id])).get(String(tutor._id)) || [];
  return { branches };
};

const removeTutorFromBranch = async (access, tutorId, branchId) => {
  assertAllowed(access, PERMISSIONS.TUTOR_MANAGE_BRANCHES);
  const tutor = await loadScopedTutor(access, tutorId);
  const branch = await loadScopedBranch(access, branchId);
  assertAllowed(access, PERMISSIONS.TUTOR_MANAGE_BRANCHES, branch);

  const result = await TutorBranchAssignment.deleteOne({ tutorId: tutor._id, branchId: branch._id }).byTenant(access.instituteId);
  if (result.deletedCount === 0) throw AppError.notFound('Assignment not found.');
  await recordTutorEvent(access, tutor, { type: 'TUTOR_BRANCH_REMOVED', branchId: branch._id });

  const branches = (await loadBranchesForTutors(access, [tutor._id])).get(String(tutor._id)) || [];
  return { branches };
};

// ─── account linking ──────────────────────────────────────────────────────────
const linkTutorAccount = async (access, id, body = {}) => {
  assertAllowed(access, PERMISSIONS.TUTOR_MANAGE_ACCOUNT_LINK);
  const tutor = await loadScopedTutor(access, id);
  assertNotArchived(tutor);
  if (tutor.status !== 'active') {
    throw AppError.conflict('Only an active tutor record can be linked to a user account.', { code: 'TUTOR_NOT_ACTIVE' });
  }
  if (tutor.linkedUserId) {
    throw AppError.conflict('This tutor record already has a linked user account. Unlink it first.', {
      code: 'TUTOR_ALREADY_LINKED',
    });
  }

  const input = parseLinkTutorAccount(body);
  let targetUser = null;
  let provisionedId = null;

  if (input.userId !== undefined) {
    const existingUser = await User.findOne({ _id: input.userId, instituteId: access.instituteId })
      .select('fullName email phone role status')
      .lean();
    if (!existingUser) {
      throw AppError.notFound('User account not found.');
    }
    if (existingUser.role !== ROLES.TEACHER) {
      throw AppError.badRequest('Only a user account with role "teacher" can be linked to a tutor profile.', {
        code: 'INVALID_ACCOUNT_ROLE',
      });
    }
    if (existingUser.status !== STATUS.ACTIVE) {
      throw AppError.conflict('Only an active user account can be linked to a tutor profile.', {
        code: 'USER_NOT_ACTIVE',
      });
    }
    const alreadyLinked = await Tutor.exists({ linkedUserId: existingUser._id }).byTenant(access.instituteId);
    if (alreadyLinked) {
      throw AppError.conflict('That user account is already linked to another tutor record.', {
        code: 'ACCOUNT_ALREADY_LINKED',
      });
    }
    targetUser = existingUser;
  } else {
    const derivedName = [tutor.firstName, tutor.middleName, tutor.lastName].filter(Boolean).join(' ').trim();
    const fallbackName = derivedName.length >= 2 ? derivedName : `${derivedName || 'Tutor'} Faculty`;
    const createdUser = await userService.provisionInstituteUser(access, {
      fullName: input.fullName || fallbackName,
      email: input.email,
      password: input.password,
      role: ROLES.TEACHER,
      phone: input.phone ?? '',
      preferredLanguage: input.preferredLanguage || 'en',
    });
    targetUser = {
      _id: createdUser.id,
      fullName: createdUser.fullName,
      email: createdUser.email,
      phone: createdUser.phone,
      role: createdUser.role,
      status: createdUser.status,
    };
    provisionedId = createdUser.id;
  }

  let updated;
  try {
    updated = await Tutor.findOneAndUpdate(
      { _id: tutor._id, archivedAt: null, linkedUserId: null },
      {
        $set: {
          linkedUserId: targetUser._id,
          linkedAt: clock.now(),
          linkedBy: access.userId,
          updatedBy: access.userId,
        },
      },
      { new: true, runValidators: true }
    )
      .byTenant(access.instituteId)
      .lean();
  } catch (err) {
    if (provisionedId) {
      await User.deleteOne({ _id: provisionedId, instituteId: access.instituteId }).catch(() => {});
    }
    throw mapWriteError(err);
  }

  if (!updated) {
    if (provisionedId) {
      await User.deleteOne({ _id: provisionedId, instituteId: access.instituteId }).catch(() => {});
    }
    throw staleError();
  }

  await recordTutorEvent(access, updated, { type: 'TUTOR_ACCOUNT_LINKED', fields: ['linkedUserId'] });
  const branches = (await loadBranchesForTutors(access, [updated._id])).get(String(updated._id)) || [];
  return toTutorDTO(updated, access, { branches, linkedUser: targetUser });
};

const unlinkTutorAccount = async (access, id, body = {}) => {
  assertAllowed(access, PERMISSIONS.TUTOR_MANAGE_ACCOUNT_LINK);
  const tutor = await loadScopedTutor(access, id);
  assertNotArchived(tutor);
  const input = parse(unlinkTutorAccountSchema, body);

  if (!tutor.linkedUserId) {
    throw AppError.conflict('This tutor record does not have a linked user account.', {
      code: 'TUTOR_NOT_LINKED',
    });
  }

  const updated = await Tutor.findOneAndUpdate(
    { _id: tutor._id, archivedAt: null, linkedUserId: tutor.linkedUserId },
    {
      $set: {
        linkedUserId: null,
        linkedAt: null,
        linkedBy: null,
        updatedBy: access.userId,
      },
    },
    { new: true, runValidators: true }
  )
    .byTenant(access.instituteId)
    .lean();
  if (!updated) throw staleError();

  await recordTutorEvent(access, updated, { type: 'TUTOR_ACCOUNT_UNLINKED', reason: input.reason || '' });
  const branches = (await loadBranchesForTutors(access, [updated._id])).get(String(updated._id)) || [];
  return toTutorDTO(updated, access, { branches, linkedUser: null });
};

module.exports = {
  listTutors, searchTutors, getTutor, getTutorBranches, createTutor, updateTutor, updateTutorExpertise,
  updateTutorStatus, archiveTutor, assignTutorToBranch, removeTutorFromBranch, linkTutorAccount, unlinkTutorAccount,
};
