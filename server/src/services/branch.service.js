// server/src/services/branch.service.js
// Branch business logic.  Route → Controller → Service → Model → MongoDB
//
// EVERY exported function takes the AccessContext first and authorizes before touching data.
// Controllers cannot skip a check because they never decide anything.
//
// Order of checks, chosen so nothing is revealed to a caller who may not know it:
//   1. permission held by the role at all          (403)
//   2. branch exists inside caller's tenant+scope  (404 otherwise — existence is never confirmed)
//   3. permission on that specific branch/status   (403 with a reason code)
//   4. input validation                            (400)
//   5. write                                       (409 on duplicates)

const Branch = require('../models/Branch');
const Institute = require('../models/Institute');
const { resolveEffectiveSettings } = require('../config/localization');
const AppError = require('../utils/AppError');
const { PERMISSIONS } = require('../authorization/permissions');
const { branchScopeFilter } = require('../authorization/accessContext');
const { assertCapacity, contextFor, getLimit, planLimitError } = require('../subscription/gating');
const { toBranchDTO } = require('./branch.dto');
const { loadScopedBranch, assertAllowed, mapWriteError, isHeadOfficeConflict } = require('./branch.policy');
const { LIFECYCLE_ACTIONS, canTransition } = require('./branch.lifecycle');
const { BRANCH_STATUS } = Branch;
const {
  parse,
  slugify,
  emptyBodySchema,
  updateSettingsSchema,
  createBranchSchema,
  updateBranchSchema,
  listQuerySchema,
} = require('../validators/branch.validator');

const SORTS = {
  name:        { name: 1 },
  '-name':     { name: -1 },
  code:        { code: 1 },
  '-code':     { code: -1 },
  createdAt:   { createdAt: 1 },
  '-createdAt':{ createdAt: -1 },
  status:      { status: 1, name: 1 },
  '-status':   { status: -1, name: 1 },
};

