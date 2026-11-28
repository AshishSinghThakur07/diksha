// tests/unit/mcqValidation.singleChoice.test.js
// Module 27 Sprint 03 — Single-Choice MCQ Validation & Option Mapping Unit Tests.

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { src } = require('../helpers/server');

const contracts = src('services/mcq/mcqContracts');
const validation = src('services/mcq/mcqValidation.service');

const makeSingleSnapshot = () =>
  contracts.createMcqQuestionSnapshot({
    _id: 'q_sc_01',
    questionType: 'single_choice',
    questionText: 'What is the value of Boltzmann constant?',
    options: [
      { optionId: 'opt_1', text: '1.38e-23 J/K' },
      { optionId: 'opt_2', text: '6.63e-34 J*s' },
      { optionId: 'opt_3', text: '8.314 J/(mol*K)' },
    ],
    marks: 4,
    negativeMarks: 1,
    answerKey: { correctOptionIds: ['opt_1'] },
  });

describe('Module 27 Sprint 03 — Single-Choice MCQ Validation', () => {
  it('accepts valid single option and empty unanswered state', () => {
    const snap = makeSingleSnapshot();
    const ok = validation.validateMcqSelection({ snapshot: snap, selectedOptionIds: ['opt_2'] });
    assert.equal(ok.valid, true);
    assert.deepEqual(ok.normalizedOptionIds, ['opt_2']);
    assert.equal(ok.isAnswered, true);

    const cleared = validation.validateMcqSelection({ snapshot: snap, selectedOptionIds: [] });
    assert.equal(cleared.valid, true);
    assert.deepEqual(cleared.normalizedOptionIds, []);
    assert.equal(cleared.isAnswered, false);
  });

  it('rejects duplicate selections, multiple selections, unknown option IDs, and resolves shuffled aliases safely', () => {
    const snap = makeSingleSnapshot();

    assert.throws(
      () => validation.validateMcqSelection({ snapshot: snap, selectedOptionIds: ['opt_1', 'opt_2'] }),
      /at most 1 selected option/
    );
    assert.throws(
      () => validation.validateMcqSelection({ snapshot: snap, selectedOptionIds: ['opt_1', 'opt_1'] }),
      /Duplicate option selection/
    );
    assert.throws(
      () => validation.validateMcqSelection({ snapshot: snap, selectedOptionIds: ['forged_opt'] }),
      /does not exist/
    );
    assert.throws(
      () => validation.validateMcqSelection({ snapshot: snap, selectedOptionIds: 'opt_1' }),
      /must be provided as an array/
    );

    const aliasMap = new Map([
      ['disp_A', 'opt_3'],
      ['disp_B', 'opt_1'],
      ['disp_C', 'opt_2'],
    ]);
    const aliased = validation.validateMcqSelection({
      snapshot: snap,
      selectedOptionIds: ['disp_B'],
      optionAliasMap: aliasMap,
    });
    assert.deepEqual(aliased.normalizedOptionIds, ['opt_1']);

    assert.throws(
      () => validation.validateMcqSelection({ snapshot: snap, selectedOptionIds: ['disp_Z'], optionAliasMap: aliasMap }),
      /alias/
    );
  });
});
