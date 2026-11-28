// tests/api/evaluation.integration.test.js
// Module 31 Sprint 10 — End-to-End Multi-Type Assessment Evaluation Integration (M26 -> M29 -> M30 -> M31).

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

let http;
let w;
let subjectInt;
let batchInt;
let studentDoc;
let parentDoc;
let tutorProfile;
let createdQs;

describe('Module 31 Sprint 10 — Full Evaluation Engine End-to-End Integration', () => {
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
    await http.stop();
    await db.disconnect();
  });

  beforeEach(async () => {
    await db.clear();
    w = await build({ subscriptions: true });

    [subjectInt, studentDoc, parentDoc, tutorProfile] = await Promise.all([
      Subject.create({ instituteId: w.A._id, name: 'Applied Physics', subjectCode: 'APH3110', createdBy: w.ownerA._id }),
      Student.create({
        instituteId: w.A._id,
        branchId: w.a1._id,
        admissionNumber: 'STU-3110',
        firstName: 'Siddharth',
        lastName: 'Bose',
        email: 'sid3110@test.local',
        phone: '9876503110',
        status: 'active',
        createdBy: w.ownerA._id,
      }),
      Parent.create({
        instituteId: w.A._id,
        branchId: w.a1._id,
        firstName: 'Anil',
        lastName: 'Bose',
        email: 'anil3110@test.local',
        phone: '9876503119',
        linkedUserId: w.parentA1._id,
        status: 'active',
        createdBy: w.ownerA._id,
      }),
      Tutor.create({
        instituteId: w.A._id,
        tutorCode: 'TUT-3110',
        firstName: 'Nandini',
        lastName: 'Sen',
        email: 'nandini3110@test.local',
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
      name: 'Eval Integration Batch',
      batchCode: 'EIB-3110',
      students: [{ studentId: studentDoc._id, enrolledBy: w.ownerA._id }],
      tutors: [{ tutorId: tutorProfile._id, assignedBy: w.ownerA._id }],
      createdBy: w.ownerA._id,
    });

    const specs = [
      {
        questionType: 'single_choice',
        questionText: 'Unit of power?',
        options: [{ optionId: 'w', text: 'Watt' }, { optionId: 'j', text: 'Joule' }],
        answerKey: { correctOptionIds: ['w'] },
        marks: 4,
        negativeMarks: 1,
      },
      {
        questionType: 'multiple_choice',
        questionText: 'Vector quantities?',
        options: [{ optionId: 'v1', text: 'Force' }, { optionId: 'v2', text: 'Momentum' }, { optionId: 'v3', text: 'Mass' }],
        answerKey: { correctOptionIds: ['v1', 'v2'] },
        partialMarkingAllowed: true,
        marks: 4,
        negativeMarks: 1,
      },
      {
        questionType: 'fill_blank',
        questionText: 'Acceleration due to gravity symbol is [[b1]].',
        typeConfig: { blanks: [{ blankId: 'b1', label: 'Symbol' }] },
        answerKey: { blankAnswers: [{ blankId: 'b1', acceptedAnswers: ['g'], caseSensitive: true }] },
        marks: 2,
      },
      {
        questionType: 'matching',
        questionText: 'Match device to measured physical quantity.',
        typeConfig: {
          matching: {
            leftItems: [{ itemId: 'L1', text: 'Ammeter' }, { itemId: 'L2', text: 'Voltmeter' }],
            rightItems: [{ itemId: 'R1', text: 'Current' }, { itemId: 'R2', text: 'Voltage' }],
          },
        },
        answerKey: { matchingPairs: [{ leftId: 'L1', rightId: 'R1' }, { leftId: 'L2', rightId: 'R2' }] },
        marks: 4,
      },
      {
        questionType: 'numerical',
        questionText: 'Calculate 10 * 2.5.',
        typeConfig: { numerical: { unit: '', decimalPrecision: 1 } },
        answerKey: { numericalKey: { comparisonMode: 'exact_tolerance', exactValue: 25, tolerance: 0.1 } },
        marks: 2,
      },
      {
        questionType: 'long_answer',
        questionText: 'Derive conservation of linear momentum.',
        answerKey: { rubric: 'Newton third law + zero net external force' },
        marks: 4,
      },
    ];

    createdQs = [];
    for (const s of specs) {
      const r = await http.post('/api/questions', {
        as: w.tutorA1,
        body: { subjectId: String(subjectInt._id), status: 'published', ...s },
      });
      assert.equal(r.status, 201, JSON.stringify(r.body));
      createdQs.push(r.body.data.question);
    }
  });

  it('grades mixed objective/partial/negative/subjective assessment end-to-end through submission, manual queue, finalize, and re-evaluation', async () => {
    const asm = (
      await http.post('/api/assessments', {
        as: w.tutorA1,
        body: {
          branchId: String(w.a1._id),
          subjectId: String(subjectInt._id),
          batchIds: [String(batchInt._id)],
          title: 'Full Physics Mixed Evaluation',
          assessmentType: 'unit_test',
          durationMinutes: 45,
          passingMarks: 10,
          shuffleQuestions: true,
          shuffleOptions: true,
          resultReleasePolicy: 'immediate',
          startsAt: new Date(Date.now() - 60000).toISOString(),
          endsAt: new Date(Date.now() + 90 * 60000).toISOString(),
        },
      })
    ).body.data.assessment;

    await http.post(`/api/assessments/${asm._id}/questions`, {
      as: w.tutorA1,
      body: { items: createdQs.map((q) => ({ questionId: q._id })) },
    });
    await http.post(`/api/assessments/${asm._id}/publish`, { as: w.tutorA1, body: {} });

    const startRes = await http.post(`/api/assessment-attempts/assessments/${asm._id}/start`, {
      as: w.studentA1,
      body: {},
    });
    assert.equal(startRes.status, 201);
    const attemptId = startRes.body.data.attempt._id;
    const qs = startRes.body.data.questions;

    const mcqQ = qs.find((q) => q.questionType === 'single_choice');
    const wrongOpt = mcqQ.options.find((o) => o.text === 'Joule'); // -> -1 mark (incorrect)

    const multiQ = qs.find((q) => q.questionType === 'multiple_choice');
    const forceOpt = multiQ.options.find((o) => o.text === 'Force'); // -> +2 marks (1/2 partial)

    const fillQ = qs.find((q) => q.questionType === 'fill_blank'); // 'g' -> +2 marks
    const matchQ = qs.find((q) => q.questionType === 'matching'); // both matched -> +4 marks
    const numQ = qs.find((q) => q.questionType === 'numerical'); // 25.05 -> +2 marks
    const longQ = qs.find((q) => q.questionType === 'long_answer'); // queued manual (4 max)

    await http.post(`/api/assessment-attempts/${attemptId}/responses/batch`, {
      as: w.studentA1,
      body: {
        items: [
          { questionId: mcqQ.questionId, response: { selectedOptionIds: [wrongOpt.optionId] } },
          { questionId: multiQ.questionId, response: { selectedOptionIds: [forceOpt.optionId] } },
          { questionId: fillQ.questionId, response: { blankResponses: { b1: 'g' } } },
          { questionId: matchQ.questionId, response: { matchingPairs: [{ leftId: 'L1', rightId: 'R1' }, { leftId: 'L2', rightId: 'R2' }] } },
          { questionId: numQ.questionId, response: { numericalValue: 25.05 } },
          { questionId: longQ.questionId, response: { textResponse: 'F_ext = dp/dt = 0 => p stays constant.' } },
        ],
      },
    });

    const sub = await http.post(`/api/assessment-attempts/${attemptId}/submit`, { as: w.studentA1, body: {} });
    assert.equal(sub.status, 200);

    // Objective total: -1 + 2 + 2 + 4 + 2 = 9 / 20; pendingManualCount = 1
    const queue = await http.get('/api/evaluations/manual-queue', { as: w.tutorA1 });
    assert.equal(queue.status, 200);
    assert.equal(queue.body.data.items.length, 1);
    assert.equal(queue.body.data.items[0].questionId, longQ.questionId);

    // Grade subjective essay = 3.5 -> finalize -> totalMarks = 9 + 3.5 = 12.5 / 20 (62.5%, passed: true >= 10)
    await http.put(`/api/evaluations/attempts/${attemptId}/questions/${longQ.questionId}/manual`, {
      as: w.tutorA1,
      body: { awardedMarks: 3.5, feedback: 'Succinct momentum conservation proof.', isDraft: false },
    });
    const fin = await http.post(`/api/evaluations/attempts/${attemptId}/finalize`, { as: w.tutorA1, body: {} });
    assert.equal(fin.status, 200);
    assert.equal(fin.body.data.evaluation.evaluationStatus, 'evaluated');
    assert.equal(fin.body.data.evaluation.objectiveMarks, 9);
    assert.equal(fin.body.data.evaluation.subjectiveMarks, 3.5);
    assert.equal(fin.body.data.evaluation.totalMarks, 12.5);
    assert.equal(fin.body.data.evaluation.negativeMarksDeducted, 1);
    assert.equal(fin.body.data.evaluation.percentage, 62.5);
    assert.equal(fin.body.data.evaluation.passed, true);

    // Student & guardian read released evaluation + feedback cleanly without secret answer keys
    const stuView = await http.get(`/api/evaluations/attempts/${attemptId}`, { as: w.studentA1 });
    assert.equal(stuView.status, 200);
    assert.equal(stuView.body.data.evaluation.totalMarks, 12.5);
    assert.equal(stuView.body.data.questions.find((q) => q.questionId === longQ.questionId).feedback, 'Succinct momentum conservation proof.');

    const parView = await http.get(`/api/evaluations/attempts/${attemptId}`, { as: w.parentA1 });
    assert.equal(parView.status, 200);
    assert.equal(parView.body.data.evaluation.passed, true);

    // Authorized re-evaluation adjusts essay to 4 -> totalMarks 13 (65%)
    const reEval = await http.post(`/api/evaluations/attempts/${attemptId}/re-evaluate`, {
      as: w.ownerA,
      body: {
        reason: 'Accept concise notation as full derivation',
        questionUpdates: [{ questionId: longQ.questionId, awardedMarks: 4 }],
      },
    });
    assert.equal(reEval.status, 200);
    assert.equal(reEval.body.data.evaluation.totalMarks, 13);
    assert.equal(reEval.body.data.evaluation.percentage, 65);
  });
});
