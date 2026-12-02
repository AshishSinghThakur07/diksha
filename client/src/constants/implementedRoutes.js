// client/src/constants/implementedRoutes.js
// The navigation destinations that really exist today. Anything in the sidebar that is NOT in this list is shown as a disabled
// "coming soon" item instead of a link — a link to a route that does not exist only drops the user on the home page.
//
// tests/unit/dashboard.client-logic.test.js proves two things: every path listed here is a route App.jsx defines, and every sidebar
// item is either listed here or flagged coming soon (so the nav can never drift into dead links again).

export const IMPLEMENTED_NAV_PATHS = Object.freeze([
  '/dashboard',
  '/platform/dashboard',
  '/institute/dashboard',
  '/branch/dashboard',
  '/dashboard/branches',
  '/dashboard/users',
  '/dashboard/students',
  '/dashboard/parents',
  '/dashboard/teachers',
  '/dashboard/courses',
  '/dashboard/subjects',
  '/dashboard/academic-sessions',
  '/dashboard/batches',
  '/dashboard/timetables',
  '/dashboard/attendance',
  '/dashboard/analytics',
  '/dashboard/student-analytics',
  '/dashboard/batch-analytics',
  '/dashboard/announcements',
  '/dashboard/communities',
  '/dashboard/files',
  '/dashboard/material',
  '/dashboard/assignments',
  '/dashboard/assessments',
  '/dashboard/quizzes',
  '/dashboard/results',
  '/dashboard/question-bank',
  '/dashboard/fees',
  '/dashboard/notifications',
  '/dashboard/learn',
  '/dashboard/subscription',
  '/dashboard/branding',
  '/platform/plans',
  '/platform/subscriptions',
  '/platform/institutes',
  '/platform/analytics',
  '/platform/audit',
  '/platform/configuration',
]);

export const isImplementedNavPath = (path) => IMPLEMENTED_NAV_PATHS.includes(path);
