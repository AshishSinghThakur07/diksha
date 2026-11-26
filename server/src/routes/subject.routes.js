// server/src/routes/subject.routes.js
// Subject REST API — mounted at /api/subjects. There is deliberately no DELETE: a subject is archived,
// never removed (a CourseSubject link may still reference it).

const express = require('express');
const { protect } = require('../middleware/auth.middleware');
const { resolveAccess, requirePermission } = require('../middleware/access.middleware');
const { PERMISSIONS } = require('../authorization/permissions');
const noStore = require('../middleware/noStore');
const controller = require('../controllers/subject.controller');

const router = express.Router();

router.use(noStore, protect, resolveAccess);

router.get('/',  requirePermission(PERMISSIONS.SUBJECT_READ),   controller.list);
router.post('/', requirePermission(PERMISSIONS.SUBJECT_CREATE), controller.create);

router.get('/:subjectId',   requirePermission(PERMISSIONS.SUBJECT_READ),   controller.get);
router.patch('/:subjectId', requirePermission(PERMISSIONS.SUBJECT_UPDATE), controller.update);

router.post('/:subjectId/archive', requirePermission(PERMISSIONS.SUBJECT_ARCHIVE), controller.archive);
router.post('/:subjectId/restore', requirePermission(PERMISSIONS.SUBJECT_ARCHIVE), controller.restore);

module.exports = router;
