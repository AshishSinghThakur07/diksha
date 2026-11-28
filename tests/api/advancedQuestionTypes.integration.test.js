// tests/api/advancedQuestionTypes.integration.test.js
// Module 28 Sprint 10 — End-to-End Integration across all 14 Question Types, Versioning, Bulk Import, Delivery, Validation & Evaluation.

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
let diagramFile;

describe('Module 28 Sprint 10 — Full 14-Type Advanced Question Lifecycle Integration', () => {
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

    [subjectA, tutorProfile, diagramFile] = await Promise.all([
      Subject.create({ instituteId: w.A._id, name: 'Integrated Science', subjectCode: 'SCI', createdBy: w.ownerA._id }),
      Tutor.create({
        instituteId: w.A._id,
        tutorCode: 'TUT-2810',
        firstName: 'Meera',
        lastName: 'Iyer',
        email: 'meera2810@test.local',
        linkedUserId: w.tutorA1._id,
        status: 'active',
      }),
      File.create({
        instituteId: w.A._id,
        originalName: 'circuit.png',
        storedName: 'circuit-2810.png',
        storageKey: 'test/circuit-2810.png',
        publicId: 'adv-2810-circuit',
        mimeType: 'image/png',
        extension: 'png',
        sizeBytes: 4096,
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

  it('creates, collects, versions, delivers, validates, and evaluates all 14 question types end-to-end', async () => {
    const bank = (
      await http.post('/api/question-banks', {
        as: w.tutorA1,
        body: { name: 'Master 14-Type Suite', branchId: String(w.a1._id), visibility: 'department' },
      })
    ).body.data.questionBank;

    const specs = [
      {
        questionType: 'single_choice',
        questionText: 'SI unit of electric current?',
        options: [{ optionId: 'o1', text: 'Ampere' }, { optionId: 'o2', text: 'Volt' }],
        answerKey: { correctOptionIds: ['o1'] },
        marks: 2,
      },
      {
        questionType: 'multiple_choice',
        questionText: 'Select noble gases.',
        options: [{ optionId: 'o1', text: 'Helium' }, { optionId: 'o2', text: 'Argon' }, { optionId: 'o3', text: 'Oxygen' }],
        answerKey: { correctOptionIds: ['o1', 'o2'] },
        partialMarkingAllowed: true,
        marks: 4,
      },
      {
        questionType: 'true_false',
        questionText: 'Sound requires a medium to propagate.',
        options: [{ optionId: 'opt_true', text: 'True' }, { optionId: 'opt_false', text: 'False' }],
        answerKey: { correctOptionIds: ['opt_true'] },
        marks: 1,
      },
      {
        questionType: 'fill_blank',
        questionText: 'Water has [[b1]] hydrogen atom(s) and [[b2]] oxygen atom(s).',
        typeConfig: { blanks: [{ blankId: 'b1', label: 'H count' }, { blankId: 'b2', label: 'O count' }] },
        answerKey: {
          blankAnswers: [
            { blankId: 'b1', acceptedAnswers: ['2', 'two'] },
            { blankId: 'b2', acceptedAnswers: ['1', 'one'] },
          ],
        },
        marks: 2,
      },
      {
        questionType: 'short_answer',
        questionText: 'State Ohms law formula.',
        answerKey: { acceptedAnswers: ['V = IR', 'V=IR'], sampleAnswer: 'V = I * R' },
        marks: 2,
      },
      {
        questionType: 'long_answer',
        questionText: 'Explain Kirchhoffs loop and junction laws.',
        typeConfig: { minWordCount: 10, maxWordCount: 500 },
        answerKey: { sampleAnswer: 'Charge and energy conservation...', rubric: '2 marks each' },
        marks: 4,
      },
      {
        questionType: 'subjective',
        questionText: 'Discuss magnetic hysteresis loss.',
        answerKey: { rubric: 'Area of B-H loop' },
        marks: 3,
      },
      {
        questionType: 'descriptive',
        questionText: 'Derive equivalent resistance in parallel resistors.',
        answerKey: { sampleAnswer: '1/R = 1/R1 + 1/R2' },
        marks: 5,
      },
      {
        questionType: 'matching',
        questionText: 'Match component to unit.',
        typeConfig: {
          matching: {
            leftItems: [{ itemId: 'L1', text: 'Resistance' }, { itemId: 'L2', text: 'Capacitance' }],
            rightItems: [{ itemId: 'R1', text: 'Ohm' }, { itemId: 'R2', text: 'Farad' }],
          },
        },
        answerKey: { matchingPairs: [{ leftId: 'L1', rightId: 'R1' }, { leftId: 'L2', rightId: 'R2' }] },
        marks: 4,
      },
      {
        questionType: 'ordering',
        questionText: 'Order stages of scientific method.',
        typeConfig: {
          ordering: {
            items: [{ itemId: 'I1', text: 'Observe' }, { itemId: 'I2', text: 'Hypothesize' }, { itemId: 'I3', text: 'Experiment' }],
          },
        },
        answerKey: { correctOrderIds: ['I1', 'I2', 'I3'] },
        marks: 3,
      },
      {
        questionType: 'numerical',
        questionText: 'Resistivity threshold interval?',
        typeConfig: { numerical: { unit: 'Ohm-m', decimalPrecision: 2 } },
        answerKey: { numericalKey: { comparisonMode: 'range', minValue: 1.5, maxValue: 2.0 } },
        marks: 3,
      },
      {
        questionType: 'passage',
        questionText: 'Comprehension on semiconductors.',
        typeConfig: {
          passage: { title: 'Silicon', passageText: 'Silicon has band gap 1.1 eV at 300K and forms covalent crystals.' },
          subQuestions: [
            { subId: 'S1', questionType: 'numerical', questionText: 'Band gap in eV?', marks: 2 },
            { subId: 'S2', questionType: 'fill_blank', questionText: 'Bond type?', marks: 2 },
          ],
        },
        answerKey: {
          subQuestionKeys: [
            { subId: 'S1', numericalKey: { comparisonMode: 'exact_tolerance', exactValue: 1.1, tolerance: 0.05 } },
            { subId: 'S2', acceptedAnswers: ['covalent'] },
          ],
        },
        marks: 4,
      },
      {
        questionType: 'image_based',
        questionText: 'Identify series resistor configuration shown in diagram.',
        attachmentFileIds: [String(diagramFile._id)],
        typeConfig: { imageQuestion: { interactionMode: 'single_choice', caption: 'Circuit Diagram' } },
        options: [{ optionId: 'opt_1', text: 'Series' }, { optionId: 'opt_2', text: 'Parallel' }],
        answerKey: { correctOptionIds: ['opt_1'] },
        marks: 2,
      },
      {
        questionType: 'multi_part',
        questionText: 'Solve composite circuit problem.',
        typeConfig: {
          subQuestions: [
            { subId: 'P1', questionType: 'numerical', questionText: 'Total resistance?', marks: 2 },
            { subId: 'P2', questionType: 'descriptive', questionText: 'Justify current division.', marks: 3 },
          ],
        },
        answerKey: {
          subQuestionKeys: [
            { subId: 'P1', numericalKey: { comparisonMode: 'exact_tolerance', exactValue: 12, tolerance: 0 } },
            { subId: 'P2', sampleAnswer: 'Inversely proportional to resistance' },
          ],
        },
        marks: 5,
      },
    ];

    const createdByType = {};
    for (const s of specs) {
      const res = await http.post('/api/questions', {
        as: w.tutorA1,
        body: {
          branchId: String(w.a1._id),
          subjectId: String(subjectA._id),
          status: 'published',
          questionBankId: bank._id,
          ...s,
        },
      });
      assert.equal(res.status, 201, `Failed creating ${s.questionType}: ${JSON.stringify(res.body)}`);
      createdByType[s.questionType] = res.body.data.question;
    }

    assert.equal(Object.keys(createdByType).length, 14);

    // Verify metadata reflects all 14 types
    const metaRes = await http.get('/api/question-engine/metadata', { as: w.tutorA1 });
    assert.equal(metaRes.status, 200);
    assert.equal(metaRes.body.data.questionTypes.length, 14);

    // Edit numerical question (simulating historical assessment protection) -> preserves v1 in QuestionVersion
    await Question.updateOne({ _id: createdByType.numerical._id }, { $set: { usageCount: 2 } }).byTenant(w.A._id);
    const updRes = await http.patch(`/api/questions/${createdByType.numerical._id}`, {
      as: w.tutorA1,
      body: { marks: 4, changeNote: 'Updated numerical weight to 4' },
    });
    assert.equal(updRes.status, 200);
    assert.equal(updRes.body.data.question.version, 2);

    const histRes = await http.get(`/api/questions/${createdByType.numerical._id}/versions`, { as: w.tutorA1 });
    assert.equal(histRes.status, 200);
    assert.equal(histRes.body.data.versions.length, 2);
    const v1 = histRes.body.data.versions.find((v) => v.version === 1);
    assert.equal(v1.summary.marks, 3);

    const v1Detail = await http.get(`/api/questions/${createdByType.numerical._id}/versions/1`, { as: w.tutorA1 });
    assert.equal(v1Detail.status, 200);
    assert.equal(v1Detail.body.data.versionRecord.snapshot.marks, 3);
    assert.equal(v1Detail.body.data.versionRecord.snapshot.answerKey.numericalKey.minValue, 1.5);

    // Deliver entire collection and confirm keys are stripped across all 14 items
    const delRes = await http.post('/api/question-engine/delivery', {
      as: w.tutorA1,
      body: { questionBankId: bank._id, seed: 'suite-2810' },
    });
    assert.equal(delRes.status, 200);
    assert.equal(delRes.body.data.totalQuestions, 14);
    for (const dq of delRes.body.data.questions) {
      assert.equal(dq.answerKey, undefined);
      assert.equal(dq.explanation, undefined);
    }

    // Evaluate full 14-question submission
    const evalRes = await http.post('/api/question-engine/evaluate', {
      as: w.tutorA1,
      body: {
        items: [
          { questionId: createdByType.single_choice._id, response: { selectedOptionIds: ['o1'] } }, // +2
          { questionId: createdByType.multiple_choice._id, response: { selectedOptionIds: ['o1', 'o2'] } }, // +4
          { questionId: createdByType.true_false._id, response: { selectedOptionIds: ['opt_true'] } }, // +1
          { questionId: createdByType.fill_blank._id, response: { blankResponses: { b1: 'TWO', b2: '1' } } }, // +2
          { questionId: createdByType.short_answer._id, response: { textResponse: 'v = ir' } }, // +2 hybrid match
          { questionId: createdByType.long_answer._id, response: { textResponse: 'Energy and current sum to zero cleanly across loops and nodes.' } }, // manual
          { questionId: createdByType.subjective._id, response: { textResponse: 'Magnetic domain alignment lag.' } }, // manual
          { questionId: createdByType.descriptive._id, response: { textResponse: 'Total current equals I1 + I2.' } }, // manual
          { questionId: createdByType.matching._id, response: { matchingPairs: [{ leftId: 'L1', rightId: 'R1' }, { leftId: 'L2', rightId: 'R2' }] } }, // +4
          { questionId: createdByType.ordering._id, response: { orderedIds: ['I1', 'I2', 'I3'] } }, // +3
          { questionId: createdByType.numerical._id, response: { numericalValue: 1.75 } }, // +4 (updated marks)
          { questionId: createdByType.passage._id, response: { subResponses: { S1: { numericalValue: 1.12 }, S2: { textResponse: 'covalent' } } } }, // +4
          { questionId: createdByType.image_based._id, response: { selectedOptionIds: ['opt_1'] } }, // +2
          { questionId: createdByType.multi_part._id, response: { subResponses: { P1: { numericalValue: 12 }, P2: { textResponse: 'Conductance proportionality' } } } }, // +2 auto, +3 pending manual
        ],
      },
    });
    assert.equal(evalRes.status, 200, JSON.stringify(evalRes.body));
    // Auto marks: 2 + 4 + 1 + 2 + 2 + 0 + 0 + 0 + 4 + 3 + 4 + 4 + 2 + 2 = 30
    assert.equal(evalRes.body.data.summary.autoAwardedMarks, 30);
    assert.equal(evalRes.body.data.summary.pendingManualCount, 4); // long_answer, subjective, descriptive, multi_part
    assert.equal(evalRes.body.data.summary.totalMaxMarks, 45);
  });
});
