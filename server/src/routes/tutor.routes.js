// server/src/routes/tutor.routes.js
// Tutor REST API — mounted at /api/tutors
//
//   noStore          every response (errors included) is `Cache-Control: no-store`: tutor records are personal staff data, so no browser,
//                    proxy or service worker keeps a copy that could later be shown to someone else on a shared device
//   protect          authentication (JWT)
//   resolveAccess    institute + branch scope from the AUTHENTICATED user (never from the request)
//   requirePermission  coarse role gate; the service makes the fine-grained, per-tutor decision (tenant, assignment scope, branch status)
//
// There is deliberately no DELETE: a tutor is archived, never removed.

const express = require('express');
const { protect } = require('../middleware/auth.middleware');
const { resolveAccess, requirePermission } = require('../middleware/access.middleware');
const { PERMISSIONS } = require('../authorization/permissions');
const noStore = require('../middleware/noStore');
const controller = require('../controllers/tutor.controller');

const router = express.Router();

// (app.js already applies noStore before body parsing; repeated here so the router is safe on its own, e.g. when mounted in a test)
router.use(noStore, protect, resolveAccess);

router.get('/',  requirePermission(PERMISSIONS.TUTOR_READ),   controller.list);
router.post('/', requirePermission(PERMISSIONS.TUTOR_CREATE), controller.create);

router.get('/:tutorId',   requirePermission(PERMISSIONS.TUTOR_READ),   controller.get);
router.patch('/:tutorId', requirePermission(PERMISSIONS.TUTOR_UPDATE), controller.update);
router.patch('/:tutorId/expertise', requirePermission(PERMISSIONS.TUTOR_UPDATE), controller.updateExpertise);

// Lifecycle — the service re-checks the current status and validates the transition
router.post('/:tutorId/status',  requirePermission(PERMISSIONS.TUTOR_MANAGE_STATUS), controller.changeStatus);
router.post('/:tutorId/archive', requirePermission(PERMISSIONS.TUTOR_ARCHIVE),       controller.archive);

// Branch associations — many-to-many; the service re-validates the TARGET branch independently
router.get('/:tutorId/branches',                requirePermission(PERMISSIONS.TUTOR_READ),            controller.getBranches);
router.post('/:tutorId/branches',               requirePermission(PERMISSIONS.TUTOR_MANAGE_BRANCHES), controller.assignBranch);
router.delete('/:tutorId/branches/:branchId',   requirePermission(PERMISSIONS.TUTOR_MANAGE_BRANCHES), controller.removeBranch);

// Portal login account linking (INSTITUTE_ADMIN only; cross-role boundary enforced cleanly)
router.post('/:tutorId/account-link',           requirePermission(PERMISSIONS.TUTOR_MANAGE_ACCOUNT_LINK), controller.linkAccount);
router.post('/:tutorId/account-unlink',         requirePermission(PERMISSIONS.TUTOR_MANAGE_ACCOUNT_LINK), controller.unlinkAccount);

module.exports = router;
