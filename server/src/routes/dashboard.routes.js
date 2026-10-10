// server/src/routes/dashboard.routes.js
// Dashboards — mounted at /api/dashboard. Read-only: there is no write endpoint in this module, so every other method is a 404.
//
//   protect          authentication
//   resolveAccess    institute + role + branch scope from the AUTHENTICATED user (never from the request)
//   requirePermission  coarse gate, before any data is read; the service asserts the same permission again
//
//   GET /            which dashboard applies to me?   (any authenticated role; answers { dashboard: null } for roles without one)
//   GET /platform    dashboard.platform   (SUPER_ADMIN)
//   GET /institute   dashboard.institute  (INSTITUTE_ADMIN — their own institute)
//   GET /branch      dashboard.branch     (BRANCH_ADMIN for granted branches, INSTITUTE_ADMIN for any branch of their institute)

const express = require('express');
const { protect } = require('../middleware/auth.middleware');
const { resolveAccess, requirePermission } = require('../middleware/access.middleware');
const { PERMISSIONS } = require('../authorization/permissions');
const controller = require('../controllers/dashboard.controller');

const router = express.Router();

// X-Institute-Id is the platform administrator's SUPPORT header (subscription screens). A dashboard never honours it — otherwise the
// platform view could be pointed at a tenant — so it is removed before resolveAccess can read it. (A malformed value therefore cannot
// break the platform dashboard either.)
const ignoreInstituteHeader = (req, res, next) => {
  delete req.headers['x-institute-id'];
  next();
};

router.use(ignoreInstituteHeader, protect, resolveAccess);

router.get('/', controller.resolve);
router.get('/platform', requirePermission(PERMISSIONS.DASHBOARD_PLATFORM), controller.platform);
router.get('/institute', requirePermission(PERMISSIONS.DASHBOARD_INSTITUTE), controller.institute);
router.get('/branch', requirePermission(PERMISSIONS.DASHBOARD_BRANCH), controller.branch);

module.exports = router;
