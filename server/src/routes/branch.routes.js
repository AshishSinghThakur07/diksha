// server/src/routes/branch.routes.js
// Branch REST API — mounted at /api/branches
//
//   protect          authentication (JWT)
//   resolveAccess    institute + branch scope from the AUTHENTICATED user (never from the request)
//   requirePermission  coarse role gate; the service makes the fine-grained, per-branch decision

const express = require('express');
const { protect } = require('../middleware/auth.middleware');
const { resolveAccess, requirePermission } = require('../middleware/access.middleware');
const { PERMISSIONS } = require('../authorization/permissions');
const controller = require('../controllers/branch.controller');

const router = express.Router();

router.use(protect, resolveAccess);

// Static paths first so they are never captured by /:branchId
router.get('/context', requirePermission(PERMISSIONS.BRANCH_READ), controller.context);
router.post('/active', requirePermission(PERMISSIONS.BRANCH_READ), controller.selectActive);

router.get('/',  requirePermission(PERMISSIONS.BRANCH_READ),   controller.list);
router.post('/', requirePermission(PERMISSIONS.BRANCH_CREATE), controller.create);

router.get('/:branchId',   requirePermission(PERMISSIONS.BRANCH_READ),   controller.get);
router.patch('/:branchId', requirePermission(PERMISSIONS.BRANCH_UPDATE), controller.update);

// Lifecycle — institute / platform admins only (the service re-checks per branch and validates the transition)
router.post('/:branchId/activate', requirePermission(PERMISSIONS.BRANCH_ACTIVATE), controller.activate);
router.post('/:branchId/suspend',  requirePermission(PERMISSIONS.BRANCH_SUSPEND),  controller.suspend);
router.post('/:branchId/archive',  requirePermission(PERMISSIONS.BRANCH_ARCHIVE),  controller.archive);

// Settings — readable by anyone who can read the branch; changeable by institute admins and the branch's own admins
router.get('/:branchId/settings',   requirePermission(PERMISSIONS.BRANCH_READ),            controller.getSettings);
router.patch('/:branchId/settings', requirePermission(PERMISSIONS.BRANCH_MANAGE_SETTINGS), controller.updateSettings);

// Membership — reading: institute admins + the branch's own admins; changing: institute / platform admins only
router.get('/:branchId/members',           requirePermission(PERMISSIONS.BRANCH_READ_MEMBERS),   controller.listMembers);
router.get('/:branchId/member-candidates', requirePermission(PERMISSIONS.BRANCH_MANAGE_MEMBERS), controller.listCandidates);
router.post('/:branchId/members',          requirePermission(PERMISSIONS.BRANCH_MANAGE_MEMBERS), controller.addMember);
router.delete('/:branchId/members/:userId', requirePermission(PERMISSIONS.BRANCH_MANAGE_MEMBERS), controller.removeMember);

module.exports = router;
