// tests/unit/questionBank.client-presentation.test.js
// Module 26 Sprint 07 — Client Zod Schemas, Payload Formatting, and Presentation Helpers Unit Tests.

const { describe, it, before } = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { pathToFileURL } = require('url');

const CLIENT = path.resolve(__dirname, '../../client/src');
let pres;

describe('Module 26 Sprint 07 — Question Bank Client Validation & Presentation Helpers', () => {
  before(async () => {
    pres = await import(pathToFileURL(path.join(CLIENT, 'utils/questionBankPresentation.js')).href);
  });

  it('validates MCQ, True/False, Fill-in-Blank, and subjective schemas cleanly with Zod', () => {
    const validMcq = {
      ...pres.buildQuestionEditorDefaults(null),
      questionType: 'single_choice',
      questionText: 'What is the chemical symbol for Gold?',
      marks: 4,
      negativeMarks: 1,
      tagsInput: 'Chemistry, Elements, chemistry',
      options: [
        { optionId: 'opt_1', text: 'Ag', attachmentFileId: null, isCorrect: false },
        { optionId: 'opt_2', text: 'Au', attachmentFileId: null, isCorrect: true },
      ],
    };

    const parsed = pres.questionEditorSchema.safeParse(validMcq);
    assert.equal(parsed.success, true, JSON.stringify(parsed.error?.issues));

    const payload = pres.buildQuestionPayload(parsed.data, { attachmentFileIds: ['65f000000000000000000001'] });
    assert.deepEqual(payload.answerKey.correctOptionIds, ['opt_2']);
    assert.deepEqual(payload.tags, ['chemistry', 'elements']);
    assert.equal(payload.attachmentFileIds.length, 1);

    // Reject single_choice with 2 correct options
    const badSingle = {
      ...validMcq,
      options: [
        { optionId: 'opt_1', text: 'Ag', isCorrect: true },
        { optionId: 'opt_2', text: 'Au', isCorrect: true },
      ],
    };
    assert.equal(pres.questionEditorSchema.safeParse(badSingle).success, false);

    // Reject negativeMarks > marks
    const badNeg = { ...validMcq, marks: 1, negativeMarks: 2 };
    assert.equal(pres.questionEditorSchema.safeParse(badNeg).success, false);

    // Reject fill_blank without accepted answers
    const badFill = {
      ...pres.buildQuestionEditorDefaults(null),
      questionType: 'fill_blank',
      questionText: 'Water freezes at ___ C.',
      marks: 2,
      negativeMarks: 0,
      acceptedAnswersText: '',
    };
    assert.equal(pres.questionEditorSchema.safeParse(badFill).success, false);

    const validFill = { ...badFill, acceptedAnswersText: '0\nzero' };
    const fillParsed = pres.questionEditorSchema.safeParse(validFill);
    assert.equal(fillParsed.success, true);
    const fillPayload = pres.buildQuestionPayload(fillParsed.data);
    assert.deepEqual(fillPayload.answerKey.acceptedAnswers, ['0', 'zero']);
    assert.deepEqual(fillPayload.options, []);
  });

  it('hydrates edit defaults from server question records and respects CourseSubject filtering', () => {
    const serverQ = {
      _id: 'q1',
      branchId: 'b1',
      subjectId: 's1',
      courseId: 'c1',
      questionType: 'multiple_choice',
      questionText: 'Select prime numbers.',
      options: [
        { optionId: 'opt_1', text: '2' },
        { optionId: 'opt_2', text: '3' },
        { optionId: 'opt_3', text: '4' },
      ],
      answerKey: { correctOptionIds: ['opt_1', 'opt_2'] },
      explanation: '2 and 3 have only two divisors.',
      difficulty: 'easy',
      marks: 4,
      negativeMarks: 1,
      partialMarkingAllowed: true,
      tags: ['math', 'primes'],
      status: 'published',
    };

    const defaults = pres.buildQuestionEditorDefaults(serverQ);
    assert.equal(defaults.options[0].isCorrect, true);
    assert.equal(defaults.options[1].isCorrect, true);
    assert.equal(defaults.options[2].isCorrect, false);
    assert.equal(defaults.tagsInput, 'math, primes');
    assert.equal(defaults.status, 'published');

    const links = [{ courseId: 'c1', subjectId: 's1' }];
    assert.equal(pres.canShowAcademicFilterSubject('c1', 's1', links), true);
    assert.equal(pres.canShowAcademicFilterSubject('c1', 's2', links), false);
    assert.equal(pres.canShowAcademicFilterSubject('', 's2', links), true);
  });

  it('builds and validates Module 28 advanced structured payloads (matching, ordering, numerical, passage, image_based)', () => {
    assert.equal(pres.QUESTION_TYPES.length, 14);
    assert.equal(pres.ADVANCED_STRUCTURED_TYPES.has('matching'), true);
    assert.equal(pres.ADVANCED_STRUCTURED_TYPES.has('multi_part'), true);

    const matchingCfg = {
      matchingPairs: [
        { leftId: 'L1', leftText: 'Ohm', rightId: 'R1', rightText: 'Resistance' },
        { leftId: 'L2', leftText: 'Volt', rightId: 'R2', rightText: 'Potential Difference' },
      ],
    };
    assert.equal(pres.validateAdvancedEditorConfig('matching', matchingCfg).valid, true);
    const matchingPayload = pres.buildQuestionPayload(
      {
        ...pres.buildQuestionEditorDefaults(null),
        questionType: 'matching',
        questionText: 'Match physical units.',
        marks: 4,
      },
      { advancedConfig: matchingCfg }
    );
    assert.equal(matchingPayload.typeConfig.matching.leftItems.length, 2);
    assert.deepEqual(matchingPayload.answerKey.matchingPairs, [
      { leftId: 'L1', rightId: 'R1' },
      { leftId: 'L2', rightId: 'R2' },
    ]);

    const numBad = { numericalComparisonMode: 'range', numericalMinValue: 10, numericalMaxValue: 5 };
    assert.equal(pres.validateAdvancedEditorConfig('numerical', numBad).valid, false);
    const numOk = {
      numericalComparisonMode: 'exact_tolerance',
      numericalUnit: 'm/s',
      numericalPrecision: 2,
      numericalExactValue: 9.81,
      numericalTolerance: 0.05,
    };
    assert.equal(pres.validateAdvancedEditorConfig('numerical', numOk).valid, true);
    const numPayload = pres.buildQuestionPayload(
      { ...pres.buildQuestionEditorDefaults(null), questionType: 'numerical', questionText: 'Value of g?', marks: 2 },
      { advancedConfig: numOk }
    );
    assert.equal(numPayload.typeConfig.numerical.unit, 'm/s');
    assert.equal(numPayload.answerKey.numericalKey.exactValue, 9.81);

    // Hydrate round-trip from server passage record
    const passageServer = {
      _id: 'pq1',
      questionType: 'passage',
      questionText: 'Read and answer.',
      marks: 4,
      typeConfig: {
        passage: { title: 'Optics', passageText: 'Light bends when entering a denser medium at an angle.' },
        subQuestions: [
          {
            subId: 'S1',
            questionType: 'single_choice',
            questionText: 'Phenomenon name?',
            marks: 2,
            options: [{ optionId: 'opt_1', text: 'Refraction' }, { optionId: 'opt_2', text: 'Diffraction' }],
          },
          { subId: 'S2', questionType: 'fill_blank', questionText: 'Unit of power of lens?', marks: 2 },
        ],
      },
      answerKey: {
        subQuestionKeys: [
          { subId: 'S1', correctOptionIds: ['opt_1'] },
          { subId: 'S2', acceptedAnswers: ['dioptre'] },
        ],
      },
    };
    const hydratedAdv = pres.buildAdvancedEditorDefaults(passageServer);
    assert.equal(hydratedAdv.passageTitle, 'Optics');
    assert.equal(hydratedAdv.subQuestions.length, 2);
    assert.equal(hydratedAdv.subQuestions[0].correctIdx, 0);
    assert.equal(hydratedAdv.subQuestions[1].acceptedAnswer, 'dioptre');

    assert.equal(
      pres.validateAdvancedEditorConfig('image_based', { imageInteractionMode: 'descriptive' }, { attachmentCount: 0 }).valid,
      false
    );
    assert.equal(
      pres.validateAdvancedEditorConfig('image_based', { imageInteractionMode: 'descriptive' }, { attachmentCount: 1 }).valid,
      true
    );
  });
});
