// server/src/services/parent.policy.js
// Shared guards for every parent operation: load a parent within the caller's tenant scope (a parent has no
// branch scope — see docs/modules/module-10/ARCHITECTURE.md), turn an authorization decision into the right
// HTTP error.

const Parent = require('../models/Parent');
const AppError = require('../utils/AppError');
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

module.exports = { loadScopedParent, assertAllowed, assertNotArchived };
