// server/src/controllers/dashboard.controller.js
// Thin HTTP layer: pass the AccessContext (built from the authenticated user) and the few raw inputs to the service; shape the response.
// No authorization or business rules live here.
//
// Dashboards are personal, per-caller data: every response is `Cache-Control: no-store`, so no browser, proxy or service worker
// keeps a copy that could later be shown to someone else on a shared device.

const dashboardService = require('../services/dashboard.service');
const { readActiveBranchHint } = require('../utils/activeBranchCookie');

const handle = (fn) => (req, res, next) => Promise.resolve(fn(req, res)).catch(next);

const send = (res, data) => {
  res.set('Cache-Control', 'no-store');
  res.status(200).json({ success: true, data });
};

const resolve = handle(async (req, res) => {
  send(res, dashboardService.resolveDashboard(req.access));
});

const platform = handle(async (req, res) => {
  send(res, await dashboardService.getPlatformDashboard(req.access));
});

const institute = handle(async (req, res) => {
  send(res, await dashboardService.getInstituteDashboard(req.access, { institute: req.institute }));
});

const branch = handle(async (req, res) => {
  send(
    res,
    await dashboardService.getBranchDashboard(req.access, {
      branchId: req.query.branch, // UNTRUSTED: validated (400) and scope-checked (404) inside the service
      hint: readActiveBranchHint(req), // UNTRUSTED: validated against the caller's real grants inside the service
      institute: req.institute,
    })
  );
});

module.exports = { resolve, platform, institute, branch };
