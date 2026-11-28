// tests/api/questionEngine.api.test.js
// Module 28 Sprint 08 — Unified Polymorphic Question Engine Delivery, Validation, Auto/Hybrid/Manual Evaluation & History APIs.

const { describe, it, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const db = require('../helpers/db');
const api = require('../helpers/api');
const { build } = require('../helpers/world');
const { src } = require('../helpers/server');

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
let fileImg;

describe('Module 28 Sprint 08 — Unified Polymorphic Question Engine APIs', () => {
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

    [subjectA, tutorProfile, fileImg] = await Promise.all([
      Subject.create({ instituteId: w.A._id, name: 'Physics', subjectCode: 'PHY', createdBy: w.ownerA._id }),
      Tutor.create({
        instituteId: w.A._id,
        tutorCode: 'TUT-2808',
        firstName: 'Anil',
        lastName: 'Kapoor',
        email: 'anil@test.local',
        linkedUserId: w.tutorA1._id,
        status: 'active',
      }),
      File.create({
        instituteId: w.A._id,
        originalName: 'pendulum.png',
        storedName: 'pendulum-2808.png',
        storageKey: 'test/pendulum-2808.png',
        publicId: 'adv-2808-img',
        mimeType: 'image/png',
        extension: 'png',
        sizeBytes: 2048,
        category: 'question_bank',
        accessLevel: 'restricted',
        resourceTypeRef: 'None',
        uploadedBy: w.tutorA1._id,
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

  it('delivers mixed advanced types cleanly, strips answer keys, evaluates auto/hybrid/manual, and preserves manual grade history', async () => {
    const bank = (await http.post('/api/question-banks', {
      as: w.tutorA1,
      body: { name: 'Module 28 Mixed Exam Pool', branchId: String(w.a1._id), visibility: 'department' },
    })).body.data.questionBank;

    const qNum = (await http.post('/api/questions', {
      as: w.tutorA1,
      body: {
        branchId: String(w.a1._id),
        subjectId: String(subjectA._id),
        questionType: 'numerical',
        questionText: 'Value of g in m/s^2?',
        typeConfig: { numerical: { unit: 'm/s^2', decimalPrecision: 2 } },
        answerKey: { numericalKey: { comparisonMode: 'exact_tolerance', exactValue: 9.8, tolerance: 0.05 } },
        marks: 4,
        negativeMarks: 1,
        status: 'published',
        questionBankId: bank._id,
      },
    })).body.data.question;

    const qMatch = (await http.post('/api/questions', {
      as: w.tutorA1,
      body: {
        branchId: String(w.a1._id),
        subjectId: String(subjectA._id),
        questionType: 'matching',
        questionText: 'Match physical quantity with SI unit.',
        typeConfig: {
          matching: {
            leftItems: [{ itemId: 'L1', text: 'Force' }, { itemId: 'L2', text: 'Energy' }],
            rightItems: [{ itemId: 'R1', text: 'Newton' }, { itemId: 'R2', text: 'Joule' }],
          },
        },
        answerKey: { matchingPairs: [{ leftId: 'L1', rightId: 'R1' }, { leftId: 'L2', rightId: 'R2' }] },
        marks: 4,
        partialMarkingAllowed: true,
        status: 'published',
        questionBankId: bank._id,
      },
    })).body.data.question;

    const qImg = (await http.post('/api/questions', {
      as: w.tutorA1,
      body: {
        branchId: String(w.a1._id),
        subjectId: String(subjectA._id),
        questionType: 'image_based',
        questionText: 'What is shown at point X on the pendulum diagram?',
        attachmentFileIds: [String(fileImg._id)],
        typeConfig: { imageQuestion: { interactionMode: 'fill_blank', altText: 'Pendulum diagram' } },
        answerKey: { acceptedAnswers: ['Mean Position', 'Equilibrium'] },
        marks: 2,
        status: 'published',
        questionBankId: bank._id,
      },
    })).body.data.question;

    const qDesc = (await http.post('/api/questions', {
      as: w.tutorA1,
      body: {
        branchId: String(w.a1._id),
        subjectId: String(subjectA._id),
        questionType: 'descriptive',
        questionText: 'Derive the time period T = 2*pi*sqrt(L/g).',
        marks: 5,
        status: 'published',
        questionBankId: bank._id,
      },
    })).body.data.question;

    // 1. Key-stripped delivery
    const delRes = await http.post('/api/question-engine/delivery', {
      as: w.tutorA1,
      body: { questionBankId: bank._id, seed: 'exam-seed-1' },
    });
    assert.equal(delRes.status, 200, JSON.stringify(delRes.body));
    assert.equal(delRes.body.data.totalQuestions, 4);
    for (const dq of delRes.body.data.questions) {
      assert.equal(dq.answerKey, undefined);
      assert.equal(dq.explanation, undefined);
    }

    // 2. Unified evaluation across all 4 items
    const evalRes = await http.post('/api/question-engine/evaluate', {
      as: w.tutorA1,
      body: {
        includeAnswerKey: false,
        items: [
          { questionId: qNum._id, response: { numericalValue: 9.81 } }, // +4
          { questionId: qMatch._id, response: { matchingPairs: [{ leftId: 'L1', rightId: 'R1' }, { leftId: 'L2', rightId: 'R1' }] } }, // partial +2
          { questionId: qImg._id, response: { textResponse: 'equilibrium' } }, // +2
          { questionId: qDesc._id, response: { textResponse: 'Using restoring torque -mgL sin(theta)...' } }, // manual pending (0 auto)
        ],
      },
    });
    assert.equal(evalRes.status, 200, JSON.stringify(evalRes.body));
    assert.equal(evalRes.body.data.summary.autoAwardedMarks, 8);
    assert.equal(evalRes.body.data.summary.totalMaxMarks, 15);
    assert.equal(evalRes.body.data.summary.autoGradedCount, 3);
    assert.equal(evalRes.body.data.summary.pendingManualCount, 1);

    // 3. Instructor records manual grade on descriptive breakdown while preserving original rawResponse
    const descBreakdown = evalRes.body.data.breakdown[3];
    const manualRes = await http.post('/api/question-engine/manual-grade-preview', {
      as: w.tutorA1,
      body: {
        evaluationRecord: {
          maxMarks: descBreakdown.maxMarks,
          awardedMarks: descBreakdown.awardedMarks,
          rawResponse: descBreakdown.rawResponse,
          manualReviewHistory: [],
        },
        awardedMarks: 4.5,
        feedback: 'Clear small-angle approximation.',
        criterionScores: [{ criterion: 'Free-body diagram', marks: 2 }, { criterion: 'SHM equation', marks: 2.5 }],
      },
    });
    assert.equal(manualRes.status, 200, JSON.stringify(manualRes.body));
    assert.equal(manualRes.body.data.evaluationStatus, 'manually_evaluated');
    assert.equal(manualRes.body.data.awardedMarks, 4.5);
    assert.equal(manualRes.body.data.rawResponse.textResponse, 'Using restoring torque -mgL sin(theta)...');
    assert.equal(manualRes.body.data.manualReviewHistory.length, 1);
  });
});
