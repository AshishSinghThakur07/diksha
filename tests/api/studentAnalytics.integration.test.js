// tests/api/studentAnalytics.integration.test.js
// Module 34 Sprint 10 — Full End-to-End Student Performance Analytics Integration Verification.

const { describe, it, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const db = require('../helpers/db');
const api = require('../helpers/api');
const { build } = require('../helpers/world');
const f = require('../helpers/factories');
const { src } = require('../helpers/server');

const Assessment = src('models/Assessment');
const AssessmentAttempt = src('models/AssessmentAttempt');
const AssessmentEvaluation = src('models/AssessmentEvaluation');
const AttendanceSession = src('models/AttendanceSession');
const Batch = src('models/Batch');
const Parent = src('models/Parent');
const Question = src('models/Question');
const QuestionEvaluation = src('models/QuestionEvaluation');
const Quiz = src('models/Quiz');
const QuizAttempt = src('models/QuizAttempt');
const Result = src('models/Result');
const ResultAuditHistory = src('models/ResultAuditHistory');
const Student = src('models/Student');
const StudentAnalyticsSnapshot = src('models/StudentAnalyticsSnapshot');
const StudentGuardian = src('models/StudentGuardian');
const Subject = src('models/Subject');
const Tutor = src('models/Tutor');
const TutorBranchAssignment = src('models/TutorBranchAssignment');
const User = src('models/User');

let http;
let w;

describe('Module 34 Sprint 10 — End-to-End Student Performance Analytics Integration', () => {
  before(async () => {
    await db.connect();
    await db.syncIndexes(
      Assessment,
      AssessmentAttempt,
      AssessmentEvaluation,
      AttendanceSession,
      Batch,
      Parent,
      Question,
      QuestionEvaluation,
      Quiz,
      QuizAttempt,
      Result,
      ResultAuditHistory,
      Student,
      StudentAnalyticsSnapshot,
      StudentGuardian,
      Subject,
      Tutor,
      TutorBranchAssignment,
      User
    );
    http = await api.start();
  });

  after(async () => {
    await http.stop();
    await db.disconnect();
  });

  beforeEach(async () => {
    await db.clear();
    w = await build({ subscriptions: true });
  });

  it('aggregates Attendance + Evaluation + Quiz + Published Result pipelines cohesively across Student, Parent & Tutor', async () => {
    const [subj, parentDoc, stuDoc, tutDoc] = await Promise.all([
      Subject.create({ instituteId: w.A._id, name: 'Chemistry', subjectCode: 'CHM3410', createdBy: w.ownerA._id }),
      f.createParent(w.A._id, { firstName: 'Nandini', lastName: 'Roy', phone: '9876503410' }),
      f.createStudent(w.A._id, w.a1._id, { firstName: 'Aryan', lastName: 'Roy', admissionNumber: 'ADM-3410' }),
      Tutor.create({
        instituteId: w.A._id,
        tutorCode: 'TUT-3410',
        firstName: 'Deepak',
        lastName: 'Sen',
        email: 'deepak3410@test.local',
        linkedUserId: w.tutorA1._id,
        status: 'active',
        createdBy: w.ownerA._id,
      }),
    ]);

    await Promise.all([
      User.updateOne({ _id: w.studentA1._id }, { $set: { linkedStudentId: stuDoc._id } }),
      http.post(`/api/parents/${parentDoc._id}/account-link`, {
        as: w.ownerA,
        body: { userId: String(w.parentA1._id) },
      }),
      f.createGuardianLink(w.A._id, stuDoc._id, parentDoc._id, { relationshipType: 'MOTHER', isPrimary: true }),
      TutorBranchAssignment.create({
        instituteId: w.A._id,
        tutorId: tutDoc._id,
        branchId: w.a1._id,
        status: 'active',
        assignedBy: w.ownerA._id,
      }),
    ]);

    const batch = await Batch.create({
      instituteId: w.A._id,
      branchId: w.a1._id,
      name: 'Chem Scholars',
      batchCode: 'CHM-3410',
      tutors: [{ tutorId: tutDoc._id }],
      students: [{ studentId: stuDoc._id }],
      status: 'active',
      createdBy: w.ownerA._id,
    });

    // 3 attendance sessions (100% attendance)
    await AttendanceSession.create([
      {
        instituteId: w.A._id,
        branchId: w.a1._id,
        batchId: batch._id,
        attendanceDate: new Date('2026-10-01T00:00:00Z'),
        dateKey: '2026-10-01',
        records: [{ studentId: stuDoc._id, status: 'present' }],
        createdBy: w.ownerA._id,
        updatedBy: w.ownerA._id,
      },
      {
        instituteId: w.A._id,
        branchId: w.a1._id,
        batchId: batch._id,
        attendanceDate: new Date('2026-10-02T00:00:00Z'),
        dateKey: '2026-10-02',
        records: [{ studentId: stuDoc._id, status: 'present' }],
        createdBy: w.ownerA._id,
        updatedBy: w.ownerA._id,
      },
      {
        instituteId: w.A._id,
        branchId: w.a1._id,
        batchId: batch._id,
        attendanceDate: new Date('2026-10-03T00:00:00Z'),
        dateKey: '2026-10-03',
        records: [{ studentId: stuDoc._id, status: 'present' }],
        createdBy: w.ownerA._id,
        updatedBy: w.ownerA._id,
      },
    ]);

    const assess = await Assessment.create({
      instituteId: w.A._id,
      branchId: w.a1._id,
      subjectId: subj._id,
      batchIds: [batch._id],
      title: 'Thermodynamics Test',
      totalMarks: 20,
      passingMarks: 8,
      status: 'closed',
      createdBy: w.tutorA1._id,
    });

    const att = await AssessmentAttempt.create({
      instituteId: w.A._id,
      branchId: w.a1._id,
      assessmentId: assess._id,
      studentId: stuDoc._id,
      startedByUserId: w.studentA1._id,
      attemptNumber: 1,
      attemptSeed: 'int3410',
      expiresAt: new Date(Date.now() + 3600_000),
      status: 'submitted',
      totalQuestions: 1,
      assessmentSnapshot: {
        title: assess.title,
        assessmentType: 'class_test',
        durationMinutes: 30,
        totalMarks: 20,
        passingMarks: 8,
        questionCount: 1,
        orderedItems: [],
      },
      createdBy: w.studentA1._id,
      updatedBy: w.studentA1._id,
    });

    const q = await Question.create({
      instituteId: w.A._id,
      subjectId: subj._id,
      chapterNumber: 1,
      topic: 'Enthalpy',
      difficulty: 'medium',
      questionType: 'single_choice',
      questionText: 'Enthalpy unit?',
      options: [{ optionId: 'a', text: 'kJ/mol' }, { optionId: 'b', text: 'mol/s' }],
      answerKey: { correctOptionIds: ['a'] },
      marks: 20,
      createdBy: w.tutorA1._id,
    });

    const ev = await AssessmentEvaluation.create({
      instituteId: w.A._id,
      branchId: w.a1._id,
      assessmentId: assess._id,
      attemptId: att._id,
      studentId: stuDoc._id,
      attemptNumber: 1,
      totalMarks: 20,
      maximumMarks: 20,
      percentage: 100,
      passed: true,
      totalQuestions: 1,
      evaluationStatus: 'evaluated',
      createdBy: w.tutorA1._id,
      updatedBy: w.tutorA1._id,
    });

    await QuestionEvaluation.create({
      instituteId: w.A._id,
      evaluationId: ev._id,
      attemptId: att._id,
      assessmentId: assess._id,
      studentId: stuDoc._id,
      questionId: q._id,
      order: 1,
      questionType: 'single_choice',
      status: 'correct',
      awardedMarks: 20,
      maximumMarks: 20,
      isCorrect: true,
      createdBy: w.tutorA1._id,
      updatedBy: w.tutorA1._id,
    });

    // Consolidate -> Finalize -> Publish Assessment Result
    const conA = await http.post(`/api/results/consolidate/assessment/${assess._id}`, {
      as: w.tutorA1,
      body: {},
    });
    const resAId = conA.body.data.resultIds[0];
    await http.post(`/api/results/${resAId}/finalize`, { as: w.tutorA1, body: {} });
    await http.post(`/api/results/${resAId}/publish`, { as: w.ownerA, body: {} });

    // Also add an official Quiz + Result (80%) to observe progression + multi-source aggregation
    const quiz = await Quiz.create({
      instituteId: w.A._id,
      branchId: w.a1._id,
      subjectId: subj._id,
      batchIds: [batch._id],
      title: 'Entropy Quiz',
      totalMarks: 10,
      status: 'closed',
      createdBy: w.tutorA1._id,
    });
    await QuizAttempt.create({
      instituteId: w.A._id,
      branchId: w.a1._id,
      quizId: quiz._id,
      studentId: stuDoc._id,
      startedByUserId: w.studentA1._id,
      attemptNumber: 1,
      attemptSeed: 'qz3410',
      totalQuestions: 1,
      status: 'submitted',
      quizSnapshot: { title: quiz.title, quizType: 'practice', totalMarks: 10 },
      scoreSummary: { awardedMarks: 8, maximumMarks: 10, percentage: 80, passed: true },
      createdBy: w.studentA1._id,
      updatedBy: w.studentA1._id,
    });

    const conQ = await http.post(`/api/results/consolidate/quiz/${quiz._id}`, {
      as: w.tutorA1,
      body: {},
    });
    const resQId = conQ.body.data.resultIds[0];
    await http.post(`/api/results/${resQId}/finalize`, { as: w.tutorA1, body: {} });
    await http.post(`/api/results/${resQId}/publish`, { as: w.ownerA, body: {} });

    // Verify Student, Parent & Tutor dashboards all agree
    const [stuDash, parDash, tutDash] = await Promise.all([
      http.get('/api/student-analytics/me', { as: w.studentA1 }),
      http.get(`/api/student-analytics/children/${stuDoc._id}`, { as: w.parentA1 }),
      http.get(`/api/student-analytics/students/${stuDoc._id}`, { as: w.tutorA1 }),
    ]);

    for (const resp of [stuDash, parDash, tutDash]) {
      assert.equal(resp.status, 200);
      const d = resp.body.data;
      assert.equal(d.overview.officialOverview.completedResultsCount, 2);
      assert.equal(d.overview.officialOverview.averagePercentage, 90);
      assert.equal(d.subjects[0].subjectName, 'Chemistry');
      assert.equal(d.trends.series.length, 2);
      assert.equal(d.trends.attendanceCorrelation.available, true);
      assert.equal(d.trends.attendanceCorrelation.attendancePercentage, 100);
      assert.equal(d.questionAnalytics.questionTypes[0].accuracyRate, 100);
    }
  });
});
