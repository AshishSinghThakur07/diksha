// server/src/services/parent.service.js
// Parent business logic. Route → Controller → Service → Model → MongoDB. Same order of checks as
// server/src/services/student.service.js:
//   1. the role holds the permission at all                       (403)
//   2. the parent exists inside the caller's tenant scope          (404 otherwise — existence is never confirmed)
//   3. the record is not archived                                  (409)
//   4. input validation                                            (400)
//   5. the write, with the archived-state pinned in the filter     (409 on a concurrent change)
//   6. the audit event
//
// A parent's institute comes from the session, never from the request. A parent has no branch (see
// docs/modules/module-10/ARCHITECTURE.md) — unlike Student, there is no branch-status gate here.

const Parent = require('../models/Parent');
const AppError = require('../utils/AppError');
const clock = require('../subscription/clock');
const { PERMISSIONS } = require('../authorization/permissions');
const { searchTermsFor, dedupeKeyFor } = require('../parent/derive');
const { searchTokens } = require('../student/derive');
const { recordParentEvent } = require('../parent/events');
const { toParentDTO, toParentListItem, canSeeSensitive } = require('./parent.dto');
const { loadScopedParent, assertAllowed, assertNotArchived } = require('./parent.policy');
const { parse, SENSITIVE_FIELDS, createParentSchema, updateParentSchema, archiveParentSchema, listParentsQuerySchema } = require('../validators/parent.validator');

const SORTS = {
  name:  { lastName: 1, firstName: 1 },
  '-name': { lastName: -1, firstName: -1 },
};

const staleError = () => AppError.conflict('This parent was changed by someone else. Reload and try again.', { code: 'STALE_PARENT' });

// ─── create ───────────────────────────────────────────────────────────────────
const createParent = async (access, body) => {
  assertAllowed(access, PERMISSIONS.PARENT_CREATE);
  const input = parse(createParentSchema, body);

  const parent = await Parent.create({
    instituteId: access.instituteId,
    ...input,
    createdBy: access.userId,
  });

  await recordParentEvent(access, { parentId: parent._id }, { type: 'PARENT_CREATED' });
  return toParentDTO(parent.toObject(), access);
};

// ─── list / search ────────────────────────────────────────────────────────────
const listParents = async (access, query = {}) => {
  assertAllowed(access, PERMISSIONS.PARENT_READ);
  const { status, search, sort, page, limit } = parse(listParentsQuerySchema, query);

  const and = [];
  and.push(status ? { status } : { status: { $ne: 'archived' } });
  const tokens = search ? searchTokens(search) : [];
  for (const token of tokens) {
    // each search word must prefix-match SOME term of the record (name words, normalized phone) — AND across words
    and.push({ searchTerms: { $elemMatch: { $regex: `^${token.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}` } } });
  }
  const filter = and.length ? { $and: and } : {};

  const selectSearch = tokens.length ? '+searchTerms' : '';
  const [parents, total] = await Promise.all([
    Parent.find(filter).select(selectSearch).byTenant(access.instituteId).sort({ ...SORTS[sort], _id: 1 }).skip((page - 1) * limit).limit(limit).lean(),
    Parent.countDocuments(filter).byTenant(access.instituteId),
  ]);
  const sensitive = canSeeSensitive(access);

  return {
    parents: parents.map((p) => toParentListItem(p, { sensitive })),
    pagination: { total, page, limit, pages: Math.max(1, Math.ceil(total / limit)) },
  };
};

// ─── get ──────────────────────────────────────────────────────────────────────
const getParent = async (access, id) => {
  assertAllowed(access, PERMISSIONS.PARENT_READ);
  const parent = await loadScopedParent(access, id);
  return toParentDTO(parent, access);
};

// ─── update ───────────────────────────────────────────────────────────────────
const changedFieldNames = (parent, input) => Object.entries(input)
  .filter(([key, value]) => value !== undefined && (parent[key] || '') !== value)
  .map(([key]) => key);

const updateParent = async (access, id, body) => {
  assertAllowed(access, PERMISSIONS.PARENT_UPDATE);
  const parent = await loadScopedParent(access, id);
  assertNotArchived(parent);
  const input = parse(updateParentSchema, body);

  const touchesSensitive = SENSITIVE_FIELDS.some((f) => input[f] !== undefined);
  if (touchesSensitive && !canSeeSensitive(access)) throw AppError.forbidden('You do not have permission to change personal details.');

  const merged = { ...parent, ...input };
  if (!merged.phone && !merged.email) {
    throw AppError.badRequest('Validation failed. Please check the highlighted fields.', {
      code: 'VALIDATION_ERROR',
      errors: { phone: 'Provide a phone number or an email address.' },
    });
  }

  const changed = changedFieldNames(parent, input);
  if (changed.length === 0) return toParentDTO(parent, access);

  const $set = {
    ...input,
    searchTerms: searchTermsFor(merged),
    dedupeKey: dedupeKeyFor(merged),
    updatedBy: access.userId,
  };

  const updated = await Parent.findOneAndUpdate({ _id: parent._id, archivedAt: null }, { $set }, { new: true, runValidators: true })
    .byTenant(access.instituteId)
    .lean();
  if (!updated) throw staleError();

  await recordParentEvent(access, { parentId: updated._id }, { type: 'PARENT_UPDATED', fields: changed });
  return toParentDTO(updated, access);
};

// ─── archive ──────────────────────────────────────────────────────────────────
const archiveParent = async (access, id, body) => {
  assertAllowed(access, PERMISSIONS.PARENT_ARCHIVE);
  const parent = await loadScopedParent(access, id);
  assertNotArchived(parent);
  const input = parse(archiveParentSchema, body);

  const updated = await Parent.findOneAndUpdate(
    { _id: parent._id, archivedAt: null },
    { $set: { archivedAt: clock.now(), archivedBy: access.userId, updatedBy: access.userId, status: 'archived', dedupeKey: null } },
    { new: true, runValidators: true }
  )
    .byTenant(access.instituteId)
    .lean();
  if (!updated) throw staleError();

  await recordParentEvent(access, { parentId: updated._id }, { type: 'PARENT_ARCHIVED', reason: input.reason || '' });
  return toParentDTO(updated, access);
};

module.exports = { createParent, listParents, getParent, updateParent, archiveParent };
