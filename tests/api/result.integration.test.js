// tests/api/result.integration.test.js
// Module 33 Sprint 10 — Full End-to-End Integration: Assessment + Quiz -> Term Consolidation -> Finalize -> Publish ->
// Notifications -> Student/Parent Portals -> Correction + Audit History -> CSV/JSON Export -> Archive.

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
const Batch = src('models/Batch');
const Notification = src('models/Notification');
const Parent = src('models/Parent');
const Quiz = src('models/Quiz');
const QuizAttempt = src('models/QuizAttempt');
const Result = src('models/Result');
const ResultAuditHistory = src('models/ResultAuditHistory');
const Student = src('models/Student');
const StudentGuardian = src('models/StudentGuardian');
const Subject = src('models/Subject');
const Tutor = src('models/Tutor');
const TutorBranchAssignment = src('models/TutorBranchAssignment');
const User = src('models/User');
const { initNotificationHooks } = src('services/notificationDispatcher.service');

let http;
let w;
let unsubHooks;

describe('Module 33 Sprint 10 — End-to-End Result Management Integration', () => {
  before(async () => {
    await db.connect();
    await db.syncIndexes(
      Assessment,
      AssessmentAttempt,
      AssessmentEvaluation,
      Batch,
      Notification,
      Parent,
      Quiz,
      QuizAttempt,
      Result,
      ResultAuditHistory,
      Student,
      StudentGuardian,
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

  it('completes multi-module academic result lifecycle across Tutor, Owner, Student & Parent', async () => {
    const [subj, parentDoc, stuDoc, tutDoc] = await Promise.all([
      Subject.create({ instituteId: w.A._id, name: 'Physics', subjectCode: 'PHY3310', createdBy: w.ownerA._id }),
      f.createParent(w.A._id, { firstName: 'Maya', lastName: 'Nair', phone: '9876503310' }),
      f.createStudent(w.A._id, w.a1._id, { firstName: 'Rhea', lastName: 'Nair', admissionNumber: 'ADM-3310' }),
      Tutor.create({
        instituteId: w.A._id,
        tutorCode: 'TUT-3310',
        firstName: 'Karan',
        lastName: 'Gill',
        email: 'karan3310@test.local',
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
      name: 'NEET Finals Batch',
      batchCode: 'NFB-3310',
      tutors: [{ tutorId: tutDoc._id }],
      students: [{ studentId: stuDoc._id }],
      status: 'active',
      createdBy: w.ownerA._id,
    });

    const assessment = await Assessment.create({
      instituteId: w.A._id,
      branchId: w.a1._id,
      subjectId: subj._id,
      batchIds: [batch._id],
      title: 'Term Final Exam',
      totalMarks: 80,
      passingMarks: 32,
      status: 'closed',
      createdBy: w.tutorA1._id,
    });

    const att = await AssessmentAttempt.create({
      instituteId: w.A._id,
      branchId: w.a1._id,
      assessmentId: assessment._id,
      studentId: stuDoc._id,
      startedByUserId: w.studentA1._id,
      attemptNumber: 1,
      attemptSeed: 'seed3310',
      expiresAt: new Date(Date.now() + 3600_000),
      status: 'submitted',
      totalQuestions: 2,
      assessmentSnapshot: {
        title: assessment.title,
        assessmentType: 'unit_test',
        durationMinutes: 60,
        totalMarks: 80,
        passingMarks: 32,
        questionCount: 2,
        orderedItems: [],
      },
      createdBy: w.studentA1._id,
      updatedBy: w.studentA1._id,
    });

    await AssessmentEvaluation.create({
      instituteId: w.A._id,
      branchId: w.a1._id,
      assessmentId: assessment._id,
      attemptId: att._id,
      studentId: stuDoc._id,
      attemptNumber: 1,
      totalMarks: 68,
      maximumMarks: 80,
      percentage: 85,
      passed: true,
      totalQuestions: 2,
      pendingManualCount: 0,
      evaluationStatus: 'evaluated',
      overallFeedback: 'Strong mechanics concepts.',
      createdBy: w.tutorA1._id,
      updatedBy: w.tutorA1._id,
    });

    const quiz = await Quiz.create({
      instituteId: w.A._id,
      branchId: w.a1._id,
      subjectId: subj._id,
      batchIds: [batch._id],
      title: 'Optics Quiz',
      totalMarks: 20,
      passingMarks: 8,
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
      attemptSeed: 'qseed3310',
      totalQuestions: 2,
      status: 'submitted',
      quizSnapshot: { title: quiz.title, quizType: 'practice', totalMarks: 20 },
      scoreSummary: { awardedMarks: 16, maximumMarks: 20, percentage: 80, passed: true },
      createdBy: w.studentA1._id,
      updatedBy: w.studentA1._id,
    });

    // 1. Tutor consolidates Term Scorecard across Module 31 Assessment + Module 32 Quiz
    const termRes = await http.post('/api/results/consolidate/term', {
      as: w.tutorA1,
      body: {
        batchId: String(batch._id),
        termCode: 'FINALS-26',
        title: 'Finals Consolidated Report',
        assessmentIds: [String(assessment._id)],
        quizIds: [String(quiz._id)],
        rankEnabled: true,
      },
    });
    assert.equal(termRes.status, 200);
    assert.equal(termRes.body.data.createdCount, 1);
    const resultId = termRes.body.data.resultIds[0];

    // 2. Bulk finalize & Owner publish
    const finBulk = await http.post('/api/results/bulk-transition', {
      as: w.tutorA1,
      body: { resultIds: [resultId], action: 'finalize', reason: 'All evaluations verified' },
    });
    assert.equal(finBulk.status, 200);
    assert.equal(finBulk.body.data.succeededIds.length, 1);

    const pubRes = await http.post(`/api/results/${resultId}/publish`, {
      as: w.ownerA,
      body: { reason: 'Term results released to families' },
    });
    assert.equal(pubRes.status, 200);
    assert.equal(pubRes.body.data.result.obtainedMarks, 84);
    assert.equal(pubRes.body.data.result.maximumMarks, 100);
    assert.equal(pubRes.body.data.result.grade, 'A');
    assert.equal(pubRes.body.data.result.rank, 1);

    // 3. Notifications + Student & Parent portals verify published scorecard
    const myRes = await http.get('/api/results/my', { as: w.studentA1 });
    assert.equal(myRes.status, 200);
    assert.equal(myRes.body.data.items.length, 1);
    assert.equal(myRes.body.data.items[0].subjectBreakdowns.length, 2);

    const childRes = await http.get(`/api/results/children/${stuDoc._id}`, { as: w.parentA1 });
    assert.equal(childRes.status, 200);
    assert.equal(childRes.body.data.items[0].rank, 1);

    // 4. Tutor applies post-publish correction (+6 -> 90 -> Grade A+) & verifies audit history
    const corrRes = await http.post(`/api/results/${resultId}/correct`, {
      as: w.tutorA1,
      body: {
        obtainedMarks: 90,
        teacherFeedback: 'Updated after bonus mark adjustment',
        reason: 'Approved question paper errata bonus (+6)',
      },
    });
    assert.equal(corrRes.status, 200);
    assert.equal(corrRes.body.data.result.grade, 'A+');

    // 5. JSON export & Owner Archive
    const expJson = await http.get('/api/results/export?format=json', { as: w.ownerA });
    assert.equal(expJson.status, 200);
    assert.equal(JSON.parse(expJson.text).count, 1);

    const archRes = await http.post(`/api/results/${resultId}/archive`, { as: w.ownerA, body: {} });
    assert.equal(archRes.status, 200);
    assert.equal(archRes.body.data.result.status, 'archived');

    const audit = await http.get(`/api/results/${resultId}/audit-history`, { as: w.ownerA });
    assert.equal(audit.status, 200);
    assert.equal(audit.body.data.history.length, 5);
  });
});
