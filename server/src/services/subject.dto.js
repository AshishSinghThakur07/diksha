// server/src/services/subject.dto.js
// The only shape in which a subject leaves the server. Mirrors course.dto.js.

const { decide } = require('../authorization/accessContext');
const { PERMISSIONS } = require('../authorization/permissions');
const { SUBJECT_STATUS } = require('../models/Subject');

const toSubjectDTO = (subject, access) => {
  const archived = subject.status === SUBJECT_STATUS.ARCHIVED;
  const may = (permission) => !archived && decide(access, permission).allowed;

  return {
    id: String(subject._id),
    name: subject.name,
    subjectCode: subject.subjectCode,
    description: subject.description || '',
    status: subject.status,
    archived,
    archivedAt: subject.archivedAt || null,
    createdAt: subject.createdAt,
    updatedAt: subject.updatedAt,
    permissions: {
      update: may(PERMISSIONS.SUBJECT_UPDATE),
      archive: !archived && decide(access, PERMISSIONS.SUBJECT_ARCHIVE).allowed,
    },
  };
};

const toSubjectListItem = (subject) => ({
  id: String(subject._id),
  name: subject.name,
  subjectCode: subject.subjectCode,
  status: subject.status,
  archived: subject.status === SUBJECT_STATUS.ARCHIVED,
  updatedAt: subject.updatedAt,
});

module.exports = { toSubjectDTO, toSubjectListItem };
