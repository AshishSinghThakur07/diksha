// server/src/services/academicSession.dto.js
// The only shape in which academic sessions leave the server.
//
// An explicit allow-list: audit ids (createdBy, updatedBy, archivedBy) and `__v` are never serialized.
// `sessionId` is the stable id other, later modules (Batch, Course/Subject, a verified Student) are meant
// to reference — see ARCHITECTURE.md §1. `permissions` tells the UI which actions to offer — a
// convenience, never a boundary.

const { decide } = require('../authorization/accessContext');
const { PERMISSIONS } = require('../authorization/permissions');
const { TERMINAL_STATUSES } = require('../models/AcademicSession');

const toBranchRef = (branch) => (branch ? { id: String(branch._id), name: branch.name, code: branch.code, status: branch.status } : null);

/**
 * @param {object} session  a lean AcademicSession document
 * @param {object} access   the caller's AccessContext
 * @param {object|null} branch  the session's branch (a lean Branch), when branch-scoped — null for an institute-wide session
 */
const toSessionDTO = (session, access, branch = null) => {
  const archived = !!session.archivedAt;
  const writable = !archived;
  const may = (permission) => writable && decide(access, permission, branch).allowed;

  return {
    id: String(session._id),
    sessionId: String(session._id),
    name: session.name,
    sessionCode: session.sessionCode,
    description: session.description || '',
    startDate: session.startDate,
    endDate: session.endDate,
    status: session.status,
    terminal: TERMINAL_STATUSES.includes(session.status),
    isCurrent: !!session.isCurrent,
    archived,
    archivedAt: session.archivedAt || null,
    branch: toBranchRef(branch),
    scope: branch ? 'branch' : 'institute',
    createdAt: session.createdAt,
    updatedAt: session.updatedAt,
    permissions: {
      update: may(PERMISSIONS.SESSION_UPDATE),
      manageStatus: may(PERMISSIONS.SESSION_MANAGE_STATUS),
      setCurrent: may(PERMISSIONS.SESSION_SET_CURRENT) && session.status === 'active' && !session.isCurrent,
      archive: may(PERMISSIONS.SESSION_ARCHIVE),
    },
  };
};

/** A list row: the same shape (sessions are small; there is no separate "sensitive" tier to strip). */
const toSessionListItem = (session, access, branch = null) => toSessionDTO(session, access, branch);

module.exports = { toSessionDTO, toSessionListItem };
