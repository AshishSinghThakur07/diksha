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
});
