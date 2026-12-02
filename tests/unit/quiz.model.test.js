const records = require('../helpers/academicRecords');
// tests/unit/quiz.model.test.js
// Module 32 Sprint 02 — Quiz & QuizAttempt Models, Partial Unique Active Locks, Self-Practice & Key Secrecy Tests.

const { describe, it, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const db = require('../helpers/db');
const { build } = require('../helpers/world');
const { src } = require('../helpers/server');

const Quiz = src('models/Quiz');
const QuizAttempt = src('models/QuizAttempt');

let w;

describe('Module 32 Sprint 02 — Quiz & QuizAttempt Schema Constraints & Indexes', () => {
  before(async () => {
    await db.connect();
    await db.syncIndexes(Quiz, QuizAttempt);
  });

  after(async () => {
    await db.disconnect();
  });

  beforeEach(async () => {
    await db.clear();
    w = await build({ subscriptions: true });
  });

  it('validates Quiz domain rules, strips snapshotAnswerKey/snapshotExplanation on toSafeJSON, and enforces active attempt uniqueness', async () => {
    const qId = new Quiz.base.Types.ObjectId();
    const { _id: stuId } = await records.student(w.A._id,w.a1._id);

    const quizDoc = await Quiz.create({
      instituteId: w.A._id,
      branchId: w.a1._id,
      title: 'Electrostatics Rapid Quiz',
      quizType: 'chapter',
      chapterNumbers: [1],
      topics: ['Coulomb Law'],
      visibility: 'batch_restricted',
      questions: [
        {
          questionId: qId,
          order: 1,
          questionType: 'single_choice',
          marks: 2,
          negativeMarks: 0.5,
          questionSnapshot: { questionText: 'Unit of charge?', options: [{ optionId: 'o1', text: 'Coulomb' }] },
          snapshotAnswerKey: { correctOptionIds: ['o1'] },
          snapshotExplanation: 'SI unit is Coulomb.',
        },
      ],
      questionCount: 1,
      totalMarks: 2,
      passingMarks: 1,
      durationMinutes: null,
      attemptLimit: 0,
      status: 'published',
      createdBy: w.ownerA._id,
    });

    const safe = quizDoc.toSafeJSON({ includeAnswerKey: false });
    assert.equal(safe.questions[0].snapshotAnswerKey, undefined);
    assert.equal(safe.questions[0].snapshotExplanation, undefined);

    const withKeys = quizDoc.toSafeJSON({ includeAnswerKey: true });
    assert.deepEqual(withKeys.questions[0].snapshotAnswerKey.correctOptionIds, ['o1']);

    // Self-practice quiz requires ownerStudentId
    await assert.rejects(
      () =>
        Quiz.create({
          instituteId: w.A._id,
          title: 'Missing Student Self Practice',
          quizType: 'self_practice',
          isSelfPractice: true,
          createdBy: w.studentA1._id,
        }),
      /must belong to an owning student/i
    );

    // Passing marks exceeding totalMarks rejected
    await assert.rejects(
      () =>
        Quiz.create({
          instituteId: w.A._id,
          title: 'Bad Passing Marks',
          totalMarks: 5,
          passingMarks: 10,
          createdBy: w.ownerA._id,
        }),
      /exceed total marks/i
    );

    // Partial unique index enforces max one in_progress QuizAttempt per student per quiz
    await QuizAttempt.create({
      instituteId: w.A._id,
      branchId: w.a1._id,
      quizId: quizDoc._id,
      studentId: stuId,
      startedByUserId: w.studentA1._id,
      attemptNumber: 1,
      attemptSeed: 'seed-3202',
      quizSnapshot: { title: quizDoc.title, quizType: 'chapter', totalMarks: 2 },
      totalQuestions: 1,
      status: 'in_progress',
    });

    await assert.rejects(
      () =>
        QuizAttempt.create({
          instituteId: w.A._id,
          branchId: w.a1._id,
          quizId: quizDoc._id,
          studentId: stuId,
          startedByUserId: w.studentA1._id,
          attemptNumber: 2,
          attemptSeed: 'seed-3202b',
          quizSnapshot: { title: quizDoc.title, quizType: 'chapter', totalMarks: 2 },
          totalQuestions: 1,
          status: 'in_progress',
        }),
      (err) => err && err.code === 11000
    );
  });
});
