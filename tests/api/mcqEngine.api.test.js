// tests/api/mcqEngine.api.test.js
// Module 27 Sprint 08 — MCQ Engine Integration with Module 26 Question Bank & QuestionVersion Snapshots.

const { describe, it, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const db = require('../helpers/db');
const api = require('../helpers/api');
const { build } = require('../helpers/world');
const { src } = require('../helpers/server');

const Question = src('models/Question');
const QuestionBank = src('models/QuestionBank');
const QuestionBankItem = src('models/QuestionBankItem');
const QuestionVersion = src('models/QuestionVersion');
const Subject = src('models/Subject');
const Tutor = src('models/Tutor');
const TutorBranchAssignment = src('models/TutorBranchAssignment');

let http;
let w;
let subjectA;
let tutorProfile;

describe('Module 27 Sprint 08 — MCQ Engine Integration with Question Bank API', () => {
  before(async () => {
    await db.connect();
    await db.syncIndexes(Question, QuestionBank, QuestionBankItem, QuestionVersion, Subject, Tutor, TutorBranchAssignment);
    http = await api.start();
  });

  after(async () => {
    await http.stop();
    await db.disconnect();
  });

  beforeEach(async () => {
    await db.clear();
    w = await build({ subscriptions: true });

    [subjectA, tutorProfile] = await Promise.all([
      Subject.create({ instituteId: w.A._id, name: 'Chemistry', subjectCode: 'CHEM', createdBy: w.ownerA._id }),
      Tutor.create({
        instituteId: w.A._id,
        tutorCode: 'TUT-2708',
        firstName: 'Kiran',
        lastName: 'Bose',
        email: 'kiran@test.local',
        linkedUserId: w.tutorA1._id,
        status: 'active',
      }),
    ]);

    await TutorBranchAssignment.create({
      instituteId: w.A._id,
      tutorId: tutorProfile._id,
      branchId: w.a1._id,
      assignedBy: w.ownerA._id,
    });
  });

  it('delivers randomized key-stripped MCQs from Module 26, validates selections, and grades historical QuestionVersion snapshots', async () => {
    const policiesRes = await http.get('/api/mcq-engine/policies', { as: w.tutorA1 });
    assert.equal(policiesRes.status, 200);
    assert.deepEqual(policiesRes.body.data.questionTypes, ['single_choice', 'multiple_choice', 'true_false']);

    const bank = (await http.post('/api/question-banks', {
      as: w.tutorA1,
      body: { name: 'MCQ Drill Bank', branchId: String(w.a1._id), visibility: 'department' },
    })).body.data.questionBank;

    const q1 = (await http.post('/api/questions', {
      as: w.tutorA1,
      body: {
        branchId: String(w.a1._id),
        subjectId: String(subjectA._id),
        questionType: 'single_choice',
        questionText: 'Atomic number of Carbon is?',
        options: [
          { optionId: 'a', text: '6' },
          { optionId: 'b', text: '8' },
          { optionId: 'c', text: '12' },
        ],
        answerKey: { correctOptionIds: ['a'] },
        explanation: 'Carbon has 6 protons.',
        marks: 4,
        negativeMarks: 1,
        status: 'published',
        questionBankId: bank._id,
      },
    })).body.data.question;

    const q2 = (await http.post('/api/questions', {
      as: w.tutorA1,
      body: {
        branchId: String(w.a1._id),
        subjectId: String(subjectA._id),
        questionType: 'multiple_choice',
        questionText: 'Which are halogens?',
        options: [
          { optionId: 'a', text: 'Fluorine' },
          { optionId: 'b', text: 'Chlorine' },
          { optionId: 'c', text: 'Argon' },
        ],
        answerKey: { correctOptionIds: ['a', 'b'] },
        partialMarkingAllowed: true,
        marks: 4,
        negativeMarks: 1,
        status: 'published',
        questionBankId: bank._id,
      },
    })).body.data.question;

    // Non-MCQ subjective question rejected cleanly when requested directly
    const qSubj = (await http.post('/api/questions', {
      as: w.tutorA1,
      body: {
        branchId: String(w.a1._id),
        questionType: 'subjective',
        questionText: 'Write an essay on periodic trends.',
        marks: 5,
        status: 'published',
      },
    })).body.data.question;

    const subjDeliveryFail = await http.post('/api/mcq-engine/delivery-preview', {
      as: w.tutorA1,
      body: { questionIds: [qSubj._id] },
    });
    assert.equal(subjDeliveryFail.status, 400);
    assert.equal(subjDeliveryFail.body.code, 'UNSUPPORTED_MCQ_TYPE');

    // Delivery preview from questionBankId masks options & strips answerKeys
    const deliveryRes = await http.post('/api/mcq-engine/delivery-preview', {
      as: w.tutorA1,
      body: {
        questionBankId: bank._id,
        seed: 'attempt-seed-77',
        shuffleQuestions: true,
        shuffleOptions: true,
        maskOptionIds: true,
      },
    });
    assert.equal(deliveryRes.status, 200, JSON.stringify(deliveryRes.body));
    const deliveredQs = deliveryRes.body.data.questions;
    assert.equal(deliveredQs.length, 2);
    for (const dq of deliveredQs) {
      assert.equal(dq.answerKey, undefined);
      assert.equal(dq.explanation, undefined);
    }

    // Validate response endpoint with masked option ID returns clean status transition
    const dq1 = deliveredQs.find((q) => q.questionId === q1._id);
    const dq1SixOption = dq1.options.find((o) => o.text === '6');
    const dq2 = deliveredQs.find((q) => q.questionId === q2._id);
    const dq2Fluorine = dq2.options.find((o) => o.text === 'Fluorine');

    const valRes = await http.post('/api/mcq-engine/validate-response', {
      as: w.tutorA1,
      body: {
        questionId: q1._id,
        selectedOptionIds: [dq1SixOption.optionId],
        flaggedForReview: true,
        seed: 'attempt-seed-77',
        shuffleOptions: true,
        maskOptionIds: true,
      },
    });
    assert.equal(valRes.status, 200, JSON.stringify(valRes.body));
    assert.equal(valRes.body.data.status, 'answered_and_marked');
    assert.deepEqual(valRes.body.data.selectedOptionIds, ['a']);

    // Mutate q1 to v2 with marks=10 and different answer key, then verify evaluation against historical v1 snapshot STILL honors v1!
    await http.patch(`/api/questions/${q1._id}`, {
      as: w.tutorA1,
      body: {
        marks: 10,
        answerKey: { correctOptionIds: ['b'] },
        changeNote: 'Changed live v2 key to b and marks to 10',
      },
    });

    // Evaluate against historical v1 for q1 and q2 using the delivered masked optionIds
    const evalV1 = await http.post('/api/mcq-engine/evaluate-preview', {
      as: w.tutorA1,
      body: {
        items: [
          { questionId: q1._id, version: 1, selectedOptionIds: [dq1SixOption.optionId] },
          { questionId: q2._id, version: 1, selectedOptionIds: [dq2Fluorine.optionId] },
        ],
        seed: 'attempt-seed-77',
        shuffleQuestions: true,
        shuffleOptions: true,
        maskOptionIds: true,
      },
    });
    assert.equal(evalV1.status, 200, JSON.stringify(evalV1.body));
    assert.equal(evalV1.body.data.summary.totalMarksObtained, 6); // 4 (v1 full marks) + 2 (partial 1/2 of 4)
    assert.equal(evalV1.body.data.summary.totalMaxMarks, 8);
  });
});
