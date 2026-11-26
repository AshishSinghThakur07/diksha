// client/src/utils/academicSessionLifecycle.js
// Presentation rules for the academic session lifecycle. They MIRROR the server's transition table
// (server/src/academicSession/lifecycle.js) so the UI only offers moves the server will accept; the
// server remains the authority and re-validates every request. Mirrors utils/branchLifecycle.js.

export const LIFECYCLE_ACTIONS = {
  activate: {
    permission: 'session.manage_status',
    toStatus: 'active',
    from: ['upcoming'],
    label: () => 'Activate',
    variant: 'primary',
    title: 'Activate this session?',
    message: (s) => `“${s.name}” will become the active session, available to be made current.`,
    confirm: 'Activate session',
    done: 'Session activated.',
  },
  complete: {
    permission: 'session.manage_status',
    toStatus: 'completed',
    from: ['active'],
    label: () => 'Mark completed',
    variant: 'secondary',
    title: 'Mark this session completed?',
    message: (s) => `“${s.name}” will be marked as having run its course. It cannot be reactivated afterwards, and it will stop being the current session if it is one now.`,
    confirm: 'Mark completed',
    done: 'Session marked completed.',
  },
  archive: {
    permission: 'session.archive',
    toStatus: 'archived',
    from: ['upcoming', 'active', 'completed'],
    label: () => 'Archive',
    variant: 'danger',
    title: 'Archive this session?',
    message: (s) => `“${s.name}” will be kept for your records but retired and read-only. This cannot be undone, and it will stop being the current session if it is one now.`,
    confirm: 'Archive session',
    done: 'Session archived.',
    dangerous: true,
  },
};

/** Status-changing actions the server would accept for this session for this caller. */
export const availableActions = (session) =>
  Object.entries(LIFECYCLE_ACTIONS)
    .filter(([, rule]) => rule.from.includes(session.status) && session.permissions[permissionKey(rule.permission)])
    .map(([action]) => action);

/** permissions on the DTO are a map of short keys, not the dotted permission strings — translate once here. */
const permissionKey = (permission) => ({
  'session.update': 'update',
  'session.manage_status': 'manageStatus',
  'session.set_current': 'setCurrent',
  'session.archive': 'archive',
})[permission];

export const resolve = (value, session) => (typeof value === 'function' ? value(session) : value);

export const STATUS_NOTICE = {
  completed: 'This session has run its course. It cannot be reopened — archive it when you are done with it, or keep it for your records.',
  archived: 'This session is archived. It is kept for your records and cannot be edited or reactivated.',
};

/** Whether the "Set as current" action should be offered: only an active, not-already-current session. */
export const canSetCurrent = (session) => Boolean(session && session.permissions.setCurrent && session.status === 'active' && !session.isCurrent);
