// server/src/routes/course.routes.js
// Course REST API — mounted at /api/courses, including its nested subject-relationship endpoints.
//
//   noStore          every response (errors included) is Cache-Control: no-store
//   protect          authentication (JWT)
//   resolveAccess    institute scope from the AUTHENTICATED user (never from the request)
//   requirePermission  coarse role gate; the service makes the fine-grained decision
//
// There is deliberately no DELETE: a course is archived, never removed.

const express = require('express');
const { protect } = require('../middleware/auth.middleware');
const { resolveAccess, requirePermission } = require('../middleware/access.middleware');
const { PERMISSIONS } = require('../authorization/permissions');
const noStore = require('../middleware/noStore');
const controller = require('../controllers/course.controller');

const router = express.Router();

router.use(noStore, protect, resolveAccess);

router.get('/',  requirePermission(PERMISSIONS.COURSE_READ),   controller.list);
router.post('/', requirePermission(PERMISSIONS.COURSE_CREATE), controller.create);

router.get('/:courseId',   requirePermission(PERMISSIONS.COURSE_READ),   controller.get);
router.patch('/:courseId', requirePermission(PERMISSIONS.COURSE_UPDATE), controller.update);

router.post('/:courseId/archive', requirePermission(PERMISSIONS.COURSE_ARCHIVE), controller.archive);
router.post('/:courseId/restore', requirePermission(PERMISSIONS.COURSE_ARCHIVE), controller.restore);

// Course ↔ Subject relationship (syllabus)
router.get('/:courseId/subjects',  requirePermission(PERMISSIONS.COURSE_READ),            controller.listSubjects);
router.post('/:courseId/subjects', requirePermission(PERMISSIONS.COURSE_MANAGE_SUBJECTS),  controller.attachSubject);
router.patch('/:courseId/subjects/reorder',          requirePermission(PERMISSIONS.COURSE_MANAGE_SUBJECTS), controller.reorderSubjects);
router.patch('/:courseId/subjects/:linkId',          requirePermission(PERMISSIONS.COURSE_MANAGE_SUBJECTS), controller.updateSubjectLink);
router.post('/:courseId/subjects/:linkId/detach',    requirePermission(PERMISSIONS.COURSE_MANAGE_SUBJECTS), controller.detachSubject);

module.exports = router;
