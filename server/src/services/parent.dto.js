// server/src/services/parent.dto.js
// The only shapes in which parents leave the server.
//
// An explicit allow-list: derived fields (searchTerms, dedupeKey), audit ids (createdBy, updatedBy, archivedBy)
// and `__v` are never serialized. The SENSITIVE group (email, phone, alternatePhone) is included ONLY for a
// caller holding parent.view_sensitive_fields — otherwise the keys are OMITTED, not blanked.

const { decide } = require('../authorization/accessContext');
const { PERMISSIONS } = require('../authorization/permissions');

const fullName = (p) => [p.firstName, p.middleName, p.lastName].filter(Boolean).join(' ');

/** Role-level: may this caller see the personal fields of the parents they can open? */
const canSeeSensitive = (access) => decide(access, PERMISSIONS.PARENT_VIEW_SENSITIVE).allowed;

const sensitiveFields = (parent) => ({
  email: parent.email || '',
  phone: parent.phone || '',
  alternatePhone: parent.alternatePhone || '',
});

const toParentDTO = (parent, access, { sensitive = canSeeSensitive(access), linkedUser = null } = {}) => {
  const archived = !!parent.archivedAt;
  const may = (permission) => !archived && decide(access, permission).allowed;

  return {
    id: String(parent._id),
    firstName: parent.firstName,
    middleName: parent.middleName || '',
    lastName: parent.lastName || '',
    fullName: fullName(parent),
    preferredLanguage: parent.preferredLanguage,
    status: parent.status,
    archived,
    archivedAt: parent.archivedAt || null,
    linked: !!parent.linkedUserId,
    linkedUserId: parent.linkedUserId ? String(parent.linkedUserId) : null,
    linkedUser: linkedUser
      ? {
          id: String(linkedUser._id || linkedUser.id),
          fullName: linkedUser.fullName,
          role: linkedUser.role,
          status: linkedUser.status,
          ...(sensitive ? { email: linkedUser.email || '', phone: linkedUser.phone || '' } : {}),
        }
      : null,
    createdAt: parent.createdAt,
    updatedAt: parent.updatedAt,
    permissions: {
      update: may(PERMISSIONS.PARENT_UPDATE),
      archive: may(PERMISSIONS.PARENT_ARCHIVE),
      manageRelationships: may(PERMISSIONS.PARENT_MANAGE_RELATIONSHIPS),
      manageAccountLink: may(PERMISSIONS.PARENT_MANAGE_ACCOUNT_LINK),
    },
    ...(sensitive ? sensitiveFields(parent) : {}),
  };
};

/** A list row: identity, status and (for those who may) contact — no hints about what the keys would be otherwise. */
const toParentListItem = (parent, { sensitive }) => ({
  id: String(parent._id),
  firstName: parent.firstName,
  middleName: parent.middleName || '',
  lastName: parent.lastName || '',
  fullName: fullName(parent),
  status: parent.status,
  archived: !!parent.archivedAt,
  linked: !!parent.linkedUserId,
  ...(sensitive ? { phone: parent.phone || '', email: parent.email || '' } : {}),
});

module.exports = { toParentDTO, toParentListItem, canSeeSensitive, fullName };
