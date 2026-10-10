// client/src/constants/dashboardPaths.js
// The client's OWN list of dashboard routes, keyed by the dashboard type the server resolves. The entry route navigates to a path from
// THIS table — never to a path string taken from a response — so a wrong or tampered answer can at worst pick a different known
// dashboard (which the server then refuses with 403); it can never become an arbitrary redirect.
//
// Kept in step with server/src/services/dashboard.routes.js by tests/unit/dashboard.client-logic.test.js.

export const DASHBOARD_PATHS = Object.freeze({
  platform: '/platform/dashboard',
  institute: '/institute/dashboard',
  branch: '/branch/dashboard',
});

/** Entry route: asks the server which dashboard applies. Never redirects to itself. */
export const DASHBOARD_ENTRY = '/dashboard';

/** The path for a server-resolved dashboard type, or null when the type is not one we know. */
export const pathForDashboard = (type) => (typeof type === 'string' && Object.hasOwn(DASHBOARD_PATHS, type) ? DASHBOARD_PATHS[type] : null);

/** The dashboard path that belongs to a stored (legacy) user role — for navigation only; the server still decides. */
export const dashboardPathForRole = (role) => {
  if (role === 'super_admin') return DASHBOARD_PATHS.platform;
  if (role === 'owner') return DASHBOARD_PATHS.institute;
  if (role === 'admin') return DASHBOARD_PATHS.branch;
  return DASHBOARD_ENTRY;
};
