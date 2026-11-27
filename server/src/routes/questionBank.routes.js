// server/src/routes/questionBank.routes.js
// Authenticated, tenant-isolated REST routes for Question Bank Collections (/api/question-banks, Module 26).

const express = require('express');
const { protect } = require('../middleware/auth.middleware');
const { resolveAccess, requirePermission } = require('../middleware/access.middleware');
const { PERMISSIONS } = require('../authorization/permissions');
const noStore = require('../middleware/noStore');
const ctrl = require('../controllers/questionBank.controller');

const router = express.Router();

router.use(noStore, protect, resolveAccess);

router.post('/', requirePermission(PERMISSIONS.QUESTION_BANK_CREATE), ctrl.createQuestionBank);
router.get('/', requirePermission(PERMISSIONS.QUESTION_BANK_READ), ctrl.listQuestionBanks);
router.get('/:id', requirePermission(PERMISSIONS.QUESTION_BANK_READ), ctrl.getQuestionBankById);
router.patch('/:id', requirePermission(PERMISSIONS.QUESTION_BANK_UPDATE), ctrl.updateQuestionBank);
router.post('/:id/archive', requirePermission(PERMISSIONS.QUESTION_BANK_ARCHIVE), ctrl.archiveQuestionBank);
router.post('/:id/restore', requirePermission(PERMISSIONS.QUESTION_BANK_UPDATE), ctrl.restoreQuestionBank);

router.post('/:id/questions', requirePermission(PERMISSIONS.QUESTION_BANK_MANAGE_ITEMS), ctrl.addQuestionsToBank);
router.patch('/:id/questions/reorder', requirePermission(PERMISSIONS.QUESTION_BANK_MANAGE_ITEMS), ctrl.reorderBankQuestions);
router.delete('/:id/questions/:questionId', requirePermission(PERMISSIONS.QUESTION_BANK_MANAGE_ITEMS), ctrl.removeQuestionFromBank);

module.exports = router;
