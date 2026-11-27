// server/src/routes/question.routes.js
// Authenticated, tenant-isolated REST routes for Question Bank Management (/api/questions, Module 26).

const express = require('express');
const { protect } = require('../middleware/auth.middleware');
const { resolveAccess, requirePermission } = require('../middleware/access.middleware');
const { PERMISSIONS } = require('../authorization/permissions');
const noStore = require('../middleware/noStore');
const ctrl = require('../controllers/question.controller');

const router = express.Router();

router.use(noStore, protect, resolveAccess);

router.get('/meta', requirePermission(PERMISSIONS.QUESTION_READ), ctrl.getMetadata);
router.get('/summary', requirePermission(PERMISSIONS.QUESTION_READ), ctrl.getSummary);
router.post('/check-duplicate', requirePermission(PERMISSIONS.QUESTION_READ), ctrl.checkDuplicate);

router.post('/', requirePermission(PERMISSIONS.QUESTION_CREATE), ctrl.createQuestion);
router.get('/', requirePermission(PERMISSIONS.QUESTION_READ), ctrl.listQuestions);
router.get('/:id', requirePermission(PERMISSIONS.QUESTION_READ), ctrl.getQuestionById);
router.patch('/:id', requirePermission(PERMISSIONS.QUESTION_UPDATE), ctrl.updateQuestion);
router.post('/:id/archive', requirePermission(PERMISSIONS.QUESTION_ARCHIVE), ctrl.archiveQuestion);
router.post('/:id/restore', requirePermission(PERMISSIONS.QUESTION_UPDATE), ctrl.restoreQuestion);

module.exports = router;
