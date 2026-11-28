// tests/security/mcqEngine.security.test.js
// Module 27 Sprint 09 — Security Hardening (Tampered Marks, Forged Options, Answer-Key Secrecy, Tenant Isolation) & Accessibility/Responsive Invariants.

const { describe, it, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const db = require('../helpers/db');
const api = require('../helpers/api');
const { build } = require('../helpers/world');
const { src } = require('../helpers/server');

const Question = src('models/Question');
const QuestionBank = src('models/QuestionBank');
const QuestionBankItem = src('models/QuestionBankItem');
const Subject = src('models/Subject');
const Tutor = src('models/Tutor');
const TutorBranchAssignment = src('models/TutorBranchAssignment');

let http;
let w;
let subjectA;
let tutorProfile;

describe('Module 27 Sprint 09 — MCQ Engine Security, Tenant Isolation & Accessibility', () => {
  before(async () => {
    await db.connect();
    await db.syncIndexes(Question, QuestionBank, QuestionBankItem, Subject, Tutor, TutorBranchAssignment);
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
        tutorCode: 'TUT-2709',
        firstName: 'Neel',
        lastName: 'Verma',
        email: 'neel@test.local',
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

  it('blocks tampered marks, forged option IDs, answer-key leaks, unauthorized roles, and cross-institute access', async () => {
    const pubQ = (await http.post('/api/questions', {
      as: w.tutorA1,
      body: {
        branchId: String(w.a1._id),
        subjectId: String(subjectA._id),
        questionType: 'single_choice',
        questionText: 'Planck constant symbol?',
        options: [
          { optionId: 'a', text: 'h' },
          { optionId: 'b', text: 'k' },
        ],
        answerKey: { correctOptionIds: ['a'] },
        explanation: 'Represented by h.',
        marks: 4,
        negativeMarks: 1,
        status: 'published',
      },
    })).body.data.question;

    const ownerDraftQ = (await http.post('/api/questions', {
      as: w.ownerA,
      body: {
        branchId: String(w.a2._id),
        questionType: 'true_false',
        questionText: 'Owner draft secret TF question.',
        answerKey: { correctOptionIds: ['opt_true'] },
        status: 'draft',
      },
    })).body.data.question;

    // 1. Non-staff roles blocked with 403
    for (const actor of [w.studentA1, w.parentA1, w.superAdmin]) {
      assert.equal((await http.get('/api/mcq-engine/policies', { as: actor })).status, 403);
      assert.equal(
        (await http.post('/api/mcq-engine/delivery-preview', { as: actor, body: { questionIds: [pubQ._id] } })).status,
        403
      );
      assert.equal(
        (await http.post('/api/mcq-engine/evaluate-preview', {
          as: actor,
          body: { items: [{ questionId: pubQ._id, selectedOptionIds: ['a'] }] },
        })).status,
        403
      );
    }

    // 2. Cross-tenant isolation (including forged X-Institute-Id header) -> 404
    const crossDelivery = await http.post('/api/mcq-engine/delivery-preview', {
      as: w.ownerB,
      headers: { 'X-Institute-Id': String(w.A._id) },
      body: { questionIds: [pubQ._id] },
    });
    assert.equal(crossDelivery.status, 404);

    const crossEval = await http.post('/api/mcq-engine/evaluate-preview', {
      as: w.ownerB,
      headers: { 'X-Institute-Id': String(w.A._id) },
      body: { items: [{ questionId: pubQ._id, selectedOptionIds: ['a'] }] },
    });
    assert.equal(crossEval.status, 404);

    // 3. Tutor cannot deliver or evaluate owner's unpublished draft in unassigned branch
    assert.equal(
      (await http.post('/api/mcq-engine/delivery-preview', { as: w.tutorA1, body: { questionIds: [ownerDraftQ._id] } })).status,
      404
    );

    // 4. Tampered client score / marks / isCorrect fields rejected by strict Zod validator
    const tamperedItem = await http.post('/api/mcq-engine/evaluate-preview', {
      as: w.tutorA1,
      body: {
        items: [{ questionId: pubQ._id, selectedOptionIds: ['b'], awardedMarks: 100, isCorrect: true }],
      },
    });
    assert.equal(tamperedItem.status, 400);

    // 5. Duplicate and forged option IDs rejected cleanly
    assert.equal(
      (await http.post('/api/mcq-engine/validate-response', {
        as: w.tutorA1,
        body: { questionId: pubQ._id, selectedOptionIds: ['a', 'a'] },
      })).status,
      400
    );
    assert.equal(
      (await http.post('/api/mcq-engine/validate-response', {
        as: w.tutorA1,
        body: { questionId: pubQ._id, selectedOptionIds: ['forged_id'] },
      })).status,
      400
    );

    // When masked mode is active, submitting raw canonical 'a' instead of masked alias fails 400
    assert.equal(
      (await http.post('/api/mcq-engine/validate-response', {
        as: w.tutorA1,
        body: { questionId: pubQ._id, selectedOptionIds: ['a'], maskOptionIds: true, seed: 's1' },
      })).status,
      400
    );

    // 6. includeAnswerKey: false strictly omits correctOptionIds and explanation
    const evalSafe = await http.post('/api/mcq-engine/evaluate-preview', {
      as: w.tutorA1,
      body: {
        items: [{ questionId: pubQ._id, selectedOptionIds: ['a'] }],
        includeAnswerKey: false,
      },
    });
    assert.equal(evalSafe.status, 200);
    assert.equal(evalSafe.body.data.breakdown[0].correctOptionIds, undefined);
    assert.equal(evalSafe.body.data.breakdown[0].explanation, undefined);
    assert.equal(evalSafe.body.data.breakdown[0].awardedMarks, 4);
  });

  it('maintains ARIA keyboard accessibility and responsive layout invariants across all MCQ UI components', () => {
    const mcqDir = path.resolve(__dirname, '../../client/src/components/mcq');
    const files = [
      'SingleChoiceQuestion.jsx',
      'MultipleChoiceQuestion.jsx',
      'TrueFalseQuestion.jsx',
      'MCQQuestionRenderer.jsx',
      'QuestionNavigation.jsx',
      'McqSimulatorModal.jsx',
    ];

    const joined = files.map((f) => fs.readFileSync(path.join(mcqDir, f), 'utf8')).join('\n');
    assert.ok(!joined.includes('dangerouslySetInnerHTML'), 'MCQ components must never use dangerouslySetInnerHTML');

    const sc = fs.readFileSync(path.join(mcqDir, 'SingleChoiceQuestion.jsx'), 'utf8');
    const mc = fs.readFileSync(path.join(mcqDir, 'MultipleChoiceQuestion.jsx'), 'utf8');
    const tf = fs.readFileSync(path.join(mcqDir, 'TrueFalseQuestion.jsx'), 'utf8');
    const nav = fs.readFileSync(path.join(mcqDir, 'QuestionNavigation.jsx'), 'utf8');

    assert.match(sc, /role="radiogroup"/);
    assert.match(sc, /role="radio"/);
    assert.match(sc, /ArrowDown/);
    assert.match(mc, /role="group"/);
    assert.match(mc, /role="checkbox"/);
    assert.match(mc, /ArrowUp/);
    assert.match(tf, /sm:grid-cols-2/);
    assert.match(tf, /role="radiogroup"/);
    assert.match(nav, /aria-current=/);
    assert.match(nav, /lg:block/);
    assert.match(nav, /aria-expanded=/);
  });
});
