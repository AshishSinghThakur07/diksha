// tests/api/studentAnalytics.questionTypes.test.js
// Module 34 Sprint 06 — Question-Type, Difficulty-Level, Topic Accuracy & Minimum Observation Rule Tests.

const { describe, it, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const db = require('../helpers/db');
const { build } = require('../helpers/world');
const f = require('../helpers/factories');
const { src } = require('../helpers/server');

const Assessment = src('models/Assessment');
const AssessmentAttempt = src('models/AssessmentAttempt');
const AssessmentEvaluation = src('models/AssessmentEvaluation');
const Question = src('models/Question');
const QuestionEvaluation = src('models/QuestionEvaluation');
const Quiz = src('models/Quiz');
const QuizAttempt = src('models/QuizAttempt');
const Result = src('models/Result');
const Student = src('models/Student');
const Subject = src('models/Subject');
const qAnalytics = src('services/analytics/studentQuestionAnalytics.service');

let w;
let stuA1;
let subChem;
let evalId;
let attId;

describe('Module 34 Sprint 06 — Question-Type, Difficulty & Topic Analytics', () => {
  before(async () => {
    await db.connect();
    await db.syncIndexes(
      Assessment,
      AssessmentAttempt,
      AssessmentEvaluation,
      Question,
      QuestionEvaluation,
      Quiz,
      QuizAttempt,
      Result,
      Student,
      Subject
    );
  });

  after(async () => {
    await db.disconnect();
  });

  beforeEach(async () => {
    await db.clear();
    w = await build({ subscriptions: true });

    [subChem, stuA1] = await Promise.all([
      Subject.create({ instituteId: w.A._id, name: 'Chemistry', subjectCode: 'CHM3406', createdBy: w.ownerA._id }),
      f.createStudent(w.A._id, w.a1._id, { firstName: 'Tara', lastName: 'Sen', admissionNumber: 'ADM-3406' }),
    ]);

    const assess = await Assessment.create({
      instituteId: w.A._id,
      branchId: w.a1._id,
      subjectId: subChem._id,
      title: 'Organic Check',
      totalMarks: 20,
      status: 'closed',
      createdBy: w.ownerA._id,
    });

    const att = await AssessmentAttempt.create({
      instituteId: w.A._id,
      branchId: w.a1._id,
      assessmentId: assess._id,
      studentId: stuA1._id,
      startedByUserId: w.studentA1._id,
      attemptNumber: 1,
      attemptSeed: 'qt1',
      expiresAt: new Date(Date.now() + 3600_000),
      status: 'submitted',
      totalQuestions: 4,
      assessmentSnapshot: {
        title: assess.title,
        assessmentType: 'class_test',
        durationMinutes: 30,
        totalMarks: 20,
        passingMarks: 8,
        questionCount: 4,
        orderedItems: [],
      },
      createdBy: w.studentA1._id,
      updatedBy: w.studentA1._id,
    });
    attId = att._id;

    const ev = await AssessmentEvaluation.create({
      instituteId: w.A._id,
      branchId: w.a1._id,
      assessmentId: assess._id,
      attemptId: att._id,
      studentId: stuA1._id,
      attemptNumber: 1,
      totalMarks: 12,
      maximumMarks: 20,
      percentage: 60,
      passed: true,
      totalQuestions: 4,
      evaluationStatus: 'evaluated',
      createdBy: w.ownerA._id,
      updatedBy: w.ownerA._id,
    });
    evalId = ev._id;

    const questions = await Question.create([
      {
        instituteId: w.A._id,
        subjectId: subChem._id,
        chapterNumber: 1,
        topic: 'Alkanes',
        difficulty: 'easy',
        questionType: 'single_choice',
        questionText: 'Alkane Question 1',
        options: [{ optionId: 'a', text: 'A' }, { optionId: 'b', text: 'B' }],
        answerKey: { correctOptionIds: ['a'] },
        marks: 4,
        createdBy: w.ownerA._id,
      },
      {
        instituteId: w.A._id,
        subjectId: subChem._id,
        chapterNumber: 1,
        topic: 'Alkanes',
        difficulty: 'easy',
        questionType: 'single_choice',
        questionText: 'Alkane Question 2',
        options: [{ optionId: 'a', text: 'A' }, { optionId: 'b', text: 'B' }],
        answerKey: { correctOptionIds: ['a'] },
        marks: 4,
        createdBy: w.ownerA._id,
      },
      {
        instituteId: w.A._id,
        subjectId: subChem._id,
        chapterNumber: 1,
        topic: 'Alkanes',
        difficulty: 'medium',
        questionType: 'single_choice',
        questionText: 'Alkane Question 3',
        options: [{ optionId: 'a', text: 'A' }, { optionId: 'b', text: 'B' }],
        answerKey: { correctOptionIds: ['a'] },
        marks: 4,
        createdBy: w.ownerA._id,
      },
      {
        instituteId: w.A._id,
        subjectId: subChem._id,
        chapterNumber: 2,
        topic: 'Polymers',
        difficulty: 'hard',
        questionType: 'fill_blank',
        questionText: 'Q4 [[b1]]',
        typeConfig: { blanks: [{ blankId: 'b1' }] },
        answerKey: { blankAnswers: [{ blankId: 'b1', acceptedAnswers: ['PVC'] }] },
        marks: 8,
        createdBy: w.ownerA._id,
      },
    ]);

    await QuestionEvaluation.create([
      {
        instituteId: w.A._id,
        evaluationId: evalId,
        attemptId: attId,
        assessmentId: assess._id,
        studentId: stuA1._id,
        questionId: questions[0]._id,
        order: 1,
        questionType: 'single_choice',
        status: 'correct',
        awardedMarks: 4,
        maximumMarks: 4,
        isCorrect: true,
        createdBy: w.ownerA._id,
        updatedBy: w.ownerA._id,
      },
      {
        instituteId: w.A._id,
        evaluationId: evalId,
        attemptId: attId,
        assessmentId: assess._id,
        studentId: stuA1._id,
        questionId: questions[1]._id,
        order: 2,
        questionType: 'single_choice',
        status: 'correct',
        awardedMarks: 4,
        maximumMarks: 4,
        isCorrect: true,
        createdBy: w.ownerA._id,
        updatedBy: w.ownerA._id,
      },
      {
        instituteId: w.A._id,
        evaluationId: evalId,
        attemptId: attId,
        assessmentId: assess._id,
        studentId: stuA1._id,
        questionId: questions[2]._id,
        order: 3,
        questionType: 'single_choice',
        status: 'correct',
        awardedMarks: 4,
        maximumMarks: 4,
        isCorrect: true,
        createdBy: w.ownerA._id,
        updatedBy: w.ownerA._id,
      },
      {
        instituteId: w.A._id,
        evaluationId: evalId,
        attemptId: attId,
        assessmentId: assess._id,
        studentId: stuA1._id,
        questionId: questions[3]._id,
        order: 4,
        questionType: 'fill_blank',
        status: 'incorrect',
        awardedMarks: 0,
        maximumMarks: 8,
        isCorrect: false,
        createdBy: w.ownerA._id,
        updatedBy: w.ownerA._id,
      },
    ]);

    await Result.create({
      instituteId: w.A._id,
      branchId: w.a1._id,
      assessmentId: assess._id,
      evaluationId: evalId,
      attemptId: attId,
      studentId: stuA1._id,
      sourceType: 'assessment',
      sourceKey: 'qt-pub-1',
      title: assess.title,
      obtainedMarks: 12,
      maximumMarks: 20,
      percentage: 60,
      passed: true,
      status: 'published',
      publishedAt: new Date(),
      createdBy: w.ownerA._id,
      updatedBy: w.ownerA._id,
    });
  });

  it('computes question-type, difficulty, and minimum-observation topic indicators accurately', async () => {
    const out = await qAnalytics.getQuestionTypeDifficultyAndTopicAnalytics({
      instituteId: w.A._id,
      studentId: stuA1._id,
      isStaff: false,
    });

    const single = out.questionTypes.find((q) => q.questionType === 'single_choice');
    const fill = out.questionTypes.find((q) => q.questionType === 'fill_blank');
    assert.equal(single.questionCount, 3);
    assert.equal(single.accuracyRate, 100);
    assert.equal(fill.questionCount, 1);
    assert.equal(fill.accuracyRate, 0);

    const easy = out.difficultyLevels.find((d) => d.difficulty === 'easy');
    const hard = out.difficultyLevels.find((d) => d.difficulty === 'hard');
    assert.equal(easy.accuracyRate, 100);
    assert.equal(hard.accuracyRate, 0);

    const alkanes = out.topics.find((t) => t.topic === 'Alkanes');
    const polymers = out.topics.find((t) => t.topic === 'Polymers');
    assert.equal(alkanes.indicator, 'strength'); // 3 questions >= 75%
    assert.equal(polymers.indicator, 'insufficient_data'); // only 1 question -> not flagged as focus_area prematurely!
    assert.equal(out.strengths.length, 1);
    assert.equal(out.focusAreas.length, 0);
  });
});
