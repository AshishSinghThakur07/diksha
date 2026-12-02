// server/src/services/dashboard.routes.js
// The client destinations the dashboard may point at (quick actions, checklist actions). One registry, so a destination is never typed
// twice, and tests/unit/dashboard.routes.test.js proves that every entry matches a route that client/src/App.jsx really defines —
// a quick action can never lead to a broken page.
//
// Functions take an id that comes from OUR OWN database (never from the request), and ids are 24-hex strings, so nothing here needs escaping.

module.exports = Object.freeze({
  dashboard: '/dashboard',
  platformDashboard: '/platform/dashboard',
  instituteDashboard: '/institute/dashboard',
  branchDashboard: '/branch/dashboard',

  subscription: '/dashboard/subscription',
  branches: '/dashboard/branches',
  branchNew: '/dashboard/branches/new',
  branchDetails: (id) => `/dashboard/branches/${id}`,
  branchEdit: (id) => `/dashboard/branches/${id}/edit`,
  branchSettings: (id) => `/dashboard/branches/${id}?tab=settings`,
  branchMembers: (id) => `/dashboard/branches/${id}?tab=members`,

  platformPlans: '/platform/plans',
  platformSubscriptions: '/platform/subscriptions',
  platformInstitutes: '/platform/institutes',
});
