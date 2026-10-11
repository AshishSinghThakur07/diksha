// server/src/services/student.dto.js
// The only shapes in which students leave the server.
//
// An explicit allow-list: derived fields (searchTerms, dedupeKey), audit ids (createdBy, updatedBy, archivedBy) and `__v` are never serialized, for
// any role. The SENSITIVE group (date of birth, gender, e-mail, phone, address) is included ONLY for a caller holding
// student.view_sensitive_fields — otherwise the keys are OMITTED, not blanked, so a missing key can never be mistaken for "empty".
// `permissions` tells the UI which actions to offer — a convenience, never a boundary.

const { decide } = require('../authorization/accessContext');
const { PERMISSIONS } = require('../authorization/permissions');
const { ENDED_STATUSES } = require('../models/Student');

const fullName = (s) => [s.firstName, s.middleName, s.lastName].filter(Boolean).join(' ');

/** Role-level: may this caller see the personal fields of the students they can open? */
const canSeeSensitive = (access) => decide(access, PERMISSIONS.STUDENT_VIEW_SENSITIVE).allowed;

const toBranchRef = (branch) => (branch ? { id: String(branch._id), name: branch.name, code: branch.code, status: branch.status } : null);

const sensitiveFields = (student) => ({
  dateOfBirth: student.dateOfBirth || null,
  gender: student.gender || null,
  email: student.email || '',
  phone: student.phone || '',
  address: {
    line1: (student.address && student.address.line1) || '',
    line2: (student.address && student.address.line2) || '',
    city: (student.address && student.address.city) || '',
    state: (student.address && student.address.state) || '',
    pincode: (student.address && student.address.pincode) || '',
    country: (student.address && student.address.country) || '',
  },
});

/**
 * @param {object} student  a lean Student document
 * @param {object} access   the caller's AccessContext
 * @param {object|null} branch  the student's branch (a lean Branch), for its name and for the permission hints
 * @param {{ sensitive?: boolean }} [options]  pass `sensitive` when it was already decided for this request
 */
const toStudentDTO = (student, access, branch, { sensitive = canSeeSensitive(access) } = {}) => {
  const open = (student.enrollments || []).find((e) => !e.endedAt) || null;
  const archived = !!student.archivedAt;
  const writable = !!branch && !archived;
  const may = (permission) => writable && decide(access, permission, branch).allowed;

  return {
    id: String(student._id),
    admissionNumber: student.admissionNumber,
    firstName: student.firstName,
    middleName: student.middleName || '',
    lastName: student.lastName || '',
    fullName: fullName(student),
    status: student.status,
    ended: ENDED_STATUSES.includes(student.status),
    archived,
    archivedAt: student.archivedAt || null,
    admissionDate: student.admissionDate,
    grade: student.grade || '',
    schoolName: student.schoolName || '',
    branch: toBranchRef(branch),
    enrollment: { open: !!open, since: open ? open.startedAt : null },
    createdAt: student.createdAt,
    updatedAt: student.updatedAt,
    permissions: {
      update: may(PERMISSIONS.STUDENT_UPDATE),
      manageStatus: may(PERMISSIONS.STUDENT_MANAGE_STATUS),
      archive: may(PERMISSIONS.STUDENT_ARCHIVE),
    },
    ...(sensitive ? sensitiveFields(student) : {}),
  };
};

/** A list row: identity, status, branch and (for those who may) contact — no address, no date of birth, no hints. */
const toStudentListItem = (student, branch, { sensitive }) => ({
  id: String(student._id),
  admissionNumber: student.admissionNumber,
  firstName: student.firstName,
  middleName: student.middleName || '',
  lastName: student.lastName || '',
  fullName: fullName(student),
  status: student.status,
  archived: !!student.archivedAt,
  admissionDate: student.admissionDate,
  grade: student.grade || '',
  branch: branch ? { id: String(branch._id), name: branch.name, code: branch.code } : null,
  ...(sensitive ? { phone: student.phone || '', email: student.email || '' } : {}),
});

module.exports = { toStudentDTO, toStudentListItem, canSeeSensitive, fullName };
