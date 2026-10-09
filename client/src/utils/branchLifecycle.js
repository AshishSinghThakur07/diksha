// client/src/utils/branchLifecycle.js
// Presentation rules for the branch lifecycle. They MIRROR the server's transition table
// (server/src/services/branch.lifecycle.js) so the UI only offers moves the server will accept;
// the server remains the authority and re-validates every request.

export const LIFECYCLE_ACTIONS = {
  suspend: {
    permission: 'branch.suspend',
    from: ['active'],
    label: () => 'Suspend',
    variant: 'secondary',
    title: 'Suspend this branch?',
    message: (b) =>
      `“${b.name}” will stop operating normally. Branch administrators will only be able to view it until it is activated again.`,
    confirm: 'Suspend branch',
    done: 'Branch suspended.',
  },
  archive: {
    permission: 'branch.archive',
    from: ['active', 'suspended'],
    label: () => 'Archive',
    variant: 'danger',
    title: 'Archive this branch?',
    message: (b) =>
      `“${b.name}” will be kept for your records but will no longer be operational, and nobody can edit it. You can restore it later.`,
    confirm: 'Archive branch',
    done: 'Branch archived.',
    dangerous: true,
  },
  activate: {
    permission: 'branch.activate',
    from: ['suspended', 'archived'],
    label: (b) => (b.status === 'archived' ? 'Restore' : 'Activate'),
    variant: 'primary',
    title: (b) => (b.status === 'archived' ? 'Restore this branch?' : 'Activate this branch?'),
    message: (b) => `“${b.name}” will become operational again.`,
    confirm: (b) => (b.status === 'archived' ? 'Restore branch' : 'Activate branch'),
    done: 'Branch is active.',
  },
};

/** Actions the server would accept for this branch for this caller (per-branch permissions come from the API). */
export const availableActions = (branch) =>
  Object.entries(LIFECYCLE_ACTIONS)
    .filter(([, rule]) => rule.from.includes(branch.status) && branch.permissions.includes(rule.permission))
    .map(([action]) => action);

export const resolve = (value, branch) => (typeof value === 'function' ? value(branch) : value);

export const STATUS_NOTICE = {
  suspended: 'This branch is suspended. It can be viewed, but only institute administrators can change it until it is activated.',
  archived: 'This branch is archived. It is kept for your records and cannot be edited unless it is restored.',
};
