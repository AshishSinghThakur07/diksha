// server/src/routes/timetable.routes.js
// Timetable Management REST API — mounted at /api/timetables

const express = require('express');
const { protect } = require('../middleware/auth.middleware');
const { resolveAccess, requirePermission } = require('../middleware/access.middleware');
const { PERMISSIONS } = require('../authorization/permissions');
const noStore = require('../middleware/noStore');
const controller = require('../controllers/timetable.controller');

const router = express.Router();

router.use(noStore, protect, resolveAccess);

// Named & role-scoped endpoints MUST be registered before /:id
router.get('/conflicts', requirePermission(PERMISSIONS.TIMETABLE_READ), controller.conflicts);
router.get('/teacher/me', requirePermission(PERMISSIONS.TIMETABLE_READ_OWN), controller.getMyTeacher);
router.get('/student/me', requirePermission(PERMISSIONS.TIMETABLE_READ_OWN), controller.getMyStudent);
router.get('/parent/children', requirePermission(PERMISSIONS.TIMETABLE_READ_OWN), controller.getMyParentChildren);
router.get('/batch/:batchId', requirePermission(PERMISSIONS.TIMETABLE_READ), controller.getByBatch);
router.get('/teacher/:teacherId', requirePermission(PERMISSIONS.TIMETABLE_READ), controller.getByTeacher);

router.post('/', requirePermission(PERMISSIONS.TIMETABLE_CREATE), controller.create);
router.get('/', requirePermission(PERMISSIONS.TIMETABLE_READ), controller.list);
router.get('/:id', requirePermission(PERMISSIONS.TIMETABLE_READ), controller.get);
router.patch('/:id', requirePermission(PERMISSIONS.TIMETABLE_UPDATE), controller.update);
router.delete('/:id', requirePermission(PERMISSIONS.TIMETABLE_DELETE), controller.remove);

module.exports = router;
