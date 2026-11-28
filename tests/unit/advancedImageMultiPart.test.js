// tests/unit/advancedImageMultiPart.test.js
// Module 28 Sprint 07 — Image-Based & Multi-Part Validation and Heterogeneous Evaluation Tests.

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { src } = require('../helpers/server');

const imEngine = src('services/questions/imageMultiPart.engine');

describe('Module 28 Sprint 07 — Image-Based & Multi-Part Question Engines', () => {
  it('validates image attachment presence and grades choice/numerical image questions deterministically', () => {
    assert.throws(
      () =>
        imEngine.validateImageBasedResponse({
          question: { questionType: 'image_based', attachmentFileIds: [], typeConfig: { imageQuestion: { interactionMode: 'numerical' } } },
          response: { numericalValue: 5 },
        }),
      /requires an attached diagram/
    );

    const imgChoiceQ = {
      _id: 'img_c1',
      questionType: 'image_based',
      questionText: 'Identify the component labeled A in the cell diagram.',
      attachmentFileIds: ['65f000000000000000000101'],
      options: [{ optionId: 'a', text: 'Nucleus' }, { optionId: 'b', text: 'Vacuole' }],
      typeConfig: { imageQuestion: { interactionMode: 'single_choice' } },
      answerKey: { correctOptionIds: ['a'] },
      marks: 4,
      negativeMarks: 1,
    };

    const ok = imEngine.evaluateImageBasedResponse({
      question: imgChoiceQ,
      response: { selectedOptionIds: ['a'] },
    });
    assert.equal(ok.evaluationStatus, 'correct');
    assert.equal(ok.awardedMarks, 4);

    const imgNumQ = {
      _id: 'img_n1',
      questionType: 'image_based',
      attachmentFileIds: ['65f000000000000000000102'],
      typeConfig: { imageQuestion: { interactionMode: 'numerical' } },
      answerKey: { numericalKey: { comparisonMode: 'exact_tolerance', exactValue: 60, tolerance: 1 } },
      marks: 3,
      negativeMarks: 0,
    };
    assert.equal(imEngine.evaluateImageBasedResponse({ question: imgNumQ, response: { numericalValue: '59.5' } }).isCorrect, true);
  });

  it('evaluates multi_part questions combining auto parts and manual descriptive parts with proportional scaling', () => {
    const multiPartQ = {
      _id: 'mp_1',
      questionType: 'multi_part',
      marks: 10,
      typeConfig: {
        subQuestions: [
          { subId: 'P1', questionType: 'fill_blank', questionText: 'Gas constant symbol?', marks: 2 },
          { subId: 'P2', questionType: 'numerical', questionText: 'Value in J/(mol*K)?', marks: 3 },
          { subId: 'P3', questionType: 'descriptive', questionText: 'Derive PV=nRT.', marks: 5 },
        ],
      },
      answerKey: {
        subQuestionKeys: [
          { subId: 'P1', acceptedAnswers: ['R'] },
          { subId: 'P2', numericalKey: { comparisonMode: 'exact_tolerance', exactValue: 8.314, tolerance: 0.02 } },
          { subId: 'P3', rubric: 'Combine Boyle + Charles + Avogadro' },
        ],
      },
    };

    const evalRes = imEngine.evaluateMultiPartResponse({
      question: multiPartQ,
      response: {
        subResponses: {
          P1: { textResponse: 'R' },
          P2: { numericalValue: 8.31 },
          P3: { textResponse: 'Combining proportionality laws yields PV = nRT.' },
        },
      },
    });
    assert.equal(evalRes.evaluationStatus, 'partially_evaluated');
    assert.equal(evalRes.requiresManualReview, true);
    assert.equal(evalRes.awardedMarks, 5); // 2 + 3 auto awarded; 5 awaits manual grading
  });
});