const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// ─── list ─────────────────────────────────────────────────────────────────────
const listBranches = async (access, query = {}) => {
  assertAllowed(access, PERMISSIONS.BRANCH_READ);
  const { search, status, sort, page, limit } = parse(listQuerySchema, query);

  const and = [branchScopeFilter(access)];
  if (status) and.push({ status });
  if (search) {
    const rx = new RegExp(escapeRegex(search), 'i');
    and.push({ $or: [{ name: rx }, { code: rx }, { slug: rx }, { 'address.city': rx }] });
  }
  const filter = { $and: and };

  const [branches, total] = await Promise.all([
    Branch.find(filter)
      .byTenant(access.instituteId)
      .sort({ ...SORTS[sort], _id: 1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    Branch.countDocuments(filter).byTenant(access.instituteId),
  ]);

  return {
    branches: branches.map((b) => toBranchDTO(b, access)),
    pagination: { total, page, limit, pages: Math.max(1, Math.ceil(total / limit)) },
  };
};

// ─── get ──────────────────────────────────────────────────────────────────────
const getBranch = async (access, id) => {
  assertAllowed(access, PERMISSIONS.BRANCH_READ);
  const branch = await loadScopedBranch(access, id);
  assertAllowed(access, PERMISSIONS.BRANCH_READ, branch);
  return toBranchDTO(branch, access);
};

// ─── create ───────────────────────────────────────────────────────────────────
const generateUniqueSlug = async (access, name) => {
  const base = slugify(name) || 'branch';
  for (let n = 1; n <= 50; n += 1) {
    const candidate = n === 1 ? base : `${base.slice(0, 80 - String(n).length - 1)}-${n}`;
    const taken = await Branch.exists({ slug: candidate }).byTenant(access.instituteId);
    if (!taken) return candidate;
  }
  throw AppError.conflict('Could not generate a unique slug. Please enter one manually.', {
    errors: { slug: 'Please choose a slug.' },
  });
};

/**
 * Verify the plan limit AFTER a write that added one non-archived branch.
 *
 * The pre-check (assertCapacity) is not atomic: concurrent requests can all pass it. So every writer counts again once its
 * own branch is stored and undoes it when the total is over the limit. The writer that stores LAST sees every survivor, so
 * the surviving set can never exceed the limit — even under a race. The price is that simultaneous writers may all back out
 * (a retry then succeeds); the limit is never exceeded.
 */
const enforceBranchLimitAfterWrite = async (access, rollback) => {
  const limit = getLimit(await contextFor(access), 'branches.max');
  if (limit === null) return;
  const count = await Branch.countDocuments({ status: { $ne: BRANCH_STATUS.ARCHIVED } }).byTenant(access.instituteId);
  if (count > limit) {
    await rollback();
    throw planLimitError('branches.max', limit, count - 1, 1);
  }
};

const flatten = (prefix, obj) =>
  Object.fromEntries(Object.entries(obj).map(([k, v]) => [`${prefix}.${k}`, v]));

const createBranch = async (access, body) => {
  assertAllowed(access, PERMISSIONS.BRANCH_CREATE);
  const input = parse(createBranchSchema, body);
  await assertCapacity(access, 'branches.max', 1); // permission says WHO may create; the plan says whether there is room

  const slug = input.slug || (await generateUniqueSlug(access, input.name));
  const existing = await Branch.exists({}).byTenant(access.instituteId);

  const doc = {
    // Tenant and ownership come from the authenticated caller — never from the request.
    instituteId: access.instituteId,
    createdBy: access.userId,
    updatedBy: access.userId,
    name: input.name,
    code: input.code,
    slug,
    description: input.description,
    phone: input.phone,
    email: input.email,
    contactPerson: input.contactPerson,
    address: input.address,
    // The first branch of an institute is its head office. Never accepted from the client.
    isHeadOffice: !existing,
  };

  let created;
  try {
    created = await Branch.create(doc);
  } catch (err) {
    if (doc.isHeadOffice && isHeadOfficeConflict(err)) {
      // Lost a race with a concurrent first-branch creation: retry as an ordinary branch.
      try {
        created = await Branch.create({ ...doc, isHeadOffice: false });
      } catch (retryErr) {
        throw mapWriteError(retryErr);
      }
    } else {
      throw mapWriteError(err);
    }
  }
  await enforceBranchLimitAfterWrite(access, () => Branch.deleteOne({ _id: created._id }).byTenant(access.instituteId));
  return toBranchDTO(created.toObject(), access);
};

// ─── update ───────────────────────────────────────────────────────────────────
const toUpdateOperation = (input, userId) => {
  const { address, contactPerson, ...scalars } = input;
  return {
    ...scalars,
    ...(address ? flatten('address', address) : {}),
    ...(contactPerson ? flatten('contactPerson', contactPerson) : {}),
    updatedBy: userId,
  };
};

const updateBranch = async (access, id, body) => {
  assertAllowed(access, PERMISSIONS.BRANCH_UPDATE); // role may never update → 403 before anything else
  const branch = await loadScopedBranch(access, id);
  assertAllowed(access, PERMISSIONS.BRANCH_UPDATE, branch);
  const input = parse(updateBranchSchema, body);

  let updated;
  try {
    // `status` in the filter: the status gate above was decided on THIS status; if the branch was
    // suspended/archived in the meantime the update matches nothing instead of slipping through.
    updated = await Branch.findOneAndUpdate(
      { _id: branch._id, status: branch.status },
      { $set: toUpdateOperation(input, access.userId) },
      { new: true, runValidators: true }
    )
      .byTenant(access.instituteId)
      .lean();
  } catch (err) {
    throw mapWriteError(err);
  }
  if (!updated) {
    throw AppError.conflict('This branch was changed by someone else. Reload and try again.', {
      code: 'STALE_BRANCH',
    });
  }
  return toBranchDTO(updated, access);
};

// ─── lifecycle ────────────────────────────────────────────────────────────────
/**
 * Activate / suspend / archive a branch.
 * @param {'activate'|'suspend'|'archive'} action
 */
const changeBranchStatus = async (access, action, id, body) => {
  const rule = LIFECYCLE_ACTIONS[action];
  if (!rule) throw AppError.badRequest('Unknown lifecycle action.');

  assertAllowed(access, rule.permission); // role may never perform this action → 403
  const branch = await loadScopedBranch(access, id);
  assertAllowed(access, rule.permission, branch);
  parse(emptyBodySchema, body); // the target state is implied by the action; nothing else is accepted

  if (!canTransition(action, branch.status)) {
    throw AppError.conflict(`A ${branch.status} branch cannot be ${rule.verb}.`, { code: 'INVALID_TRANSITION' });
  }

  // Restoring an archived branch makes it count against the plan again.
  if (action === 'activate' && branch.status === BRANCH_STATUS.ARCHIVED) await assertCapacity(access, 'branches.max', 1);

  // An institute must always keep at least one operational branch.
  if (branch.status === BRANCH_STATUS.ACTIVE) {
    const anotherActive = await Branch.exists({ _id: { $ne: branch._id }, status: BRANCH_STATUS.ACTIVE })
      .byTenant(access.instituteId);
    if (!anotherActive) {
      throw AppError.conflict(
        'This is the only active branch of your institute. Activate or create another branch first.',
        { code: 'LAST_ACTIVE_BRANCH' }
      );
    }
  }

  // The filter pins the status we validated against: a concurrent change makes this match nothing.
  const updated = await Branch.findOneAndUpdate(
    { _id: branch._id, status: branch.status },
    { $set: { status: rule.to, updatedBy: access.userId } },
    { new: true, runValidators: true }
  )
    .byTenant(access.instituteId)
    .lean();
  if (!updated) {
    throw AppError.conflict('This branch was changed by someone else. Reload and try again.', { code: 'STALE_BRANCH' });
  }
  if (action === 'activate' && branch.status === BRANCH_STATUS.ARCHIVED) {
    await enforceBranchLimitAfterWrite(access, () =>
      Branch.updateOne({ _id: branch._id }, { $set: { status: BRANCH_STATUS.ARCHIVED } }).byTenant(access.instituteId)
    );
  }
  return toBranchDTO(updated, access);
};

// ─── settings ─────────────────────────────────────────────────────────────────
const buildSettingsView = async (access, branch) => {
  const institute = await Institute.findById(access.instituteId).select('settings').lean();
  return resolveEffectiveSettings(institute && institute.settings, branch.settings);
};

const getBranchSettings = async (access, id) => {
  assertAllowed(access, PERMISSIONS.BRANCH_READ);
  const branch = await loadScopedBranch(access, id);
  assertAllowed(access, PERMISSIONS.BRANCH_READ, branch);
  return buildSettingsView(access, branch);
};

/**
 * Set / clear localization overrides. A value sets the override; null restores inheritance.
 * Keys not present in the request are left alone.
 */
const updateBranchSettings = async (access, id, body) => {
  assertAllowed(access, PERMISSIONS.BRANCH_MANAGE_SETTINGS);
  const branch = await loadScopedBranch(access, id);
  assertAllowed(access, PERMISSIONS.BRANCH_MANAGE_SETTINGS, branch);
  const input = parse(updateSettingsSchema, body);

  const $set = { updatedBy: access.userId };
  for (const [key, value] of Object.entries(input)) {
    if (value !== undefined) $set[`settings.${key}`] = value;
  }

  const updated = await Branch.findOneAndUpdate(
    { _id: branch._id, status: branch.status },
    { $set },
    { new: true, runValidators: true }
  )
    .byTenant(access.instituteId)
    .lean();
  if (!updated) {
    throw AppError.conflict('This branch was changed by someone else. Reload and try again.', { code: 'STALE_BRANCH' });
  }
  return buildSettingsView(access, updated);
};

module.exports = {
  getBranchSettings,
  updateBranchSettings,
  listBranches,
  getBranch,
  createBranch,
  updateBranch,
  changeBranchStatus,
};
