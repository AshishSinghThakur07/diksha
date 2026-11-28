// tests/api/evaluation.manualQueue.test.js
// Module 31 Sprint 06 — Pending Manual Evaluation Queue, Draft Grading, Bounds Validation & Revision History Tests.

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
const Question = src('models/Question');
const QuestionEvaluation = src('models/QuestionEvaluation');
const Student = src('models/Student');
const Subject = src('models/Subject');
const Tutor = src('models/Tutor');
const TutorBranchAssignment = src('models/TutorBranchAssignment');
const User = src('models/User');

const evalSvc = src('services/evaluation/assessmentEvaluation.service');
const manualSvc = src('services/evaluation/evaluationManual.service');

let http;
let w;
let subjectEng;
let batchA1;
let studentDoc;
let tutorProfile;
let qMcq;
let qEssay;
let attemptId;
let assessmentDoc;

describe('Module 31 Sprint 06 — Manual Evaluation Queue, Drafts, Feedback & History', () => {
  before(async () => {
    await db.connect();
    await db.syncIndexes(
      Assessment,
      AssessmentAttempt,
      AssessmentEvaluation,
      AssessmentQuestion,
      AssessmentResponse,
      Batch,
      Question,
      QuestionEvaluation,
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

    [subjectEng, studentDoc, tutorProfile] = await Promise.all([
      Subject.create({ instituteId: w.A._id, name: 'English Literature', subjectCode: 'ENG316', createdBy: w.ownerA._id }),
      Student.create({
        instituteId: w.A._id,
        branchId: w.a1._id,
        admissionNumber: 'STU-3106',
        firstName: 'Neha',
        lastName: 'Kapur',
        email: 'neha3106@test.local',
        phone: '9876503106',
        status: 'active',
        createdBy: w.ownerA._id,
      }),
      Tutor.create({
        instituteId: w.A._id,
        tutorCode: 'TUT-3106',
        firstName: 'Arvind',
        lastName: 'Rao',
        email: 'arvind3106@test.local',
        linkedUserId: w.tutorA1._id,
        status: 'active',
      }),
    ]);

    await Promise.all([
      User.updateOne({ _id: w.studentA1._id }, { $set: { linkedStudentId: studentDoc._id } }),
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
      name: 'Manual Eval Batch',
      batchCode: 'MEB-3106',
      students: [{ studentId: studentDoc._id, enrolledBy: w.ownerA._id }],
      tutors: [{ tutorId: tutorProfile._id, assignedBy: w.ownerA._id }],
      createdBy: w.ownerA._id,
    });

    qMcq = (
      await http.post('/api/questions', {
        as: w.tutorA1,
        body: {
          subjectId: String(subjectEng._id),
          questionType: 'single_choice',
          questionText: 'Author of Hamlet?',
          options: [{ optionId: 'o1', text: 'Shakespeare' }, { optionId: 'o2', text: 'Dickens' }],
          answerKey: { correctOptionIds: ['o1'] },
          marks: 4,
          status: 'published',
        },
      })
    ).body.data.question;

    qEssay = (
      await http.post('/api/questions', {
        as: w.tutorA1,
        body: {
          subjectId: String(subjectEng._id),
          questionType: 'long_answer',
          questionText: 'Analyze themes of ambition in Macbeth.',
          answerKey: { rubric: 'Cite Act I and Act V transformations.' },
          marks: 10,
          status: 'published',
        },
      })
    ).body.data.question;

    assessmentDoc = (
      await http.post('/api/assessments', {
        as: w.tutorA1,
        body: {
          branchId: String(w.a1._id),
          subjectId: String(subjectEng._id),
          batchIds: [String(batchA1._id)],
          title: 'Literature Mixed Exam',
          durationMinutes: 45,
          passingMarks: 6,
          startsAt: new Date(Date.now() - 60000).toISOString(),
          endsAt: new Date(Date.now() + 90 * 60000).toISOString(),
        },
      })
    ).body.data.assessment;
    await http.post(`/api/assessments/${assessmentDoc._id}/questions`, {
      as: w.tutorA1,
      body: { items: [{ questionId: qMcq._id }, { questionId: qEssay._id }] },
    });
    await http.post(`/api/assessments/${assessmentDoc._id}/publish`, { as: w.tutorA1, body: {} });

    const startRes = await http.post(`/api/assessment-attempts/assessments/${assessmentDoc._id}/start`, {
      as: w.studentA1,
      body: {},
    });
    attemptId = startRes.body.data.attempt._id;
    const mcqDelivered = startRes.body.data.questions.find((q) => q.questionId === String(qMcq._id));
    const optShake = mcqDelivered.options.find((o) => o.text === 'Shakespeare');

    await http.post(`/api/assessment-attempts/${attemptId}/responses/batch`, {
      as: w.studentA1,
      body: {
        items: [
          { questionId: String(qMcq._id), response: { selectedOptionIds: [optShake.optionId] } },
          { questionId: String(qEssay._id), response: { textResponse: 'Ambition corrupts Macbeth from noble warrior to tyrant.' } },
        ],
      },
    });
    await http.post(`/api/assessment-attempts/${attemptId}/submit`, { as: w.studentA1, body: {} });
  });

  const makeAccess = (userDoc, role) => ({
    userId: userDoc._id,
    instituteId: userDoc.instituteId,
    role,
    branchGrants: role === 'BRANCH_ADMIN' ? new Map([[String(w.a1._id), true]]) : new Map(),
  });

  it('queues descriptive responses automatically, supports draft saves, bounds validation, finalization entry & audit history', async () => {
    const tutorAccess = makeAccess(w.tutorA1, 'TUTOR');
    const init = await evalSvc.evaluateSubmittedAttempt({
      instituteId: w.A._id,
      attemptId,
      actorUserId: w.tutorA1._id,
      actorLabel: 'TUTOR',
    });
    assert.equal(init.evaluation.evaluationStatus, 'pending_manual_review');
    assert.equal(init.evaluation.objectiveMarks, 4);
    assert.equal(init.evaluation.subjectiveMarks, 0);
    assert.equal(init.evaluation.pendingManualCount, 1);

    // Queue shows essay item cleanly while hiding out-of-branch adminA2
    const queue = await manualSvc.listManualReviewQueue({ access: tutorAccess, query: {} });
    assert.equal(queue.items.length, 1);
    assert.equal(queue.items[0].questionId, String(qEssay._id));
    assert.ok(queue.items[0].studentResponse.textResponse.includes('Ambition corrupts'));

    const adminA2Queue = await manualSvc.listManualReviewQueue({
      access: { userId: w.adminA2._id, instituteId: w.A._id, role: 'BRANCH_ADMIN', branchGrants: new Map([[String(w.a2._id), true]]) },
      query: {},
    });
    assert.equal(adminA2Queue.items.length, 0);

    // Reject manual marks exceeding question max (12 > 10)
    await assert.rejects(
      () =>
        manualSvc.gradeManualQuestion({
          access: tutorAccess,
          attemptId,
          questionId: String(qEssay._id),
          payload: { awardedMarks: 12, feedback: 'Over max' },
        }),
      /cannot exceed question maximum/i
    );

    // Save draft marks (6.5) -> stays pending_manual_review
    const draft = await manualSvc.gradeManualQuestion({
      access: tutorAccess,
      attemptId,
      questionId: String(qEssay._id),
      payload: { awardedMarks: 6.5, feedback: 'Draft check: strong textual evidence', isDraft: true },
    });
    assert.equal(draft.questionEvaluation.status, 'manual_draft');
    assert.equal(draft.evaluation.pendingManualCount, 1);
    assert.equal(draft.evaluation.subjectiveMarks, 6.5);

    // Save final manual marks (8.5) -> clears pendingManualCount to 0
    const graded = await manualSvc.gradeManualQuestion({
      access: tutorAccess,
      attemptId,
      questionId: String(qEssay._id),
      payload: { awardedMarks: 8.5, feedback: 'Well structured critical essay', isDraft: false },
    });
    assert.equal(graded.questionEvaluation.status, 'evaluated');
    assert.equal(graded.evaluation.pendingManualCount, 0);
    assert.equal(graded.evaluation.objectiveMarks, 4);
    assert.equal(graded.evaluation.subjectiveMarks, 8.5);
    assert.equal(graded.evaluation.totalMarks, 12.5);

    // Revision history captures auto_graded -> manual_draft -> manual_final accurately
    const hist = await manualSvc.getQuestionEvaluationHistory({
      access: tutorAccess,
      attemptId,
      questionId: String(qEssay._id),
    });
    assert.equal(hist.revisionHistory.length, 3);
    assert.deepEqual(
      hist.revisionHistory.map((h) => h.action),
      ['auto_graded', 'manual_draft', 'manual_final']
    );

    // Original student AssessmentResponse remains completely untouched
    const origResp = await AssessmentResponse.findOne({ attemptId, questionId: qEssay._id }).byTenant(w.A._id).lean();
    assert.equal(origResp.responsePayload.textResponse, 'Ambition corrupts Macbeth from noble warrior to tyrant.');
  });
});
