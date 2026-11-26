// server/src/services/academicSession.service.js
// Academic Session business logic.  Route → Controller → Service → Model → MongoDB
//
// EVERY exported function takes the AccessContext first and authorizes before touching data, in the same
// order Module 09 documents (see student.service.js):
//   1. the role holds the permission at all                       (403)
//   2. the session exists inside the caller's tenant (+ branch) scope  (404 otherwise — existence is never confirmed)
//   3. the permission on that session's branch and its status       (403 with a reason code, branch-scoped sessions only)
//   4. the record is not archived                                   (409)
//   5. input validation                                             (400)
//   6. the business rule (dates, status transition, current-session invariant)
//   7. the write, with the relevant field pinned in the filter       (409 on a duplicate or a concurrent change)
//   8. the audit event
//
// A session's institute comes from the session, never from the request; sessionCode and branchId are
// immutable once set.

const AcademicSession = require('../models/AcademicSession');
const Branch = require('../models/Branch');
const AppError = require('../utils/AppError');
const clock = require('../subscription/clock');
const { PERMISSIONS } = require('../authorization/permissions');
const { SESSION_STATUS } = AcademicSession;
const { loadScopedBranch } = require('./branch.policy');
const { canTransition, leavesActive } = require('../academicSession/lifecycle');
const { recordSessionEvent } = require('../academicSession/events');
const { toSessionDTO, toSessionListItem } = require('./academicSession.dto');
const {
  sessionScopeFilter, loadScopedSession, assertAllowed, assertNotArchived, mapWriteError, isCurrentConflict,
} = require('./academicSession.policy');
const {
  parse, createSessionSchema, updateSessionSchema, changeStatusSchema, archiveSchema, listQuerySchema,
} = require('../validators/academicSession.validator');

const SORTS = {
  startDate:       { startDate: 1 },
  '-startDate':    { startDate: -1 },
  name:            { name: 1 },
  '-name':         { name: -1 },
  sessionCode:     { sessionCode: 1 },
  '-sessionCode':  { sessionCode: -1 },
};

const CURRENT_SWITCH_ATTEMPTS = 3;

const staleError = () => AppError.conflict('This session was changed by someone else. Reload and try again.', { code: 'STALE_SESSION' });

/** The branches referenced by one page of sessions (at most 50 ids): name and code for the rows. */
const loadBranchMap = async (access, sessions) => {
  const ids = [...new Set(sessions.filter((s) => s.branchId).map((s) => String(s.branchId)))];
  if (ids.length === 0) return new Map();
  const rows = await Branch.find({ _id: { $in: ids } }).byTenant(access.instituteId).select('name code status').limit(50).lean();
  return new Map(rows.map((b) => [String(b._id), b]));
};

// ─── list ─────────────────────────────────────────────────────────────────────
const listSessions = async (access, query = {}) => {
  assertAllowed(access, PERMISSIONS.SESSION_READ);
  const { status, branch, current, search, sort, page, limit } = parse(listQuerySchema, query);

  // The scope filter comes first and cannot be widened by anything below: a branch the caller may not see
  // is a 404 (via loadScopedBranch below), not an empty list.
  const and = [sessionScopeFilter(access), { archivedAt: null }];
  if (status) and.push({ status });
  if (current !== undefined) and.push({ isCurrent: current === 'true' });
  if (search) and.push({ $or: [{ name: { $regex: search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), $options: 'i' } }, { sessionCode: { $regex: search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), $options: 'i' } }] });
  if (branch) {
    await loadScopedBranch(access, branch);
    and.push({ branchId: branch });
  }
  const filter = { $and: and };

  const [sessions, total] = await Promise.all([
    AcademicSession.find(filter).byTenant(access.instituteId).sort({ ...SORTS[sort], _id: 1 }).skip((page - 1) * limit).limit(limit).lean(),
    AcademicSession.countDocuments(filter).byTenant(access.instituteId),
  ]);
  const branches = await loadBranchMap(access, sessions);

  return {
    sessions: sessions.map((s) => toSessionListItem(s, access, s.branchId ? branches.get(String(s.branchId)) || null : null)),
    pagination: { total, page, limit, pages: Math.max(1, Math.ceil(total / limit)) },
  };
};

// ─── get ──────────────────────────────────────────────────────────────────────
const getSession = async (access, id) => {
  assertAllowed(access, PERMISSIONS.SESSION_READ);
  const { session, branch } = await loadScopedSession(access, id);
  assertAllowed(access, PERMISSIONS.SESSION_READ, branch);
  return toSessionDTO(session, access, branch);
};

