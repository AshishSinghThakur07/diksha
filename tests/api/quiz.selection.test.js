// tests/api/quiz.selection.test.js
// Module 32 Sprint 04 — Manual Question Selection, Seeded Pool Sampling, Private Bank Protection & Self-Practice Quizzes.

const { describe, it, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const db = require('../helpers/db');
const api = require('../helpers/api');
const { build } = require('../helpers/world');
const f = require('../helpers/factories');
const { src } = require('../helpers/server');

const Batch = src('models/Batch');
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

let http;
let w;
let subjectMath;
let stu1;
let stu2User;
let qPub1;
let qPub2;
let qPrivateBankOnly;

describe('Module 32 Sprint 04 — Quiz Question Selection, Pool Sampling & Self-Practice Builder', () => {
  before(async () => {
    await db.connect();
    await db.syncIndexes(Batch, Question, QuestionBank, QuestionBankItem, Quiz, QuizAttempt, Student, Subject, Tutor, TutorBranchAssignment, User);
    http = await api.start();
  });

  after(async () => {
    await http.stop();
    await db.disconnect();
  });

  beforeEach(async () => {
    await db.clear();
    w = await build({ subscriptions: true });

    const [s, st1, st2, u2] = await Promise.all([
      Subject.create({ instituteId: w.A._id, name: 'Algebra', subjectCode: 'ALG3204', createdBy: w.ownerA._id }),
      Student.create({
        instituteId: w.A._id,
        branchId: w.a1._id,
        admissionNumber: 'STU-3204A',
        firstName: 'Aarav',
        lastName: 'Jain',
        email: 'aarav3204@test.local',
        phone: '9876503211',
        status: 'active',
        createdBy: w.ownerA._id,
      }),
      Student.create({
        instituteId: w.A._id,
        branchId: w.a1._id,
        admissionNumber: 'STU-3204B',
        firstName: 'Mira',
        lastName: 'Seth',
        email: 'mira3204@test.local',
        phone: '9876503212',
        status: 'active',
        createdBy: w.ownerA._id,
      }),
      f.createUser(w.A._id, 'student'),
    ]);
    subjectMath = s;
    stu1 = st1;
    stu2User = u2;

    await Promise.all([
      User.updateOne({ _id: w.studentA1._id }, { $set: { linkedStudentId: st1._id } }),
      User.updateOne({ _id: stu2User._id }, { $set: { linkedStudentId: st2._id } }),
    ]);

    qPub1 = (
      await http.post('/api/questions', {
        as: w.ownerA,
        body: {
          subjectId: String(subjectMath._id),
          chapterNumber: 1,
          topic: 'Quadratics',
          questionType: 'single_choice',
          questionText: 'Discriminant of ax^2+bx+c=0?',
          options: [{ optionId: '1', text: 'b^2 - 4ac' }, { optionId: '2', text: 'b^2 + 4ac' }],
          answerKey: { correctOptionIds: ['1'] },
          marks: 2,
          status: 'published',
        },
      })
    ).body.data.question;

    qPub2 = (
      await http.post('/api/questions', {
        as: w.ownerA,
        body: {
          subjectId: String(subjectMath._id),
          chapterNumber: 1,
          topic: 'Quadratics',
          questionType: 'numerical',
          questionText: 'Sum of roots of x^2 - 5x + 6 = 0?',
          typeConfig: { numerical: { unit: '', decimalPrecision: 0 } },
          answerKey: { numericalKey: { comparisonMode: 'exact_tolerance', exactValue: 5, tolerance: 0 } },
          marks: 3,
          status: 'published',
        },
      })
    ).body.data.question;

    qPrivateBankOnly = (
      await http.post('/api/questions', {
        as: w.ownerA,
        body: {
          subjectId: String(subjectMath._id),
          chapterNumber: 1,
          topic: 'Quadratics',
          questionType: 'single_choice',
          questionText: 'Secret Final Exam Q?',
          options: [{ optionId: 'x', text: 'Yes' }, { optionId: 'y', text: 'No' }],
          answerKey: { correctOptionIds: ['x'] },
          marks: 4,
          status: 'published',
        },
      })
    ).body.data.question;

    const privBank = await QuestionBank.create({
      instituteId: w.A._id,
      name: 'Confidential Exam Bank',
      subjectId: subjectMath._id,
      ownerId: w.ownerA._id,
      visibility: 'private',
      questionCount: 1,
      createdBy: w.ownerA._id,
    });
    await QuestionBankItem.create({
      instituteId: w.A._id,
      questionBankId: privBank._id,
      questionId: qPrivateBankOnly._id,
      addedBy: w.ownerA._id,
    });
  });

  it('selects/removes/samples questions into immutable snapshots and generates isolated self-practice quizzes without private banks or key leaks', async () => {
    const qz = (
      await http.post('/api/quizzes', {
        as: w.ownerA,
        body: {
          branchId: String(w.a1._id),
          subjectId: String(subjectMath._id),
          visibility: 'branch_wide',
          title: 'Algebra Practice Quiz',
          chapterNumbers: [1],
        },
      })
    ).body.data.quiz;

    // Select Q1 & Q2 manually with mark override on Q1
    const sel = await http.post(`/api/quizzes/${qz._id}/questions`, {
      as: w.ownerA,
      body: { items: [{ questionId: qPub1._id, marks: 4 }, { questionId: qPub2._id }] },
    });
    assert.equal(sel.status, 200);
    assert.equal(sel.body.data.quiz.questionCount, 2);
    assert.equal(sel.body.data.quiz.totalMarks, 7);

    // Edit source Q1 later -> Quiz snapshot stays isolated
    await http.patch(`/api/questions/${qPub1._id}`, {
      as: w.ownerA,
      body: { questionText: 'Mutated question stem v2' },
    });
    const afterEdit = await http.get(`/api/quizzes/${qz._id}`, { as: w.ownerA });
    assert.equal(afterEdit.body.data.quiz.questions[0].questionSnapshot.questionText, 'Discriminant of ax^2+bx+c=0?');

    // Remove Q2 & sample reproducibly from pool
    const rem = await http.delete(`/api/quizzes/${qz._id}/questions/${qPub2._id}`, { as: w.ownerA });
    assert.equal(rem.status, 200);
    assert.equal(rem.body.data.quiz.questionCount, 1);

    const samp = await http.post(`/api/quizzes/${qz._id}/sample-pool`, {
      as: w.ownerA,
      body: { subjectId: String(subjectMath._id), count: 2, seed: 'fixed-seed-32' },
    });
    assert.equal(samp.status, 200);
    assert.ok(samp.body.data.sampledCount >= 1);

    // Student generates self-practice quiz -> draws ONLY from non-private published pool, ZERO answer keys exposed
    const sp = await http.post('/api/quizzes/self-practice', {
      as: w.studentA1,
      body: {
        subjectId: String(subjectMath._id),
        chapterNumbers: [1],
        topics: ['Quadratics'],
        questionCount: 5,
      },
    });
    assert.equal(sp.status, 201, JSON.stringify(sp.body));
    const spQuiz = sp.body.data.quiz;
    assert.equal(spQuiz.isSelfPractice, true);
    assert.equal(spQuiz.questions.some((q) => String(q.questionId) === String(qPrivateBankOnly._id)), false);
    assert.equal(spQuiz.questions.every((q) => q.snapshotAnswerKey === undefined && q.snapshotExplanation === undefined), true);

    // Student 2 cannot inspect Student 1's private self-practice quiz
    const peerRead = await http.get(`/api/quizzes/${spQuiz._id}`, { as: stu2User });
    assert.equal(peerRead.status, 404);

    // Teacher cannot create student-only self-practice quiz (403)
    const staffSp = await http.post('/api/quizzes/self-practice', {
      as: w.tutorA1,
      body: { subjectId: String(subjectMath._id), questionCount: 2 },
    });
    assert.equal(staffSp.status, 403);
    assert.ok(stu1._id);
  });
});
