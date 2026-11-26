// server/src/services/batch.dto.js
// The only shapes in which batches leave the server. Audit ids (createdBy, updatedBy, archivedBy) and `__v` are never
// serialized. The roster entries carry only what the caller may already see of a student/tutor — this module never
// looks that up itself; the service resolves display names and passes them in, so a caller without
// student.view_sensitive_fields never has a name attached to a studentId by the batch API either.

const { decide } = require('../authorization/accessContext');
const { PERMISSIONS } = require('../authorization/permissions');

const toBranchRef = (branch) => (branch ? { id: String(branch._id), name: branch.name, code: branch.code, status: branch.status } : null);

/**
 * @param {object} batch   a lean Batch document
 * @param {object} access  the caller's AccessContext
 * @param {object|null} branch  the batch's branch (a lean Branch), for its name and for the permission hints
 * @param {{ students?: Map<string,object>, tutors?: Map<string,object> }} [refs]  id → { name } lookups for the rosters
 */
const toBatchDTO = (batch, access, branch, { students = new Map(), tutors = new Map() } = {}) => {
  const archived = !!batch.archivedAt;
  const writable = !!branch && !archived;
  const may = (permission) => writable && decide(access, permission, branch).allowed;

  return {
    id: String(batch._id),
    name: batch.name,
    batchCode: batch.batchCode,
    description: batch.description || '',
    status: batch.status,
    archived,
    archivedAt: batch.archivedAt || null,
    capacity: batch.capacity ?? null,
    startDate: batch.startDate || null,
    endDate: batch.endDate || null,
    branch: toBranchRef(branch),
    students: (batch.students || []).map((s) => ({
      id: String(s.studentId),
      name: (students.get(String(s.studentId)) || {}).name || null,
      enrolledAt: s.enrolledAt,
    })),
    tutors: (batch.tutors || []).map((t) => ({
      id: String(t.tutorId),
      name: (tutors.get(String(t.tutorId)) || {}).name || null,
      assignedAt: t.assignedAt,
    })),
    seatsUsed: (batch.students || []).length,
    seatsLeft: batch.capacity === null || batch.capacity === undefined ? null : Math.max(0, batch.capacity - (batch.students || []).length),
    createdAt: batch.createdAt,
    updatedAt: batch.updatedAt,
    permissions: {
      update: may(PERMISSIONS.BATCH_UPDATE),
      archive: may(PERMISSIONS.BATCH_ARCHIVE),
      manageStudents: may(PERMISSIONS.BATCH_MANAGE_STUDENTS),
      manageTutors: may(PERMISSIONS.BATCH_MANAGE_TUTORS),
    },
  };
};

/** A list row: identity, status, branch and roster counts — no roster contents. */
const toBatchListItem = (batch, branch) => ({
  id: String(batch._id),
  name: batch.name,
  batchCode: batch.batchCode,
  status: batch.status,
  archived: !!batch.archivedAt,
  capacity: batch.capacity ?? null,
  studentCount: (batch.students || []).length,
  tutorCount: (batch.tutors || []).length,
  startDate: batch.startDate || null,
  endDate: batch.endDate || null,
  branch: branch ? { id: String(branch._id), name: branch.name, code: branch.code } : null,
});

module.exports = { toBatchDTO, toBatchListItem };