// ─── create ───────────────────────────────────────────────────────────────────
/**
 * Create a session.   permission → validate → branch (in the caller's scope, when given) → permission on
 * that branch → ONE insert → event
 *
 *   • the institute comes from the session; a given branchId is only a claim, resolved with loadScopedBranch
 *     (404 outside the caller's tenant or branch scope, the same answer as a missing branch);
 *   • status is always `upcoming` and isCurrent always `false` — neither is accepted from the request;
 *   • sessionCode is unique per institute forever (even once archived — see DATA_MODEL.md §3): the unique
 *     index answers 409 for a duplicate, even for simultaneous requests.
 */
const createSession = async (access, body) => {
  assertAllowed(access, PERMISSIONS.SESSION_CREATE); // role-level: 403 before anything is read
  const input = parse(createSessionSchema, body);

  let branch = null;
  if (input.branchId) {
    branch = await loadScopedBranch(access, input.branchId); // 404 outside the caller's tenant / branch scope
  }
  assertAllowed(access, PERMISSIONS.SESSION_CREATE, branch); // branch status gate, only when branch-scoped

  const doc = {
    instituteId: access.instituteId,
    branchId: branch ? branch._id : null,
    createdBy: access.userId,
    updatedBy: access.userId,
    name: input.name,
    sessionCode: input.sessionCode,
    description: input.description || '',
    startDate: input.startDate,
    endDate: input.endDate,
    status: SESSION_STATUS.UPCOMING,
    isCurrent: false,
  };

  let created;
  try {
    created = await AcademicSession.create(doc);
  } catch (err) {
    throw mapWriteError(err);
  }

  const session = created.toObject();
  await recordSessionEvent(access, session, { type: 'SESSION_CREATED' });
  return toSessionDTO(session, access, branch);
};

// ─── update ───────────────────────────────────────────────────────────────────
/** The names of the fields whose value would actually change (no-op edits write nothing and record nothing). */
const changedFieldNames = (session, input) => {
  const names = [];
  for (const [key, value] of Object.entries(input)) {
    if (value === undefined) continue;
    if (key === 'startDate' || key === 'endDate') {
      if (new Date(session[key]).toISOString() !== new Date(value).toISOString()) names.push(key);
    } else if ((session[key] || '') !== value) {
      names.push(key);
    }
  }
  return names;
};

const updateSession = async (access, id, body) => {
  assertAllowed(access, PERMISSIONS.SESSION_UPDATE); // a role that may never update → 403 before anything else
  const { session, branch } = await loadScopedSession(access, id);
  assertAllowed(access, PERMISSIONS.SESSION_UPDATE, branch);
  assertNotArchived(session);
  const input = parse(updateSessionSchema, body);

  const nextStart = input.startDate !== undefined ? input.startDate : session.startDate;
  const nextEnd = input.endDate !== undefined ? input.endDate : session.endDate;
  if (new Date(nextEnd) < new Date(nextStart)) {
    throw AppError.badRequest('Validation failed. Please check the highlighted fields.', {
      code: 'VALIDATION_ERROR',
      errors: { endDate: 'End date cannot be before the start date.' },
    });
  }

  const changed = changedFieldNames(session, input);
  if (changed.length === 0) return toSessionDTO(session, access, branch); // nothing to change: no write, no event

  const $set = { ...input, updatedBy: access.userId };

  let updated;
  try {
    // archivedAt: null in the filter — an archive that landed in the meantime makes this match nothing.
    updated = await AcademicSession.findOneAndUpdate({ _id: session._id, archivedAt: null }, { $set }, { new: true, runValidators: true })
      .byTenant(access.instituteId)
      .lean();
  } catch (err) {
    throw mapWriteError(err);
  }
  if (!updated) throw staleError();

  await recordSessionEvent(access, updated, { type: 'SESSION_UPDATED', fields: changed });
  return toSessionDTO(updated, access, branch);
};

// ─── status ───────────────────────────────────────────────────────────────────
/**
 * Change a session's status through the lifecycle (academicSession/lifecycle.js). Any transition AWAY from
 * `active` also clears `isCurrent` in the SAME write — the two can never disagree (an archived or
 * completed session can never be left "current" even for an instant).
 */
const changeSessionStatus = async (access, id, body) => {
  assertAllowed(access, PERMISSIONS.SESSION_MANAGE_STATUS);
  const { session, branch } = await loadScopedSession(access, id);
  assertAllowed(access, PERMISSIONS.SESSION_MANAGE_STATUS, branch);
  assertNotArchived(session);
  const input = parse(changeStatusSchema, body);

  const from = session.status;
  const to = input.status;
  if (!canTransition(from, to)) {
    throw AppError.conflict(`A ${from} session cannot be changed to ${to}.`, { code: 'INVALID_TRANSITION' });
  }

  const $set = { status: to, updatedBy: access.userId };
  if (leavesActive(from)) $set.isCurrent = false;
  if (to === SESSION_STATUS.ARCHIVED) {
    $set.archivedAt = clock.now();
    $set.archivedBy = access.userId;
  }

  // The status in the filter pins the one we validated against: a concurrent change makes this match nothing.
  const updated = await AcademicSession.findOneAndUpdate({ _id: session._id, status: from, archivedAt: null }, { $set }, { new: true, runValidators: true })
    .byTenant(access.instituteId)
    .lean();
  if (!updated) throw staleError();

  await recordSessionEvent(access, updated, { type: 'SESSION_STATUS_CHANGED', fromStatus: from, toStatus: to, reason: input.reason || '' });
  if (to === SESSION_STATUS.ARCHIVED) {
    await recordSessionEvent(access, updated, { type: 'SESSION_ARCHIVED', reason: input.reason || '' });
  }
  return toSessionDTO(updated, access, branch);
};

