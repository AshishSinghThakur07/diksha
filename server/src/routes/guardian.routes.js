// server/src/routes/guardian.routes.js
// Student-guardian relationship REST API — mounted at /api/students/:studentId/guardians (mergeParams so
// req.params.studentId is available here). The STUDENT is the scope anchor (see
// docs/modules/module-10/AUTHORIZATION.md); Module 09's own student route file is NOT modified — this is a
// separate router, mounted in app.js alongside it.
//
// There is deliberately no DELETE: a relationship is unlinked, never removed (history is preserved).

const express = require('express');
const { protect } = require('../middleware/auth.middleware');
const { resolveAccess, requirePermission } = require('../middleware/access.middleware');
const { PERMISSIONS } = require('../authorization/permissions');
const noStore = require('../middleware/noStore');
const controller = require('../controllers/guardian.controller');

const router = express.Router({ mergeParams: true });

router.use(noStore, protect, resolveAccess);

router.get('/', requirePermission(PERMISSIONS.PARENT_READ), controller.list);
router.post('/', requirePermission(PERMISSIONS.PARENT_MANAGE_RELATIONSHIPS), controller.link);
router.patch('/:relationshipId', requirePermission(PERMISSIONS.PARENT_MANAGE_RELATIONSHIPS), controller.update);
router.post('/:relationshipId/unlink', requirePermission(PERMISSIONS.PARENT_MANAGE_RELATIONSHIPS), controller.unlink);

module.exports = router;
