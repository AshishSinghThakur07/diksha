// tests/api/quiz.integration.test.js
// Module 32 Sprint 10 — End-to-End Quiz System Workflow & Cross-Module Integration Verification.

const { describe, it, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const db = require('../helpers/db');
const api = require('../helpers/api');
const { build } = require('../helpers/world');
const { src } = require('../helpers/server');

const Batch = src('models/Batch');
const Notification = src('models/Notification');
const Question = src('models/Question');
const QuestionBank = src('models/QuestionBank');
const QuestionBankItem = src('models/QuestionBankItem');
const Quiz = src('models/Quiz');
const QuizAttempt = src('models/QuizAttempt');
const Student = src('models/Student');
const Subject = src('models/Subject');
const Tutor = src('models/Tutor');
const TutorBranchAssignment = src('models/TutorBranchAssignment');
const User = src('models/User');
const { initNotificationHooks } = src('services/notificationDispatcher.service');

let http;
let w;
let unsubHooks;

describe('Module 32 Sprint 10 — End-to-End Quiz Workflow Integration', () => {
  before(async () => {
    await db.connect();
    await db.syncIndexes(
      Batch,
      Notification,
      Question,
      QuestionBank,
      QuestionBankItem,
      Quiz,
      QuizAttempt,
      Student,
      Subject,
      Tutor,
      TutorBranchAssignment,
      User
    );
    unsubHooks = initNotificationHooks();
    http = await api.start();
  });

  after(async () => {
    if (unsubHooks) unsubHooks();
    await http.stop();
    await db.disconnect();
  });

  beforeEach(async () => {
    await db.clear();
    w = await build({ subscriptions: true });
  });

  it('executes full lifecycle: QuestionBank -> Tutor Quiz -> Notification -> Student Play -> Module 31 Score -> Teacher Overview -> Close/Archive + Self-Practice', async () => {
    const [subj, stuA1, tutRec] = await Promise.all([
      Subject.create({ instituteId: w.A._id, name: 'Physics', subjectCode: 'PHY3210', createdBy: w.ownerA._id }),
      Student.create({
        instituteId: w.A._id,
        branchId: w.a1._id,
        admissionNumber: 'STU-3210',
        firstName: 'Meera',
        lastName: 'Kapoor',
        email: 'meera3210@test.local',
        phone: '9876503210',
        status: 'active',
        createdBy: w.ownerA._id,
      }),
      Tutor.create({
        instituteId: w.A._id,
        tutorCode: 'TUT-3210',
        firstName: 'Vikram',
        lastName: 'Bose',
        email: 'vikram3210@test.local',
        linkedUserId: w.tutorA1._id,
        status: 'active',
        createdBy: w.ownerA._id,
      }),
    ]);

    await Promise.all([
      User.updateOne({ _id: w.studentA1._id }, { $set: { linkedStudentId: stuA1._id } }),
      TutorBranchAssignment.create({
        instituteId: w.A._id,
        tutorId: tutRec._id,
        branchId: w.a1._id,
        status: 'active',
        assignedBy: w.ownerA._id,
      }),
    ]);

    const batch = await Batch.create({
      instituteId: w.A._id,
      branchId: w.a1._id,
      name: 'NEET Alpha',
      batchCode: 'NEET-3210',
      tutors: [{ tutorId: tutRec._id }],
      students: [{ studentId: stuA1._id }],
      status: 'active',
      createdBy: w.ownerA._id,
    });

    const q1 = (
      await http.post('/api/questions', {
        as: w.tutorA1,
        body: {
          subjectId: String(subj._id),
          chapterNumber: 3,
          topic: 'Kinematics',
          questionType: 'single_choice',
          questionText: 'SI unit of acceleration?',
          options: [
            { optionId: 'a1', text: 'm/s^2' },
            { optionId: 'a2', text: 'm/s' },
          ],
          answerKey: { correctOptionIds: ['a1'] },
          explanation: 'Acceleration is velocity change per unit time.',
          marks: 4,
          negativeMarks: 1,
          status: 'published',
        },
      })
    ).body.data.question;

    const q2 = (
      await http.post('/api/questions', {
        as: w.tutorA1,
        body: {
          subjectId: String(subj._id),
          chapterNumber: 3,
          topic: 'Kinematics',
          questionType: 'true_false',
          questionText: 'Velocity is a scalar quantity.',
          options: [
            { optionId: 'true', text: 'True' },
            { optionId: 'false', text: 'False' },
          ],
          answerKey: { correctOptionIds: ['false'] },
          explanation: 'Velocity has magnitude and direction.',
          marks: 2,
          negativeMarks: 0,
          status: 'published',
        },
      })
    ).body.data.question;

    const bank = await QuestionBank.create({
      instituteId: w.A._id,
      name: 'Physics Chapter 3 Bank',
      subjectId: subj._id,
      ownerId: w.tutorA1._id,
      visibility: 'institute',
      status: 'active',
    });
    await QuestionBankItem.create([
      { instituteId: w.A._id, questionBankId: bank._id, questionId: q1._id, order: 1, addedBy: w.tutorA1._id },
      { instituteId: w.A._id, questionBankId: bank._id, questionId: q2._id, order: 2, addedBy: w.tutorA1._id },
    ]);

    // 1. Tutor creates quiz and samples questions from QuestionBank
    const createRes = await http.post('/api/quizzes', {
      as: w.tutorA1,
      body: {
        title: 'Kinematics Checkpoint',
        description: 'Chapter 3 quick check',
        quizType: 'chapter',
        subjectId: String(subj._id),
        chapterNumbers: [3],
        topics: ['Kinematics'],
        visibility: 'batch_restricted',
        batchIds: [String(batch._id)],
        durationMinutes: 15,
        attemptLimit: 1,
        passingMarks: 4,
        scoringPolicy: 'standard',
        resultVisibility: 'immediate_with_explanations',
        showExplanations: true,
        allowReview: true,
      },
    });
    assert.equal(createRes.status, 201);
    const quizId = createRes.body.data.quiz._id;

    const sampleRes = await http.post(`/api/quizzes/${quizId}/sample-pool`, {
      as: w.tutorA1,
      body: {
        questionBankId: String(bank._id),
        subjectId: String(subj._id),
        count: 2,
      },
    });
    assert.equal(sampleRes.status, 200);
    assert.equal(sampleRes.body.data.quiz.questions.length, 2);
    assert.equal(sampleRes.body.data.quiz.totalMarks, 6);

    // 2. Tutor publishes quiz -> Notification dispatched to studentA1
    const pubRes = await http.post(`/api/quizzes/${quizId}/publish`, { as: w.tutorA1 });
    assert.equal(pubRes.status, 200);

    const notifs = await Notification.find({ recipientUserId: w.studentA1._id, 'metadata.quizId': quizId })
      .byTenant(w.A._id)
      .lean();
    assert.equal(notifs.length, 1);

    // 3. Student discovers quiz -> inspects details -> plays -> submits
    const availRes = await http.get('/api/quizzes/available', { as: w.studentA1 });
    assert.equal(availRes.status, 200);
    assert.equal(availRes.body.data.items.some((i) => String(i._id) === String(quizId)), true);

    const detailRes = await http.get(`/api/quizzes/${quizId}/details`, { as: w.studentA1 });
    assert.equal(detailRes.status, 200);
    assert.equal(detailRes.body.data.eligibility.canStart, true);

    const startRes = await http.post(`/api/quizzes/${quizId}/start`, { as: w.studentA1, body: {} });
    assert.equal(startRes.status, 201);
    const attemptId = startRes.body.data.attempt._id;

    const delQ1 = startRes.body.data.questions.find((q) => String(q.questionId) === String(q1._id));
    const delQ2 = startRes.body.data.questions.find((q) => String(q.questionId) === String(q2._id));
    const rightQ1 = delQ1.options.find((o) => o.text === 'm/s^2').optionId;
    const rightQ2 = delQ2.options.find((o) => o.text === 'False').optionId;

    const saveRes = await http.put(`/api/quizzes/${quizId}/attempts/${attemptId}/responses`, {
      as: w.studentA1,
      body: { questionId: String(q1._id), response: { selectedOptionIds: [rightQ1] } },
    });
    assert.equal(saveRes.status, 200);

    const subRes = await http.post(`/api/quizzes/${quizId}/attempts/${attemptId}/submit`, {
      as: w.studentA1,
      body: {
        responses: [{ questionId: String(q2._id), response: { selectedOptionIds: [rightQ2] } }],
      },
    });
    assert.equal(subRes.status, 200);
    assert.equal(subRes.body.data.outcome.scoreSummary.awardedMarks, 6);
    assert.equal(subRes.body.data.outcome.scoreSummary.passed, true);

    // 4. Tutor inspects overview analytics, then closes and archives quiz
    const ovRes = await http.get(`/api/quizzes/${quizId}/overview`, { as: w.tutorA1 });
    assert.equal(ovRes.status, 200);
    assert.equal(ovRes.body.data.participation.totalAttempts, 1);
    assert.equal(ovRes.body.data.participation.passCount, 1);
    assert.equal(ovRes.body.data.questionAnalytics.length, 2);

    const closeRes = await http.post(`/api/quizzes/${quizId}/close`, { as: w.tutorA1 });
    assert.equal(closeRes.status, 200);
    assert.equal(closeRes.body.data.quiz.status, 'closed');

    const archRes = await http.post(`/api/quizzes/${quizId}/archive`, { as: w.ownerA });
    assert.equal(archRes.status, 200);
    assert.equal(archRes.body.data.quiz.status, 'archived');

    // 5. Student also runs self-practice end-to-end
    const spRes = await http.post('/api/quizzes/self-practice', {
      as: w.studentA1,
      body: { title: 'My Kinematics Practice', subjectId: String(subj._id), questionCount: 2 },
    });
    assert.equal(spRes.status, 201);
    const spId = spRes.body.data.quiz._id;
    const spStart = await http.post(`/api/quizzes/${spId}/start`, { as: w.studentA1, body: {} });
    assert.equal(spStart.status, 201);
    const spSubmit = await http.post(`/api/quizzes/${spId}/attempts/${spStart.body.data.attempt._id}/submit`, {
      as: w.studentA1,
      body: {},
    });
    assert.equal(spSubmit.status, 200);
    assert.equal(spSubmit.body.data.outcome.resultsReleased, true);
  });
});
