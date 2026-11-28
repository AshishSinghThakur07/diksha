// tests/api/evaluation.api.test.js
// Module 31 Sprint 08 — REST API Endpoints (/api/evaluations/*) & Background Evaluation Worker Tests.

const { describe, it, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const db = require('../helpers/db');
const api = require('../helpers/api');
const { build } = require('../helpers/world');
const { src } = require('../helpers/server');

const Assessment = src('models/Assessment');
const AssessmentAttempt = src('models/AssessmentAttempt');
const AssessmentEvaluation = src('models/AssessmentEvaluation');
const AssessmentQuestion = src('models/AssessmentQuestion');
const AssessmentResponse = src('models/AssessmentResponse');
const Batch = src('models/Batch');
const Parent = src('models/Parent');
const Question = src('models/Question');
const QuestionEvaluation = src('models/QuestionEvaluation');
const Student = src('models/Student');
const StudentGuardian = src('models/StudentGuardian');
const Subject = src('models/Subject');
const Tutor = src('models/Tutor');
const TutorBranchAssignment = src('models/TutorBranchAssignment');
const User = src('models/User');
const {
  reconcilePendingEvaluations,
  startEvaluationScheduler,
  stopEvaluationScheduler,
} = src('jobs/evaluationScheduler');

let http;
let w;
let subjectPhy;
let batchA1;
let studentDoc;
let parentDoc;
let tutorProfile;
let qMcq;
let qSubj;
let asm;

describe('Module 31 Sprint 08 — Evaluation REST Endpoints & Background Reconciliation Worker', () => {
  before(async () => {
    await db.connect();
    await db.syncIndexes(
      Assessment,
      AssessmentAttempt,
      AssessmentEvaluation,
      AssessmentQuestion,
      AssessmentResponse,
      Batch,
      Parent,
      Question,
      QuestionEvaluation,
      Student,
      StudentGuardian,
      Subject,
      Tutor,
      TutorBranchAssignment,
      User
    );
    http = await api.start();
  });

  after(async () => {
    stopEvaluationScheduler();
    await http.stop();
    await db.disconnect();
  });

  beforeEach(async () => {
    stopEvaluationScheduler();
    await db.clear();
    w = await build({ subscriptions: true });

    [subjectPhy, studentDoc, parentDoc, tutorProfile] = await Promise.all([
      Subject.create({ instituteId: w.A._id, name: 'Optics', subjectCode: 'OPT318', createdBy: w.ownerA._id }),
      Student.create({
        instituteId: w.A._id,
        branchId: w.a1._id,
        admissionNumber: 'STU-3108',
        firstName: 'Ishaan',
        lastName: 'Gill',
        email: 'ishaan3108@test.local',
        phone: '9876503108',
        status: 'active',
        createdBy: w.ownerA._id,
      }),
      Parent.create({
        instituteId: w.A._id,
        branchId: w.a1._id,
        firstName: 'Manoj',
        lastName: 'Gill',
        email: 'manoj3108@test.local',
        phone: '9876503198',
        linkedUserId: w.parentA1._id,
        status: 'active',
        createdBy: w.ownerA._id,
      }),
      Tutor.create({
        instituteId: w.A._id,
        tutorCode: 'TUT-3108',
        firstName: 'Sonia',
        lastName: 'Batra',
        email: 'sonia3108@test.local',
        linkedUserId: w.tutorA1._id,
        status: 'active',
      }),
    ]);

    await Promise.all([
      User.updateOne({ _id: w.studentA1._id }, { $set: { linkedStudentId: studentDoc._id } }),
      StudentGuardian.create({
        instituteId: w.A._id,
        studentId: studentDoc._id,
        parentId: parentDoc._id,
        relationshipType: 'FATHER',
        status: 'active',
        createdBy: w.ownerA._id,
      }),
      TutorBranchAssignment.create({
        instituteId: w.A._id,
        tutorId: tutorProfile._id,
        branchId: w.a1._id,
        assignedBy: w.ownerA._id,
      }),
    ]);

    batchA1 = await Batch.create({
      instituteId: w.A._id,
      branchId: w.a1._id,
      name: 'API Eval Batch',
      batchCode: 'AEB-3108',
      students: [{ studentId: studentDoc._id, enrolledBy: w.ownerA._id }],
      tutors: [{ tutorId: tutorProfile._id, assignedBy: w.ownerA._id }],
      createdBy: w.ownerA._id,
    });

    qMcq = (
      await http.post('/api/questions', {
        as: w.tutorA1,
        body: {
          subjectId: String(subjectPhy._id),
          questionType: 'single_choice',
          questionText: 'Snell law relates angles via?',
          options: [{ optionId: 's1', text: 'Sine' }, { optionId: 's2', text: 'Cosine' }],
          answerKey: { correctOptionIds: ['s1'] },
          marks: 4,
          status: 'published',
        },
      })
    ).body.data.question;

    qSubj = (
      await http.post('/api/questions', {
        as: w.tutorA1,
        body: {
          subjectId: String(subjectPhy._id),
          questionType: 'short_answer',
          questionText: 'Explain total internal reflection conditions.',
          answerKey: { rubric: 'Denser to rarer + angle > critical angle' },
          marks: 6,
          status: 'published',
        },
      })
    ).body.data.question;

    asm = (
      await http.post('/api/assessments', {
        as: w.tutorA1,
        body: {
          branchId: String(w.a1._id),
          subjectId: String(subjectPhy._id),
          batchIds: [String(batchA1._id)],
          title: 'Optics Unit Evaluation',
          durationMinutes: 30,
          passingMarks: 5,
          resultReleasePolicy: 'immediate',
          startsAt: new Date(Date.now() - 60000).toISOString(),
          endsAt: new Date(Date.now() + 90 * 60000).toISOString(),
        },
      })
    ).body.data.assessment;
    await http.post(`/api/assessments/${asm._id}/questions`, {
      as: w.tutorA1,
      body: { items: [{ questionId: qMcq._id }, { questionId: qSubj._id }] },
    });
    await http.post(`/api/assessments/${asm._id}/publish`, { as: w.tutorA1, body: {} });
  });

  it('executes HTTP evaluate -> manual queue -> grade -> finalize -> re-evaluate -> student/parent/staff reads cleanly', async () => {
    const startRes = await http.post(`/api/assessment-attempts/assessments/${asm._id}/start`, {
      as: w.studentA1,
      body: {},
    });
    const attemptId = startRes.body.data.attempt._id;
    const sineOpt = startRes.body.data.questions.find((q) => q.questionId === String(qMcq._id)).options.find((o) => o.text === 'Sine');

    await http.post(`/api/assessment-attempts/${attemptId}/responses/batch`, {
      as: w.studentA1,
      body: {
        items: [
          { questionId: String(qMcq._id), response: { selectedOptionIds: [sineOpt.optionId] } },
          { questionId: String(qSubj._id), response: { textResponse: 'Ray travels from denser to rarer past critical angle.' } },
        ],
      },
    });
    await http.post(`/api/assessment-attempts/${attemptId}/submit`, { as: w.studentA1, body: {} });

    // Submit hook auto-evaluates immediately; clear and verify background reconciliation worker recovers cleanly too
    assert.ok(await AssessmentEvaluation.findOne({ attemptId }).byTenant(w.A._id).lean());
    await QuestionEvaluation.deleteMany({ attemptId }).byTenant(w.A._id);
    await AssessmentEvaluation.deleteMany({ attemptId }).byTenant(w.A._id);

    startEvaluationScheduler({ intervalMs: 60000 });
    const sweep = await reconcilePendingEvaluations({ instituteId: w.A._id });
    assert.equal(sweep.evaluatedCount, 1);

    // Repeating HTTP evaluate trigger deduplicates idempotently (200)
    const dupEval = await http.post(`/api/evaluations/attempts/${attemptId}/evaluate`, { as: w.tutorA1, body: {} });
    assert.equal(dupEval.status, 200);
    assert.equal(dupEval.body.data.deduplicated, true);

    // Manual queue lists subjective question
    const qRes = await http.get('/api/evaluations/manual-queue', { as: w.tutorA1 });
    assert.equal(qRes.status, 200);
    assert.equal(qRes.body.data.items.length, 1);
    assert.equal(qRes.body.data.items[0].questionId, String(qSubj._id));

    // Student blocked while pending manual review
    assert.equal((await http.get(`/api/evaluations/attempts/${attemptId}`, { as: w.studentA1 })).status, 403);

    // Save draft then final manual grade via HTTP PUT
    const draftPut = await http.put(`/api/evaluations/attempts/${attemptId}/questions/${qSubj._id}/manual`, {
      as: w.tutorA1,
      body: { awardedMarks: 4, feedback: 'Needs critical angle mention', isDraft: true },
    });
    assert.equal(draftPut.status, 200);

    const finalPut = await http.put(`/api/evaluations/attempts/${attemptId}/questions/${qSubj._id}/manual`, {
      as: w.tutorA1,
      body: { awardedMarks: 5, feedback: 'Clear both conditions', isDraft: false },
    });
    assert.equal(finalPut.status, 200);

    const finPost = await http.post(`/api/evaluations/attempts/${attemptId}/finalize`, { as: w.tutorA1, body: { reason: 'Ready' } });
    assert.equal(finPost.status, 200);
    assert.equal(finPost.body.data.evaluation.evaluationStatus, 'evaluated');
    assert.equal(finPost.body.data.evaluation.totalMarks, 9);

    // Student & guardian read evaluation & question breakdown safely without answerKey even if ?includeAnswerKey=true
    const stuGet = await http.get(`/api/evaluations/attempts/${attemptId}?includeAnswerKey=true`, { as: w.studentA1 });
    assert.equal(stuGet.status, 200);
    assert.equal(stuGet.body.data.evaluation.totalMarks, 9);
    assert.equal(stuGet.body.data.questions.every((q) => q.answerKey === undefined), true);

    const parGet = await http.get(`/api/evaluations/attempts/${attemptId}/questions`, { as: w.parentA1 });
    assert.equal(parGet.status, 200);
    assert.equal(parGet.body.data.questions.length, 2);

    // Owner authorizes re-evaluation & inspects history + assessment summary
    const reEval = await http.post(`/api/evaluations/attempts/${attemptId}/re-evaluate`, {
      as: w.ownerA,
      body: {
        reason: 'Award full 6 for crisp critical angle formulation',
        questionUpdates: [{ questionId: String(qSubj._id), awardedMarks: 6 }],
      },
    });
    assert.equal(reEval.status, 200);
    assert.equal(reEval.body.data.evaluation.totalMarks, 10);

    const histGet = await http.get(`/api/evaluations/attempts/${attemptId}/questions/${qSubj._id}/history`, { as: w.ownerA });
    assert.equal(histGet.status, 200);
    assert.equal(histGet.body.data.revisionHistory.length, 4);

    const summaryGet = await http.get(`/api/evaluations/assessments/${asm._id}/summary`, { as: w.tutorA1 });
    assert.equal(summaryGet.status, 200);
    assert.equal(summaryGet.body.data.items.length, 1);
  });
});
