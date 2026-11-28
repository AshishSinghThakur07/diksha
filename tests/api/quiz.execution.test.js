// tests/api/quiz.execution.test.js
// Module 32 Sprint 06 — Quiz Runtime Execution, Option Masking, Timer Expiry, Retries & Module-31 Scoring.

const { describe, it, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const db = require('../helpers/db');
const api = require('../helpers/api');
const { build } = require('../helpers/world');
const { src } = require('../helpers/server');

const Batch = src('models/Batch');
const Question = src('models/Question');
const Quiz = src('models/Quiz');
const QuizAttempt = src('models/QuizAttempt');
const Student = src('models/Student');
const Subject = src('models/Subject');
const Tutor = src('models/Tutor');
const TutorBranchAssignment = src('models/TutorBranchAssignment');
const User = src('models/User');

let http;
let w;
let stuA1;
let qMcq;
let qFill;
let quizPractice;
let quizScoreOnly;
let quizTimed;

describe('Module 32 Sprint 06 — Quiz Execution, Timer Enforcement & Module-31 Scoring', () => {
  before(async () => {
    await db.connect();
    await db.syncIndexes(Batch, Question, Quiz, QuizAttempt, Student, Subject, Tutor, TutorBranchAssignment, User);
    http = await api.start();
  });

  after(async () => {
    await http.stop();
    await db.disconnect();
  });

  beforeEach(async () => {
    await db.clear();
    w = await build({ subscriptions: true });

    const [subj, st1] = await Promise.all([
      Subject.create({ instituteId: w.A._id, name: 'Chemistry', subjectCode: 'CHM3206', createdBy: w.ownerA._id }),
      Student.create({
        instituteId: w.A._id,
        branchId: w.a1._id,
        admissionNumber: 'STU-3206A',
        firstName: 'Riya',
        lastName: 'Sen',
        email: 'riya3206@test.local',
        phone: '9876503261',
        status: 'active',
        createdBy: w.ownerA._id,
      }),
    ]);
    stuA1 = st1;
    await User.updateOne({ _id: w.studentA1._id }, { $set: { linkedStudentId: stuA1._id } });

    qMcq = (
      await http.post('/api/questions', {
        as: w.ownerA,
        body: {
          subjectId: String(subj._id),
          chapterNumber: 1,
          topic: 'Atomic Structure',
          questionType: 'single_choice',
          questionText: 'Atomic number of Carbon?',
          options: [
            { optionId: 'c1', text: '6' },
            { optionId: 'c2', text: '12' },
          ],
          answerKey: { correctOptionIds: ['c1'] },
          explanation: 'Carbon has 6 protons.',
          marks: 4,
          negativeMarks: 1,
          status: 'published',
        },
      })
    ).body.data.question;

    qFill = (
      await http.post('/api/questions', {
        as: w.ownerA,
        body: {
          subjectId: String(subj._id),
          chapterNumber: 1,
          topic: 'Periodic Table',
          questionType: 'fill_blank',
          questionText: 'Symbol for Gold is [[blank_1]].',
          typeConfig: { blanks: [{ blankId: 'blank_1', label: 'Symbol' }] },
          answerKey: { blankAnswers: [{ blankId: 'blank_1', acceptedAnswers: ['Au'], caseSensitive: false }] },
          explanation: 'Latin Aurum -> Au.',
          marks: 2,
          negativeMarks: 0,
          status: 'published',
        },
      })
    ).body.data.question;

    // 1. No-negative immediate-with-explanations quiz (max 2 attempts)
    const qz1 = (
      await http.post('/api/quizzes', {
        as: w.ownerA,
        body: {
          title: 'Chemistry Revision Quiz',
          visibility: 'institute_wide',
          attemptLimit: 2,
          scoringPolicy: 'no_negative',
          passingMarks: 4,
          randomizeQuestions: true,
          randomizeOptions: true,
          resultVisibility: 'immediate_with_explanations',
          showExplanations: true,
        },
      })
    ).body.data.quiz;
    await http.post(`/api/quizzes/${qz1._id}/questions`, {
      as: w.ownerA,
      body: { items: [{ questionId: qMcq._id }, { questionId: qFill._id }] },
    });
    quizPractice = (await http.post(`/api/quizzes/${qz1._id}/publish`, { as: w.ownerA })).body.data.quiz;

    // 2. Standard negative marking + immediate_score_only
    const qz2 = (
      await http.post('/api/quizzes', {
        as: w.ownerA,
        body: {
          title: 'Negative Marking Check',
          visibility: 'institute_wide',
          attemptLimit: 1,
          scoringPolicy: 'standard',
          resultVisibility: 'immediate_score_only',
          showExplanations: false,
        },
      })
    ).body.data.quiz;
    await http.post(`/api/quizzes/${qz2._id}/questions`, {
      as: w.ownerA,
      body: { items: [{ questionId: qMcq._id }] },
    });
    quizScoreOnly = (await http.post(`/api/quizzes/${qz2._id}/publish`, { as: w.ownerA })).body.data.quiz;

    // 3. Timed quiz
    const qz3 = (
      await http.post('/api/quizzes', {
        as: w.ownerA,
        body: {
          title: 'Timed Blitz',
          visibility: 'institute_wide',
          durationMinutes: 5,
          attemptLimit: 1,
        },
      })
    ).body.data.quiz;
    await http.post(`/api/quizzes/${qz3._id}/questions`, {
      as: w.ownerA,
      body: { items: [{ questionId: qMcq._id }] },
    });
    quizTimed = (await http.post(`/api/quizzes/${qz3._id}/publish`, { as: w.ownerA })).body.data.quiz;
  });

  it('starts/resumes with masked options, blocks unmasked spoofing, grades via Module 31, honors resultVisibility, and auto-submits expired timed quizzes', async () => {
    // 1. Start practice quiz
    const st1 = await http.post(`/api/quizzes/${quizPractice._id}/start`, {
      as: w.studentA1,
      body: { clientStartRequestId: 'req-start-1' },
    });
    assert.equal(st1.status, 201, JSON.stringify(st1.body));
    const att1Id = st1.body.data.attempt._id;

    // Delivery strips keys & masks optionIds as opt_d_*
    const mcqDelivered = st1.body.data.questions.find((q) => String(q.questionId) === String(qMcq._id));
    const fillDelivered = st1.body.data.questions.find((q) => String(q.questionId) === String(qFill._id));
    assert.ok(mcqDelivered && fillDelivered);
    assert.equal(mcqDelivered.snapshotAnswerKey, undefined);
    assert.equal(mcqDelivered.explanation, undefined);
    assert.equal(mcqDelivered.options.every((o) => /^opt_d_[0-9a-f]{8}$/.test(o.optionId)), true);

    // Raw unmasked canonical optionId must be rejected cleanly
    const spoofSave = await http.put(`/api/quizzes/${quizPractice._id}/attempts/${att1Id}/responses`, {
      as: w.studentA1,
      body: { questionId: String(qMcq._id), response: { selectedOptionIds: ['c1'] } },
    });
    assert.equal(spoofSave.status, 400);

    // Save wrong answer on MCQ (0 deducted because no_negative!) & correct fill-blank 'au'
    const wrongMaskedOpt = mcqDelivered.options.find((o) => o.text === '12').optionId;
    const sv1 = await http.put(`/api/quizzes/${quizPractice._id}/attempts/${att1Id}/responses`, {
      as: w.studentA1,
      body: {
        responses: [
          { questionId: String(qMcq._id), response: { selectedOptionIds: [wrongMaskedOpt] }, flaggedForReview: true },
          { questionId: String(qFill._id), response: { blankResponses: { blank_1: 'au' } } },
        ],
      },
    });
    assert.equal(sv1.status, 200);
    assert.equal(sv1.body.data.answeredCount, 2);
    assert.equal(sv1.body.data.markedForReviewCount, 1);

    // Resume returns same attempt & saved state intact
    const res1 = await http.post(`/api/quizzes/${quizPractice._id}/start`, { as: w.studentA1, body: {} });
    assert.equal(res1.status, 200);
    assert.equal(res1.body.data.resumed, true);
    assert.equal(res1.body.data.attempt._id, att1Id);

    // Cannot view result before submitting
    assert.equal(
      (await http.get(`/api/quizzes/${quizPractice._id}/attempts/${att1Id}/result`, { as: w.studentA1 })).status,
      409
    );

    // Submit & verify Module 31 grading under no_negative (MCQ incorrect = 0, Fill = 2 -> total 2/6, passed=false since passingMarks=4)
    const sub1 = await http.post(`/api/quizzes/${quizPractice._id}/attempts/${att1Id}/submit`, {
      as: w.studentA1,
      body: { clientSubmitRequestId: 'sub-1' },
    });
    assert.equal(sub1.status, 200, JSON.stringify(sub1.body));
    const out1 = sub1.body.data.outcome;
    assert.equal(out1.resultsReleased, true);
    assert.equal(out1.scoreSummary.awardedMarks, 2);
    assert.equal(out1.scoreSummary.maximumMarks, 6);
    assert.equal(out1.scoreSummary.negativeMarksDeducted, 0);
    assert.equal(out1.scoreSummary.passed, false);
    assert.equal(out1.questionBreakdown.length, 2);
    assert.equal(out1.questionBreakdown.some((b) => b.explanation === 'Carbon has 6 protons.'), true);

    // Attempt #2 succeeds (retry!) with full marks 6/6, attempt #3 hits ATTEMPT_LIMIT_REACHED
    const st2 = await http.post(`/api/quizzes/${quizPractice._id}/start`, { as: w.studentA1, body: {} });
    assert.equal(st2.status, 201);
    const att2Id = st2.body.data.attempt._id;
    const mcqDel2 = st2.body.data.questions.find((q) => String(q.questionId) === String(qMcq._id));
    const rightMasked2 = mcqDel2.options.find((o) => o.text === '6').optionId;
    const sub2 = await http.post(`/api/quizzes/${quizPractice._id}/attempts/${att2Id}/submit`, {
      as: w.studentA1,
      body: {
        responses: [
          { questionId: String(qMcq._id), response: { selectedOptionIds: [rightMasked2] } },
          { questionId: String(qFill._id), response: { blankResponses: { blank_1: 'AU' } } },
        ],
      },
    });
    assert.equal(sub2.status, 200);
    assert.equal(sub2.body.data.outcome.scoreSummary.awardedMarks, 6);
    assert.equal(sub2.body.data.outcome.scoreSummary.passed, true);

    const st3 = await http.post(`/api/quizzes/${quizPractice._id}/start`, { as: w.studentA1, body: {} });
    assert.equal(st3.status, 409);
    assert.equal(st3.body.code, 'ATTEMPT_LIMIT_REACHED');

    // 2. Standard negative marking + immediate_score_only hides breakdown/explanations
    const sNeg = await http.post(`/api/quizzes/${quizScoreOnly._id}/start`, { as: w.studentA1, body: {} });
    const negAttId = sNeg.body.data.attempt._id;
    const wrongNegOpt = sNeg.body.data.questions[0].options.find((o) => o.text === '12').optionId;
    const subNeg = await http.post(`/api/quizzes/${quizScoreOnly._id}/attempts/${negAttId}/submit`, {
      as: w.studentA1,
      body: { responses: [{ questionId: String(qMcq._id), response: { selectedOptionIds: [wrongNegOpt] } }] },
    });
    assert.equal(subNeg.status, 200);
    assert.equal(subNeg.body.data.outcome.scoreSummary.awardedMarks, -1);
    assert.equal(subNeg.body.data.outcome.scoreSummary.negativeMarksDeducted, 1);
    assert.deepEqual(subNeg.body.data.outcome.questionBreakdown, []);

    // 3. Timed expiry auto-submits expired active attempts on save
    const stT = await http.post(`/api/quizzes/${quizTimed._id}/start`, { as: w.studentA1, body: {} });
    const tAttId = stT.body.data.attempt._id;
    const rightTimedOpt = stT.body.data.questions[0].options.find((o) => o.text === '6').optionId;
    await http.put(`/api/quizzes/${quizTimed._id}/attempts/${tAttId}/responses`, {
      as: w.studentA1,
      body: { questionId: String(qMcq._id), response: { selectedOptionIds: [rightTimedOpt] } },
    });
    await QuizAttempt.collection.updateOne(
      { _id: QuizAttempt.base.Types.ObjectId.createFromHexString(tAttId) },
      { $set: { expiresAt: new Date(Date.now() - 20000) } }
    );
    const lateSave = await http.put(`/api/quizzes/${quizTimed._id}/attempts/${tAttId}/responses`, {
      as: w.studentA1,
      body: { questionId: String(qMcq._id), response: { selectedOptionIds: [rightTimedOpt] } },
    });
    assert.equal(lateSave.status, 409);
    assert.equal(lateSave.body.code, 'QUIZ_ATTEMPT_EXPIRED');

    const resAuto = await http.get(`/api/quizzes/${quizTimed._id}/attempts/${tAttId}/result`, { as: w.studentA1 });
    assert.equal(resAuto.status, 200);
    assert.equal(resAuto.body.data.outcome.status, 'auto_submitted');
    assert.equal(resAuto.body.data.outcome.scoreSummary.awardedMarks, 4);
  });
});
