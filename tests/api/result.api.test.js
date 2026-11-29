// tests/api/result.api.test.js
// Module 33 Sprint 07 — HTTP REST API Tests for Staff Result Consolidation, Lifecycle, Publication & Corrections.

const { describe, it, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const db = require('../helpers/db');
const api = require('../helpers/api');
const { build } = require('../helpers/world');
const { src } = require('../helpers/server');

const Assessment = src('models/Assessment');
const AssessmentAttempt = src('models/AssessmentAttempt');
const AssessmentEvaluation = src('models/AssessmentEvaluation');
const Batch = src('models/Batch');
const Quiz = src('models/Quiz');
const QuizAttempt = src('models/QuizAttempt');
const Result = src('models/Result');
const ResultAuditHistory = src('models/ResultAuditHistory');
const Student = src('models/Student');
const Subject = src('models/Subject');
const Tutor = src('models/Tutor');
const TutorBranchAssignment = src('models/TutorBranchAssignment');
const User = src('models/User');

let http;
let w;
let subjDoc;
let batchDoc;
let stuDoc;
let assessmentDoc;

describe('Module 33 Sprint 07 — Result Management REST APIs', () => {
  before(async () => {
    await db.connect();
    await db.syncIndexes(
      Assessment,
      AssessmentAttempt,
      AssessmentEvaluation,
      Batch,
      Quiz,
      QuizAttempt,
      Result,
      ResultAuditHistory,
      Student,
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

    const [subj, stu, tut] = await Promise.all([
      Subject.create({ instituteId: w.A._id, name: 'Mathematics', subjectCode: 'MAT3307', createdBy: w.ownerA._id }),
      Student.create({
        instituteId: w.A._id,
        branchId: w.a1._id,
        admissionNumber: 'ADM-3307',
        firstName: 'Zoya',
        lastName: 'Khan',
        email: 'zoya3307@test.local',
        phone: '9876503307',
        status: 'active',
        createdBy: w.ownerA._id,
      }),
      Tutor.create({
        instituteId: w.A._id,
        tutorCode: 'TUT-3307',
        firstName: 'Arjun',
        lastName: 'Mehta',
        email: 'arjun3307@test.local',
        linkedUserId: w.tutorA1._id,
        status: 'active',
        createdBy: w.ownerA._id,
      }),
    ]);

    subjDoc = subj;
    stuDoc = stu;

    await Promise.all([
      User.updateOne({ _id: w.studentA1._id }, { $set: { linkedStudentId: stuDoc._id } }),
      TutorBranchAssignment.create({
        instituteId: w.A._id,
        tutorId: tut._id,
        branchId: w.a1._id,
        status: 'active',
        assignedBy: w.ownerA._id,
      }),
    ]);

    batchDoc = await Batch.create({
      instituteId: w.A._id,
      branchId: w.a1._id,
      name: 'JEE Main Batch',
      batchCode: 'JEE-3307',
      tutors: [{ tutorId: tut._id }],
      students: [{ studentId: stuDoc._id }],
      status: 'active',
      createdBy: w.ownerA._id,
    });

    assessmentDoc = await Assessment.create({
      instituteId: w.A._id,
      branchId: w.a1._id,
      subjectId: subjDoc._id,
      batchIds: [batchDoc._id],
      title: 'Calculus Unit Exam',
      totalMarks: 100,
      passingMarks: 35,
      status: 'closed',
      createdBy: w.ownerA._id,
    });

    const att = await AssessmentAttempt.create({
      instituteId: w.A._id,
      branchId: w.a1._id,
      assessmentId: assessmentDoc._id,
      studentId: stuDoc._id,
      startedByUserId: w.studentA1._id,
      attemptNumber: 1,
      attemptSeed: 's3307',
      expiresAt: new Date(Date.now() + 3600_000),
      status: 'submitted',
      totalQuestions: 1,
      assessmentSnapshot: {
        title: assessmentDoc.title,
        assessmentType: 'unit_test',
        durationMinutes: 60,
        totalMarks: 100,
        passingMarks: 35,
        questionCount: 1,
        orderedItems: [],
      },
      createdBy: w.studentA1._id,
      updatedBy: w.studentA1._id,
    });

    await AssessmentEvaluation.create({
      instituteId: w.A._id,
      branchId: w.a1._id,
      assessmentId: assessmentDoc._id,
      attemptId: att._id,
      studentId: stuDoc._id,
      attemptNumber: 1,
      totalMarks: 82,
      maximumMarks: 100,
      percentage: 82,
      passed: true,
      totalQuestions: 1,
      pendingManualCount: 0,
      evaluationStatus: 'evaluated',
      overallFeedback: 'Great work on derivatives.',
      createdBy: w.ownerA._id,
      updatedBy: w.ownerA._id,
    });
  });

  it('executes full HTTP lifecycle: consolidate -> list/summary -> review -> finalize -> publish -> correct -> audit history', async () => {
    const conRes = await http.post(`/api/results/consolidate/assessment/${assessmentDoc._id}`, {
      as: w.tutorA1,
      body: { rankEnabled: true },
    });
    assert.equal(conRes.status, 200);
    assert.equal(conRes.body.data.createdCount, 1);
    const resultId = conRes.body.data.resultIds[0];

    const listRes = await http.get('/api/results', { as: w.tutorA1 });
    assert.equal(listRes.status, 200);
    assert.equal(listRes.body.data.items.length, 1);

    // Student cannot see draft result
    const stuBeforePub = await http.get(`/api/results/${resultId}`, { as: w.studentA1 });
    assert.equal(stuBeforePub.status, 404);

    // Tutor sends for review & finalizes
    assert.equal((await http.post(`/api/results/${resultId}/review`, { as: w.tutorA1, body: {} })).status, 200);
    assert.equal((await http.post(`/api/results/${resultId}/finalize`, { as: w.tutorA1, body: {} })).status, 200);

    // Tutor cannot publish (403); owner publishes (200)
    assert.equal((await http.post(`/api/results/${resultId}/publish`, { as: w.tutorA1, body: {} })).status, 403);
    const pubRes = await http.post(`/api/results/${resultId}/publish`, { as: w.ownerA, body: {} });
    assert.equal(pubRes.status, 200);
    assert.equal(pubRes.body.data.result.status, 'published');
    assert.equal(pubRes.body.data.result.rank, 1);

    // Now student can view it
    const stuAfterPub = await http.get(`/api/results/${resultId}`, { as: w.studentA1 });
    assert.equal(stuAfterPub.status, 200);
    assert.equal(stuAfterPub.body.data.result.obtainedMarks, 82);

    // Summary check
    const sumRes = await http.get('/api/results/summary', { as: w.ownerA });
    assert.equal(sumRes.status, 200);
    assert.equal(sumRes.body.data.byStatus.published, 1);

    // Correction check + audit history check
    const corrRes = await http.post(`/api/results/${resultId}/correct`, {
      as: w.tutorA1,
      body: { obtainedMarks: 90, reason: 'Grace marks approved for Q2 typo' },
    });
    assert.equal(corrRes.status, 200);
    assert.equal(corrRes.body.data.result.status, 'corrected');
    assert.equal(corrRes.body.data.result.grade, 'A+');

    const auditRes = await http.get(`/api/results/${resultId}/audit-history`, { as: w.ownerA });
    assert.equal(auditRes.status, 200);
    assert.equal(auditRes.body.data.history.length, 5);
  });
});
