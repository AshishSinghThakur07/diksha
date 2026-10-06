// server/src/services/branch.lifecycle.js
// Branch lifecycle: the ONLY place that defines which status changes are legal.
//
//   active ──suspend──► suspended ──activate──► active
//   active ──archive──► archived      suspended ──archive──► archived
//   archived ──activate (restore)──► active
//
// Who may perform each action is decided by the permission attached to it (see authorization/permissions.js):
// institute admins and platform admins only. Branch admins can never change a branch's status.

const { PERMISSIONS } = require('../authorization/permissions');
const { BRANCH_STATUS } = require('../models/Branch');

const LIFECYCLE_ACTIONS = Object.freeze({
  activate: Object.freeze({
    permission: PERMISSIONS.BRANCH_ACTIVATE,
    from: [BRANCH_STATUS.SUSPENDED, BRANCH_STATUS.ARCHIVED],
    to: BRANCH_STATUS.ACTIVE,
    verb: 'activated',
  }),
  suspend: Object.freeze({
    permission: PERMISSIONS.BRANCH_SUSPEND,
    from: [BRANCH_STATUS.ACTIVE],
    to: BRANCH_STATUS.SUSPENDED,
    verb: 'suspended',
  }),
  archive: Object.freeze({
    permission: PERMISSIONS.BRANCH_ARCHIVE,
    from: [BRANCH_STATUS.ACTIVE, BRANCH_STATUS.SUSPENDED],
    to: BRANCH_STATUS.ARCHIVED,
    verb: 'archived',
  }),
});

const canTransition = (action, currentStatus) =>
  Object.hasOwn(LIFECYCLE_ACTIONS, action) && LIFECYCLE_ACTIONS[action].from.includes(currentStatus);

module.exports = { LIFECYCLE_ACTIONS, canTransition };