// ─── current-session switching (section 4D) ────────────────────────────────────
/**
 * Make `id` the institute's current session. At most one current session may exist per institute — the
 * invariant that matters is enforced at the DATABASE level by a partial unique index on
 * {instituteId, isCurrent: true} (AcademicSession.js), because MongoDB here runs WITHOUT multi-document
 * transactions (standalone, same constraint the Student model documents for its own atomic writes).
 *
 * The switch is therefore two non-transactional steps that the unique index makes SAFE under concurrency,
 * not atomic in the ACID sense:
 *   1. unset isCurrent on every OTHER session of the institute (idempotent; a no-op if none was current)
 *   2. set isCurrent on the target
 * If two switches race, step 2 of the loser conflicts with the unique index (E11000) because the winner's
 * step 2 already landed — the loser gets a clean 409 (CURRENT_SESSION_CONFLICT) and nothing is corrupted;
 * it never silently creates two "current" sessions. A caller who gets the 409 may simply retry (the
 * controller does not auto-retry: a retry is a new, deliberate request). See DATA_MODEL.md §4 and the
 * concurrency test in tests/integration/academicSession.service.test.js.
 */
const switchCurrentSession = async (access, id) => {
  assertAllowed(access, PERMISSIONS.SESSION_SET_CURRENT);
  const { session, branch } = await loadScopedSession(access, id);
  assertAllowed(access, PERMISSIONS.SESSION_SET_CURRENT, branch);
  assertNotArchived(session);

  if (session.status !== SESSION_STATUS.ACTIVE) {
    throw AppError.conflict('Only an active session can be made current.', { code: 'NOT_ACTIVE' });
  }
  if (session.isCurrent) return toSessionDTO(session, access, branch); // already current: no-op, no event

  let updated = null;
  let lastErr = null;
  for (let attempt = 1; attempt <= CURRENT_SWITCH_ATTEMPTS && !updated; attempt += 1) {
    try {
      await AcademicSession.updateMany({ isCurrent: true, _id: { $ne: session._id } }, { $set: { isCurrent: false } }).byTenant(access.instituteId);
      updated = await AcademicSession.findOneAndUpdate(
        { _id: session._id, archivedAt: null, status: SESSION_STATUS.ACTIVE },
        { $set: { isCurrent: true, updatedBy: access.userId } },
        { new: true, runValidators: true }
      )
        .byTenant(access.instituteId)
        .lean();
    } catch (err) {
      lastErr = err;
      if (!isCurrentConflict(err)) throw mapWriteError(err);
      // someone else's switch is landing right now — the unique index refused us; try once more
    }
  }
  if (!updated) throw mapWriteError(lastErr) || staleError();

  await recordSessionEvent(access, updated, { type: 'SESSION_SET_CURRENT' });
  return toSessionDTO(updated, access, branch);
};

// ─── archive ──────────────────────────────────────────────────────────────────
/**
 * Archive any non-archived session (upcoming, active or completed). Nothing is deleted — the document,
 * its dates, its code and its audit trail survive forever (historical integrity, DATA_MODEL.md §5). An
 * active, current session is both archived AND de-flagged current in the same write.
 */
const archiveSession = async (access, id, body) => {
  assertAllowed(access, PERMISSIONS.SESSION_ARCHIVE);
  const { session, branch } = await loadScopedSession(access, id);
  assertAllowed(access, PERMISSIONS.SESSION_ARCHIVE, branch);
  assertNotArchived(session);
  const input = parse(archiveSchema, body);

  const updated = await AcademicSession.findOneAndUpdate(
    { _id: session._id, status: session.status, archivedAt: null },
    { $set: { status: SESSION_STATUS.ARCHIVED, isCurrent: false, archivedAt: clock.now(), archivedBy: access.userId, updatedBy: access.userId } },
    { new: true, runValidators: true }
  )
    .byTenant(access.instituteId)
    .lean();
  if (!updated) throw staleError();

  await recordSessionEvent(access, updated, { type: 'SESSION_ARCHIVED', fromStatus: session.status, toStatus: SESSION_STATUS.ARCHIVED, reason: input.reason || '' });
  return toSessionDTO(updated, access, branch);
};

module.exports = { listSessions, getSession, createSession, updateSession, changeSessionStatus, switchCurrentSession, archiveSession };
