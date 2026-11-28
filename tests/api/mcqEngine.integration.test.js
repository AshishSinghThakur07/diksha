// tests/api/mcqEngine.integration.test.js
// Module 27 Sprint 10 — End-to-End Mixed MCQ Delivery, Navigation, Attachment Hydration, Shuffling & Scoring Integration.

const { describe, it, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const db = require('../helpers/db');
const api = require('../helpers/api');
const { build } = require('../helpers/world');
const { src } = require('../helpers/server');
const { generateToken } = src('utils/jwt');

const File = src('models/File');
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

const uploadMcqAttachment = async (user) => {
  const form = new globalThis.FormData();
  const pngStub = Buffer.from('89504e470d0a1a0a0000000d4948445200000001000000010802000000907753de', 'hex');
  form.append('file', new globalThis.Blob([pngStub], { type: 'image/png' }), 'optics-lens.png');
  form.append('category', 'question_bank');
  form.append('accessLevel', 'restricted');

  const res = await fetch(`${http.baseUrl}/api/files/upload`, {
    method: 'POST',
    headers: { Cookie: `token=${generateToken(String(user._id))}` },
    body: form,
  });
  return { status: res.status, body: await res.json() };
};

describe('Module 27 Sprint 10 — MCQ Engine End-to-End Workflows', () => {
  before(async () => {
    await db.connect();
    await db.syncIndexes(
      File,
      Question,
      QuestionBank,
      QuestionBankItem,
      QuestionVersion,
      Subject,
      Tutor,
      TutorBranchAssignment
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

    [subjectA, tutorProfile] = await Promise.all([
      Subject.create({ instituteId: w.A._id, name: 'Physics', subjectCode: 'PHY', createdBy: w.ownerA._id }),
      Tutor.create({
        instituteId: w.A._id,
        tutorCode: 'TUT-2710',
        firstName: 'Ritu',
        lastName: 'Sharma',
        email: 'ritu@test.local',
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

  it('executes full MCQ bank creation, diagram hydration, randomized delivery, state validation, and partial-marking evaluation', async () => {
    const fileRes = await uploadMcqAttachment(w.tutorA1);
    assert.equal(fileRes.status, 201);
    const attachmentId = fileRes.body.data.file._id;

    const bank = (await http.post('/api/question-banks', {
      as: w.tutorA1,
      body: { name: 'Optics & Waves Mixed Set', branchId: String(w.a1._id), visibility: 'department' },
    })).body.data.questionBank;

    // 1. Single-choice with diagram attachment
    const q1 = (await http.post('/api/questions', {
      as: w.tutorA1,
      body: {
        branchId: String(w.a1._id),
        subjectId: String(subjectA._id),
        questionType: 'single_choice',
        questionText: 'Focal length of a plane mirror is?',
        options: [
          { optionId: 'a', text: 'Zero' },
          { optionId: 'b', text: 'Infinity' },
          { optionId: 'c', text: '25 cm' },
        ],
        answerKey: { correctOptionIds: ['b'] },
        explanation: 'A plane mirror has infinite radius of curvature.',
        attachmentFileIds: [attachmentId],
        marks: 4,
        negativeMarks: 1,
        status: 'published',
        questionBankId: bank._id,
      },
    })).body.data.question;

    // 2. Multiple-choice with partial marking
    const q2 = (await http.post('/api/questions', {
      as: w.tutorA1,
      body: {
        branchId: String(w.a1._id),
        subjectId: String(subjectA._id),
        questionType: 'multiple_choice',
        questionText: 'Which phenomenon demonstrate wave nature of light?',
        options: [
          { optionId: 'a', text: 'Interference' },
          { optionId: 'b', text: 'Diffraction' },
          { optionId: 'c', text: 'Photoelectric effect' },
        ],
        answerKey: { correctOptionIds: ['a', 'b'] },
        partialMarkingAllowed: true,
        marks: 4,
        negativeMarks: 1,
        status: 'published',
        questionBankId: bank._id,
      },
    })).body.data.question;

    // 3. True/false left unanswered
    const q3 = (await http.post('/api/questions', {
      as: w.tutorA1,
      body: {
        branchId: String(w.a1._id),
        subjectId: String(subjectA._id),
        questionType: 'true_false',
        questionText: 'Convex mirror always produces virtual diminished image for real objects.',
        answerKey: { correctOptionIds: ['opt_true'] },
        marks: 2,
        negativeMarks: 0.5,
        status: 'published',
        questionBankId: bank._id,
      },
    })).body.data.question;

    // Randomized masked delivery
    const delivery = await http.post('/api/mcq-engine/delivery-preview', {
      as: w.tutorA1,
      body: {
        questionBankId: bank._id,
        seed: 'int-seed-42',
        shuffleQuestions: true,
        shuffleOptions: true,
        maskOptionIds: true,
      },
    });
    assert.equal(delivery.status, 200);
    assert.equal(delivery.body.data.totalQuestions, 3);

    const dq1 = delivery.body.data.questions.find((q) => q.questionId === q1._id);
    const dq2 = delivery.body.data.questions.find((q) => q.questionId === q2._id);
    assert.equal(dq1.attachments.length, 1);
    assert.equal(dq1.attachments[0].originalName, 'optics-lens.png');
    assert.equal(dq1.answerKey, undefined);

    const optInfinity = dq1.options.find((o) => o.text === 'Infinity');
    const optInterference = dq2.options.find((o) => o.text === 'Interference');

    // Step through validate-response (flagging q2, selecting q1)
    const v1 = await http.post('/api/mcq-engine/validate-response', {
      as: w.tutorA1,
      body: {
        questionId: q1._id,
        selectedOptionIds: [optInfinity.optionId],
        seed: 'int-seed-42',
        shuffleOptions: true,
        maskOptionIds: true,
      },
    });
    assert.equal(v1.body.data.status, 'answered');

    const v2 = await http.post('/api/mcq-engine/validate-response', {
      as: w.tutorA1,
      body: {
        questionId: q2._id,
        selectedOptionIds: [optInterference.optionId],
        flaggedForReview: true,
        seed: 'int-seed-42',
        shuffleOptions: true,
        maskOptionIds: true,
      },
    });
    assert.equal(v2.body.data.status, 'answered_and_marked');

    // Evaluate batch server-side under partial_proportional: q1=+4, q2=+2 (1/2 of 4), q3=0 -> 6/10 = 60%
    const finalEval = await http.post('/api/mcq-engine/evaluate-preview', {
      as: w.tutorA1,
      body: {
        items: [
          { questionId: q1._id, selectedOptionIds: [optInfinity.optionId] },
          { questionId: q2._id, selectedOptionIds: [optInterference.optionId] },
          { questionId: q3._id, selectedOptionIds: [] },
        ],
        seed: 'int-seed-42',
        shuffleQuestions: true,
        shuffleOptions: true,
        maskOptionIds: true,
        policy: { partialMarkingMode: 'partial_proportional' },
        includeAnswerKey: true,
      },
    });

    assert.equal(finalEval.status, 200, JSON.stringify(finalEval.body));
    assert.equal(finalEval.body.data.summary.totalMarksObtained, 6);
    assert.equal(finalEval.body.data.summary.totalMaxMarks, 10);
    assert.equal(finalEval.body.data.summary.percentage, 60);
    assert.equal(finalEval.body.data.summary.correctCount, 1);
    assert.equal(finalEval.body.data.summary.partialCount, 1);
    assert.equal(finalEval.body.data.summary.unansweredCount, 1);
  });
});
