// server/src/routes/parent.routes.js
// Parent REST API — mounted at /api/parents
//
//   noStore          every response (errors included) is `Cache-Control: no-store`: parent records are personal
//                    contact data about a tenant's families
//   protect          authentication (JWT)
//   resolveAccess    institute scope from the AUTHENTICATED user (never from the request)
//   requirePermission  coarse role gate; the service makes the fine-grained decision
//
// There is deliberately no DELETE: a parent is archived, never removed.

const express = require('express');
const { protect } = require('../middleware/auth.middleware');
const { resolveAccess, requirePermission } = require('../middleware/access.middleware');
const { PERMISSIONS } = require('../authorization/permissions');
const noStore = require('../middleware/noStore');
const controller = require('../controllers/parent.controller');

const router = express.Router();

router.use(noStore, protect, resolveAccess);

router.post('/', requirePermission(PERMISSIONS.PARENT_CREATE), controller.create);
router.get('/', requirePermission(PERMISSIONS.PARENT_READ), controller.list);

router.get('/:parentId', requirePermission(PERMISSIONS.PARENT_READ), controller.get);
router.patch('/:parentId', requirePermission(PERMISSIONS.PARENT_UPDATE), controller.update);
router.post('/:parentId/archive', requirePermission(PERMISSIONS.PARENT_ARCHIVE), controller.archive);

// A parent's linked students — scoped to what the caller may see of EACH student, not just the parent (see
// docs/modules/module-10/AUTHORIZATION.md).
router.get('/:parentId/students', requirePermission(PERMISSIONS.PARENT_READ), controller.listStudents);

// Link / unlink an existing or newly provisioned PARENT-role User account — institute level only.
router.post('/:parentId/account-link', requirePermission(PERMISSIONS.PARENT_MANAGE_ACCOUNT_LINK), controller.linkAccount);
router.post('/:parentId/account-unlink', requirePermission(PERMISSIONS.PARENT_MANAGE_ACCOUNT_LINK), controller.unlinkAccount);

module.exports = router;
