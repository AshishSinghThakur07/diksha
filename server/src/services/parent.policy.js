// server/src/services/parent.policy.js
// Shared guards for every parent operation: load a parent within the caller's tenant scope (a parent has no
// branch scope — see docs/modules/module-10/ARCHITECTURE.md), turn an authorization decision into the right
// HTTP error, map write errors, and resolve active linked parents for authenticated PARENT users.

const Parent = require('../models/Parent');
const User = require('../models/User');
const AppError = require('../utils/AppError');
const { STATUS, ROLES } = require('../utils/schema/baseSchema');
const { decide } = require('../authorization/accessContext');
const { parse, objectIdSchema } = require('../validators/parent.validator');

/**
 * Load a parent the caller is allowed to know about (same institute). A malformed id is a 400, a parent of
 * another institute is a 404 — never a 403, so ids cannot be probed.
 */
const loadScopedParent = async (access, id) => {
  parse(objectIdSchema, id);
  const parent = await Parent.findOne({ _id: id }).byTenant(access.instituteId).lean();
  if (!parent) throw AppError.notFound('Parent not found.');
  return parent;
};

/** Throw a 403 if `permission` is not allowed. A parent has no branch, so there is no scope/status gate here. */
const assertAllowed = (access, permission) => {
  const decision = decide(access, permission);
  if (!decision.allowed) throw AppError.forbidden();
};

/** Archived records are read-only. */
const assertNotArchived = (parent) => {
  if (parent.archivedAt) throw AppError.conflict('This parent record is archived and read-only.', { code: 'PARENT_ARCHIVED' });
};

/** Translate MongoDB duplicate-key errors into safe 409s without leaking raw index values. */
const mapWriteError = (err) => {
  if (err && err.code === 11000) {
    const pattern = err.keyPattern || {};
    if (pattern.linkedUserId !== undefined) {
      return AppError.conflict('That user account is already linked to another parent record.', {
        code: 'ACCOUNT_ALREADY_LINKED',
      });
    }
  }
  return err;
};

/**
 * Resolve the active Parent profile linked to the authenticated `access.userId` within `access.instituteId`.
 * Blocks portal readiness if the User account is inactive/not a parent, or the Parent profile is missing/archived/inactive.
 */
const resolveLinkedParentForUser = async (access) => {
  const user = await User.findOne({ _id: access.userId, instituteId: access.instituteId }).lean();
  if (!user || user.role !== ROLES.PARENT || user.status !== STATUS.ACTIVE) {
    throw AppError.forbidden('Your parent login account is inactive or lacks portal eligibility.', {
      code: 'PARENT_ACCOUNT_INACTIVE',
    });
  }

  const parent = await Parent.findOne({ linkedUserId: user._id }).byTenant(access.instituteId).lean();
  if (!parent) {
    throw AppError.forbidden('No parent profile is linked to this account yet.', {
      code: 'PARENT_NOT_LINKED',
    });
  }
  if (parent.archivedAt || parent.status !== 'active') {
    throw AppError.forbidden('This parent profile is archived or inactive and cannot access the portal.', {
      code: 'PARENT_ARCHIVED',
    });
  }

  return parent;
};

module.exports = {
  loadScopedParent,
  assertAllowed,
  assertNotArchived,
  mapWriteError,
  resolveLinkedParentForUser,
};
