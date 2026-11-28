// server/src/routes/quiz.routes.js
// Authenticated, tenant-isolated REST routes for Quiz System (/api/quizzes, Module 32).

const express = require('express');
const { protect } = require('../middleware/auth.middleware');
const { resolveAccess, requirePermission } = require('../middleware/access.middleware');
const { PERMISSIONS } = require('../authorization/permissions');
const noStore = require('../middleware/noStore');
const ctrl = require('../controllers/quiz.controller');

const router = express.Router();

router.use(noStore, protect, resolveAccess);

router.get('/', requirePermission(PERMISSIONS.QUIZ_READ), ctrl.listQuizzes);
router.get('/available', requirePermission(PERMISSIONS.QUIZ_READ), ctrl.listAvailableQuizzes);
router.post('/', requirePermission(PERMISSIONS.QUIZ_CREATE), ctrl.createQuiz);
router.post('/self-practice', requirePermission(PERMISSIONS.QUIZ_CREATE_PRACTICE), ctrl.createSelfPractice);

router.get('/:quizId', requirePermission(PERMISSIONS.QUIZ_READ), ctrl.getQuizById);
router.get('/:quizId/details', requirePermission(PERMISSIONS.QUIZ_READ), ctrl.getQuizDetails);
router.get('/:quizId/overview', requirePermission(PERMISSIONS.QUIZ_READ), ctrl.getQuizOverview);
router.patch('/:quizId', requirePermission(PERMISSIONS.QUIZ_UPDATE), ctrl.updateQuiz);
router.post('/:quizId/questions', requirePermission(PERMISSIONS.QUIZ_UPDATE), ctrl.selectQuestions);
router.delete('/:quizId/questions/:questionId', requirePermission(PERMISSIONS.QUIZ_UPDATE), ctrl.removeQuestion);
router.post('/:quizId/sample-pool', requirePermission(PERMISSIONS.QUIZ_UPDATE), ctrl.samplePool);
router.post('/:quizId/publish', requirePermission(PERMISSIONS.QUIZ_PUBLISH), ctrl.publishQuiz);
router.post('/:quizId/close', requirePermission(PERMISSIONS.QUIZ_PUBLISH), ctrl.closeQuiz);
router.post('/:quizId/archive', requirePermission(PERMISSIONS.QUIZ_ARCHIVE), ctrl.archiveQuiz);

router.post('/:quizId/start', requirePermission(PERMISSIONS.QUIZ_ATTEMPT), ctrl.startAttempt);
router.put('/:quizId/attempts/:attemptId/responses', requirePermission(PERMISSIONS.QUIZ_ATTEMPT), ctrl.saveAttemptResponses);
router.post('/:quizId/attempts/:attemptId/submit', requirePermission(PERMISSIONS.QUIZ_ATTEMPT), ctrl.submitAttempt);
router.get('/:quizId/attempts/:attemptId/result', requirePermission(PERMISSIONS.QUIZ_READ), ctrl.getAttemptResult);

module.exports = router;
