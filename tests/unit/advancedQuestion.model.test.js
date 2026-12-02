const records = require('../helpers/academicRecords');
// tests/unit/advancedQuestion.model.test.js
// Module 28 Sprint 02 — Extended Polymorphic Subdocuments, Invariants & Answer-Key Secrecy Unit Tests.

const { describe, it, before, after, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const { mongoose, connect, clear, disconnect, syncIndexes } = require('../helpers/db');
const { src } = require('../helpers/server');

const Question = src('models/Question');
const QuestionVersion = src('models/QuestionVersion');

describe('Module 28 Sprint 02 — Extended Polymorphic Question Subdocuments & Validation', () => {
  before(async () => {
    await connect();
    await syncIndexes(Question, QuestionVersion);
  });

  afterEach(async () => {
    await clear();
  });

  after(async () => {
    await disconnect();
  });

  it('creates matching, ordering, numerical, passage, image_based, descriptive, and multi_part questions with protected nested keys', async () => {
    const { instituteId: instId, userId } = await records.tenantRecords();
    const fileId = new mongoose.Types.ObjectId();

    const matchingQ = await Question.create({
      instituteId: instId,
      questionType: 'matching',
      questionText: 'Match each gas law with its constant variable.',
      typeConfig: {
        matching: {
          leftItems: [
            { itemId: 'L1', text: 'Boyle Law' },
            { itemId: 'L2', text: 'Charles Law' },
          ],
          rightItems: [
            { itemId: 'R1', text: 'Temperature' },
            { itemId: 'R2', text: 'Pressure' },
          ],
        },
      },
      answerKey: {
        matchingPairs: [
          { leftId: 'L1', rightId: 'R1' },
          { leftId: 'L2', rightId: 'R2' },
        ],
      },
      marks: 4,
      partialMarkingAllowed: true,
      createdBy: userId,
    });
    assert.equal(matchingQ.evaluationMethod, 'auto');

    // Default query hides matchingPairs inside answerKey
    const fetchedMatch = await Question.findById(matchingQ._id).byTenant(instId).lean();
    assert.equal(fetchedMatch.answerKey, undefined);

    const orderingQ = await Question.create({
      instituteId: instId,
      questionType: 'ordering',
      questionText: 'Arrange cellular mitosis phases in chronological order.',
      typeConfig: {
        ordering: {
          items: [
            { itemId: 'I1', text: 'Prophase' },
            { itemId: 'I2', text: 'Metaphase' },
            { itemId: 'I3', text: 'Anaphase' },
          ],
        },
      },
      answerKey: { correctOrderIds: ['I1', 'I2', 'I3'] },
      marks: 3,
      createdBy: userId,
    });
    assert.equal(orderingQ.evaluationMethod, 'auto');

    const numQ = await Question.create({
      instituteId: instId,
      questionType: 'numerical',
      questionText: 'Calculate value of pi rounded to 2 decimals.',
      typeConfig: { numerical: { unit: 'rad', decimalPrecision: 2 } },
      answerKey: { numericalKey: { comparisonMode: 'exact_tolerance', exactValue: 3.14, tolerance: 0.02 } },
      marks: 4,
      createdBy: userId,
    });
    assert.equal(numQ.evaluationMethod, 'auto');

    const passageQ = await Question.create({
      instituteId: instId,
      questionType: 'passage',
      questionText: 'Read the passage below and answer questions 1 and 2.',
      typeConfig: {
        passage: { title: 'Thermodynamics', passageText: 'Heat spontaneously flows from hotter bodies to colder bodies.' },
        subQuestions: [
          {
            subId: 'S1',
            questionType: 'true_false',
            questionText: 'Does heat flow spontaneously from cold to hot without external work?',
            options: [{ optionId: 'opt_true', text: 'True' }, { optionId: 'opt_false', text: 'False' }],
            marks: 2,
          },
          {
            subId: 'S2',
            questionType: 'numerical',
            questionText: 'Carnot efficiency (%) when Th=600K and Tc=300K?',
            marks: 4,
          },
        ],
      },
      answerKey: {
        subQuestionKeys: [
          { subId: 'S1', correctOptionIds: ['opt_false'] },
          { subId: 'S2', numericalKey: { comparisonMode: 'exact_tolerance', exactValue: 50, tolerance: 0.5 } },
        ],
      },
      marks: 6,
      createdBy: userId,
    });
    assert.equal(passageQ.evaluationMethod, 'auto');

    const imgQ = await Question.create({
      instituteId: instId,
      questionType: 'image_based',
      questionText: 'Identify the component labeled A on the diagram.',
      attachmentFileIds: [fileId],
      options: [{ optionId: 'a', text: 'Diode' }, { optionId: 'b', text: 'Capacitor' }],
      typeConfig: {
        imageQuestion: {
          interactionMode: 'single_choice',
          caption: 'Circuit figure 1',
          altText: 'Schematic with labeled component A',
          hotspots: [{ hotspotId: 'H1', label: 'A', xPercent: 45, yPercent: 30 }],
        },
      },
      answerKey: { correctOptionIds: ['a'] },
      marks: 4,
      createdBy: userId,
    });
    assert.equal(imgQ.evaluationMethod, 'auto');

    const multiPartQ = await Question.create({
      instituteId: instId,
      questionType: 'multi_part',
      questionText: 'Complete parts A and B.',
      typeConfig: {
        subQuestions: [
          { subId: 'P1', label: 'Part A', questionType: 'fill_blank', questionText: 'SI unit of energy is ___.', marks: 2 },
          { subId: 'P2', label: 'Part B', questionType: 'descriptive', questionText: 'Explain conservation of energy.', marks: 4 },
        ],
      },
      answerKey: {
        subQuestionKeys: [
          { subId: 'P1', acceptedAnswers: ['Joule', 'J'] },
          { subId: 'P2', rubric: 'Definition + real-world example' },
        ],
      },
      marks: 6,
      createdBy: userId,
    });
    assert.equal(multiPartQ.evaluationMethod, 'hybrid');

    const descQ = await Question.create({
      instituteId: instId,
      questionType: 'descriptive',
      questionText: 'Explain the working principle of an induction motor.',
      answerKey: { sampleAnswer: 'Rotating magnetic field induces rotor currents.' },
      marks: 8,
      createdBy: userId,
    });
    assert.equal(descQ.evaluationMethod, 'manual');
  });

  it('rejects malformed ordering permutations, mismatched pairs, negative tolerance, and image questions without attachments', async () => {
    const { instituteId: instId, userId } = await records.tenantRecords();

    await assert.rejects(
      () =>
        Question.create({
          instituteId: instId,
          questionType: 'ordering',
          questionText: 'Bad permutation ordering',
          typeConfig: { ordering: { items: [{ itemId: 'I1', text: 'First' }, { itemId: 'I2', text: 'Second' }] } },
          answerKey: { correctOrderIds: ['I1', 'I1'] },
          marks: 2,
          createdBy: userId,
        }),
      /ValidationError/
    );

    await assert.rejects(
      () =>
        Question.create({
          instituteId: instId,
          questionType: 'numerical',
          questionText: 'Invalid numerical range',
          answerKey: { numericalKey: { comparisonMode: 'range', minValue: 20, maxValue: 10 } },
          marks: 2,
          createdBy: userId,
        }),
      /ValidationError/
    );

    await assert.rejects(
      () =>
        Question.create({
          instituteId: instId,
          questionType: 'image_based',
          questionText: 'Image question missing attachment',
          typeConfig: { imageQuestion: { interactionMode: 'descriptive' } },
          marks: 2,
          createdBy: userId,
        }),
      /ValidationError/
    );

    await assert.rejects(
      () =>
        Question.create({
          instituteId: instId,
          questionType: 'matching',
          questionText: 'Invalid rightId target',
          typeConfig: {
            matching: {
              leftItems: [{ itemId: 'L1', text: 'A' }, { itemId: 'L2', text: 'B' }],
              rightItems: [{ itemId: 'R1', text: 'X' }, { itemId: 'R2', text: 'Y' }],
            },
          },
          answerKey: {
            matchingPairs: [{ leftId: 'L1', rightId: 'R99' }, { leftId: 'L2', rightId: 'R2' }],
          },
          marks: 2,
          createdBy: userId,
        }),
      /ValidationError/
    );
  });
});
