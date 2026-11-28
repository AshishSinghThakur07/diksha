// tests/api/attempt.integration.test.js
// Module 30 Sprint 10 — End-to-End Multi-Type Examination Lifecycle Integration Test.

const { describe, it, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const db = require('../helpers/db');
const api = require('../helpers/api');
const { build } = require('../helpers/world');
const { src } = require('../helpers/server');

const Assessment = src('models/Assessment');
const AssessmentAttempt = src('models/AssessmentAttempt');
const AssessmentQuestion = src('models/AssessmentQuestion');
const AssessmentResponse = src('models/AssessmentResponse');
const Batch = src('models/Batch');
const Parent = src('models/Parent');
const Question = src('models/Question');
const Student = src('models/Student');
const StudentGuardian = src('models/StudentGuardian');
const Subject = src('models/Subject');
const Tutor = src('models/Tutor');
const TutorBranchAssignment = src('models/TutorBranchAssignment');
const User = src('models/User');

let http;
let w;
let subjectInt;
let batchInt;
let studentDoc;
let parentDoc;
let tutorProfile;
let createdQuestions;

describe('Module 30 Sprint 10 — End-to-End Examination Runtime Integration', () => {
  before(async () => {
    await db.connect();
    await db.syncIndexes(
      Assessment,
      AssessmentAttempt,
      AssessmentQuestion,
      AssessmentResponse,
      Batch,
      Parent,
      Question,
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
    await http.stop();
    await db.disconnect();
  });

  beforeEach(async () => {
    await db.clear();
    w = await build({ subscriptions: true });

    [subjectInt, studentDoc, parentDoc, tutorProfile] = await Promise.all([
      Subject.create({ instituteId: w.A._id, name: 'Integrated STEM', subjectCode: 'STEM310', createdBy: w.ownerA._id }),
      Student.create({
        instituteId: w.A._id,
        branchId: w.a1._id,
        admissionNumber: 'STU-3010',
        firstName: 'Ananya',
        lastName: 'Roy',
        email: 'ananya3010@test.local',
        phone: '9876501010',
        status: 'active',
        createdBy: w.ownerA._id,
      }),
      Parent.create({
        instituteId: w.A._id,
        branchId: w.a1._id,
        firstName: 'Deepak',
        lastName: 'Roy',
        email: 'deepak3010@test.local',
        phone: '9876501012',
        linkedUserId: w.parentA1._id,
        status: 'active',
        createdBy: w.ownerA._id,
      }),
      Tutor.create({
        instituteId: w.A._id,
        tutorCode: 'TUT-3010',
        firstName: 'Vikram',
        lastName: 'Joshi',
        email: 'vikram3010@test.local',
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

    batchInt = await Batch.create({
      instituteId: w.A._id,
      branchId: w.a1._id,
      name: 'STEM Integration Batch',
      batchCode: 'SIB-3010',
      students: [{ studentId: studentDoc._id, enrolledBy: w.ownerA._id }],
      tutors: [{ tutorId: tutorProfile._id, assignedBy: w.ownerA._id }],
      createdBy: w.ownerA._id,
    });

    const specs = [
      {
        questionType: 'single_choice',
        questionText: 'Light year is a unit of?',
        options: [{ optionId: 's1', text: 'Distance' }, { optionId: 's2', text: 'Time' }],
        answerKey: { correctOptionIds: ['s1'] },
        marks: 4,
      },
      {
        questionType: 'multiple_choice',
        questionText: 'Prime numbers?',
        options: [{ optionId: 'p1', text: '2' }, { optionId: 'p2', text: '3' }, { optionId: 'p3', text: '4' }],
        answerKey: { correctOptionIds: ['p1', 'p2'] },
        marks: 4,
      },
      {
        questionType: 'fill_blank',
        questionText: 'Symbol of Gold is [[b1]].',
        typeConfig: { blanks: [{ blankId: 'b1', label: 'Element' }] },
        answerKey: { blankAnswers: [{ blankId: 'b1', acceptedAnswers: ['Au'] }] },
        marks: 2,
      },
      {
        questionType: 'numerical',
        questionText: 'Speed of light / 10^8 m/s (approx int)?',
        typeConfig: { numerical: { unit: '', decimalPrecision: 0 } },
        answerKey: { numericalKey: { comparisonMode: 'exact_tolerance', exactValue: 3, tolerance: 0 } },
        marks: 2,
      },
      {
        questionType: 'short_answer',
        questionText: 'Define inertia briefly.',
        answerKey: { sampleAnswer: 'Resistance to change in state of motion.' },
        marks: 3,
      },
    ];

    createdQuestions = [];
    for (const s of specs) {
      const r = await http.post('/api/questions', {
        as: w.tutorA1,
        body: { subjectId: String(subjectInt._id), status: 'published', ...s },
      });
      assert.equal(r.status, 201, JSON.stringify(r.body));
      createdQuestions.push(r.body.data.question);
    }
  });

  it('completes full M26->M29->M30 multi-type exam lifecycle with refresh recovery, batch sync, submit, guardian & staff oversight', async () => {
    const asm = (
      await http.post('/api/assessments', {
        as: w.tutorA1,
        body: {
          branchId: String(w.a1._id),
          subjectId: String(subjectInt._id),
          batchIds: [String(batchInt._id)],
          title: 'Comprehensive Module 30 Integration Exam',
          assessmentType: 'mock_exam',
          durationMinutes: 45,
          passingMarks: 5,
          maxAttempts: 2,
          shuffleQuestions: true,
          shuffleOptions: true,
          startsAt: new Date(Date.now() - 60000).toISOString(),
          endsAt: new Date(Date.now() + 90 * 60000).toISOString(),
        },
      })
    ).body.data.assessment;

    await http.post(`/api/assessments/${asm._id}/questions`, {
      as: w.tutorA1,
      body: { items: createdQuestions.map((q) => ({ questionId: q._id })) },
    });
    await http.post(`/api/assessments/${asm._id}/publish`, { as: w.tutorA1, body: {} });

    // Student inspects available assessments & instructions
    const avail = await http.get('/api/assessment-attempts/available', { as: w.studentA1 });
    assert.equal(avail.status, 200);
    assert.equal(avail.body.data.items.length, 1);
    assert.equal(avail.body.data.items[0].eligibility.code, 'ELIGIBLE');

    const instr = await http.get(`/api/assessment-attempts/assessments/${asm._id}/instructions`, { as: w.studentA1 });
    assert.equal(instr.status, 200);
    assert.equal(instr.body.data.assessment.questionCount, 5);

    // Start exam
    const start = await http.post(`/api/assessment-attempts/assessments/${asm._id}/start`, {
      as: w.studentA1,
      body: { clientStartRequestId: 'int-start-1' },
    });
    assert.equal(start.status, 201);
    const attemptId = start.body.data.attempt._id;
    const delivered = start.body.data.questions;
    assert.equal(delivered.length, 5);

    const mcqQ = delivered.find((q) => q.questionType === 'single_choice');
    const distOpt = mcqQ.options.find((o) => o.text === 'Distance');
    const multiQ = delivered.find((q) => q.questionType === 'multiple_choice');
    const twoOpt = multiQ.options.find((o) => o.text === '2');
    const threeOpt = multiQ.options.find((o) => o.text === '3');
    const fillQ = delivered.find((q) => q.questionType === 'fill_blank');
    const numQ = delivered.find((q) => q.questionType === 'numerical');
    const shortQ = delivered.find((q) => q.questionType === 'short_answer');

    // Save Q1 individually & mark for review
    const s1 = await http.put(`/api/assessment-attempts/${attemptId}/responses/${mcqQ.questionId}`, {
      as: w.studentA1,
      body: { response: { selectedOptionIds: [distOpt.optionId] }, clientSaveId: 'int-s1', currentQuestionIndex: 1 },
    });
    assert.equal(s1.status, 200);

    const revRes = await http.post(`/api/assessment-attempts/${attemptId}/questions/${mcqQ.questionId}/review`, {
      as: w.studentA1,
      body: { markedForReview: true },
    });
    assert.equal(revRes.status, 200);
    assert.equal(revRes.body.data.response.responseStatus, 'answered_and_marked');

    // Simulate network drop & offline batch sync for remaining 4 questions
    const batch = await http.post(`/api/assessment-attempts/${attemptId}/responses/batch`, {
      as: w.studentA1,
      body: {
        currentQuestionIndex: 4,
        items: [
          { questionId: multiQ.questionId, response: { selectedOptionIds: [twoOpt.optionId, threeOpt.optionId] }, clientSaveId: 'int-b1' },
          { questionId: fillQ.questionId, response: { blankResponses: { b1: 'Au' } }, clientSaveId: 'int-b2' },
          { questionId: numQ.questionId, response: { numericalValue: 3 }, clientSaveId: 'int-b3' },
          { questionId: shortQ.questionId, response: { textResponse: 'Tendency to resist acceleration.' }, clientSaveId: 'int-b4' },
        ],
      },
    });
    assert.equal(batch.status, 200);
    assert.equal(batch.body.data.summary.answeredCount, 5);

    // Browser refresh recovery restores deterministic order + all 5 saved responses
    const resume = await http.get(`/api/assessment-attempts/${attemptId}/resume`, { as: w.studentA1 });
    assert.equal(resume.status, 200);
    assert.equal(resume.body.data.resumable, true);
    assert.deepEqual(
      resume.body.data.questions.map((q) => q.questionId),
      delivered.map((q) => q.questionId)
    );
    assert.equal(resume.body.data.questions.filter((q) => q.savedState.isAnswered).length, 5);

    // Heartbeat timer
    const hb = await http.get(`/api/assessment-attempts/${attemptId}/timer`, { as: w.studentA1 });
    assert.equal(hb.status, 200);
    assert.equal(hb.body.data.timer.isExpired, false);

    // Submit attempt atomically
    const sub = await http.post(`/api/assessment-attempts/${attemptId}/submit`, {
      as: w.studentA1,
      body: { clientSubmitRequestId: 'int-sub-1' },
    });
    assert.equal(sub.status, 200);
    assert.equal(sub.body.data.attempt.status, 'submitted');
    assert.equal(sub.body.data.summary.answeredCount, 5);

    // Guardian & Tutor monitor submitted state safely
    const parentStatus = await http.get(`/api/assessment-attempts/${attemptId}/status`, { as: w.parentA1 });
    assert.equal(parentStatus.status, 200);
    assert.equal(parentStatus.body.data.status, 'submitted');

    const tutorList = await http.get(`/api/assessment-attempts/assessments/${asm._id}/attempts`, { as: w.tutorA1 });
    assert.equal(tutorList.status, 200);
    assert.equal(tutorList.body.data.items.length, 1);
    assert.equal(tutorList.body.data.items[0].status, 'submitted');

    // Canonical answers preserved in DB for Module 31 evaluation engine
    const storedMcq = await AssessmentResponse.findOne({ attemptId, questionId: mcqQ.questionId }).byTenant(w.A._id).lean();
    assert.deepEqual(storedMcq.responsePayload.selectedOptionIds, ['s1']);
  });
});
