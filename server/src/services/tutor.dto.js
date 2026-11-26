// server/src/services/tutor.dto.js
// The only shapes in which tutors leave the server.
//
// An explicit allow-list: derived fields (searchTerms), audit ids (createdBy, updatedBy, archivedBy, linkedBy) and `__v` are never serialized,
// for any role. The SENSITIVE group (date of birth, phone, alternate phone, e-mail, internal notes) is included ONLY for a caller holding
// tutor.view_sensitive_fields — otherwise the keys are OMITTED, not blanked, so a missing key can never be mistaken for "empty".
// `permissions` tells the UI which actions to offer — a convenience, never a boundary.

const { decide } = require('../authorization/accessContext');
const { PERMISSIONS } = require('../authorization/permissions');

const fullName = (t) => [t.firstName, t.middleName, t.lastName].filter(Boolean).join(' ');

/** Role-level: may this caller see the personal fields of the tutors they can open? */
const canSeeSensitive = (access) => decide(access, PERMISSIONS.TUTOR_VIEW_SENSITIVE).allowed;

const sensitiveFields = (tutor) => ({
  dateOfBirth: tutor.dateOfBirth || null,
  phone: tutor.phone || '',
  alternatePhone: tutor.alternatePhone || '',
  email: tutor.email || '',
  internalNotes: tutor.internalNotes || '',
});

/**
 * @param {object} tutor    a lean Tutor document
 * @param {object} access   the caller's AccessContext
 * @param {{ sensitive?: boolean, branches?: Array<{id:string,name:string,code:string,status:string}> }} [options]
 */
const toTutorDTO = (tutor, access, { sensitive = canSeeSensitive(access), branches = [], linkedUser = null } = {}) => {
  const archived = !!tutor.archivedAt;
  const may = (permission) => !archived && decide(access, permission).allowed;

  return {
    id: String(tutor._id),
    tutorCode: tutor.tutorCode,
    firstName: tutor.firstName,
    middleName: tutor.middleName || '',
    lastName: tutor.lastName || '',
    fullName: fullName(tutor),
    status: tutor.status,
    archived,
    archivedAt: tutor.archivedAt || null,
    qualificationSummary: tutor.qualificationSummary || '',
    experienceYears: tutor.experienceYears ?? null,
    specialization: tutor.specialization || '',
    bio: tutor.bio || '',
    expertiseSubjects: tutor.expertiseSubjects || [],
    employmentType: tutor.employmentType || null,
    joiningDate: tutor.joiningDate || null,
    employmentEndDate: tutor.employmentEndDate || null,
    linked: !!tutor.linkedUserId,
    linkedUserId: tutor.linkedUserId ? String(tutor.linkedUserId) : null,
    linkedUser: linkedUser
      ? {
          id: String(linkedUser._id || linkedUser.id),
          fullName: linkedUser.fullName,
          role: linkedUser.role,
          status: linkedUser.status,
          ...(sensitive ? { email: linkedUser.email || '', phone: linkedUser.phone || '' } : {}),
        }
      : null,
    branches,
    createdAt: tutor.createdAt,
    updatedAt: tutor.updatedAt,
    permissions: {
      update: may(PERMISSIONS.TUTOR_UPDATE),
      manageStatus: may(PERMISSIONS.TUTOR_MANAGE_STATUS),
      archive: may(PERMISSIONS.TUTOR_ARCHIVE),
      manageBranches: may(PERMISSIONS.TUTOR_MANAGE_BRANCHES),
      manageAccountLink: may(PERMISSIONS.TUTOR_MANAGE_ACCOUNT_LINK),
    },
    ...(sensitive ? sensitiveFields(tutor) : {}),
  };
};

/** A list row: identity, status, employment — no internal notes, no date of birth, no hints. */
const toTutorListItem = (tutor, { sensitive, branches = [] }) => ({
  id: String(tutor._id),
  tutorCode: tutor.tutorCode,
  firstName: tutor.firstName,
  middleName: tutor.middleName || '',
  lastName: tutor.lastName || '',
  fullName: fullName(tutor),
  status: tutor.status,
  archived: !!tutor.archivedAt,
  employmentType: tutor.employmentType || null,
  specialization: tutor.specialization || '',
  branches,
  ...(sensitive ? { phone: tutor.phone || '', email: tutor.email || '' } : {}),
});

module.exports = { toTutorDTO, toTutorListItem, canSeeSensitive, fullName };
