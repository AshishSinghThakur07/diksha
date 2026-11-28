// tests/unit/evaluation.policy.test.js
// Module 31 Sprint 03 — Evaluation Policy Snapshot Resolution, Bounds Validation & Rounding Tests.

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { src } = require('../helpers/server');

const policySvc = src('services/evaluation/evaluationPolicy.service');

describe('Module 31 Sprint 03 — Evaluation Policy Resolution & Marks Bounds', () => {
  it('resolves frozen attempt policy snapshots immutably and handles disabled/custom_ratio/default negative marking', () => {
    const attemptDisabled = {
      assessmentSnapshot: {
        negativeMarkingPolicy: 'disabled',
        customNegativeRatio: 0.5,
        passingMarks: 15,
        resultReleasePolicy: 'after_close',
      },
    };
    const snapDis = policySvc.resolveAssessmentPolicySnapshot({ attempt: attemptDisabled });
    assert.equal(snapDis.negativeMarkingPolicy, 'disabled');
    assert.equal(snapDis.resultReleasePolicy, 'after_close');

    const rulesDis = policySvc.resolveQuestionMarkingRules({
      aqRow: { marks: 4, negativeMarks: 2, partialMarkingAllowed: false },
      policySnapshot: snapDis,
    });
    assert.equal(rulesDis.maximumMarks, 4);
    assert.equal(rulesDis.effectiveNegativeMarks, 0);
    assert.equal(rulesDis.evaluationPolicy.partialMarkingMode, 'all_or_nothing');

    const attemptRatio = {
      assessmentSnapshot: {
        negativeMarkingPolicy: 'custom_ratio',
        customNegativeRatio: 0.33,
      },
    };
    const snapRatio = policySvc.resolveAssessmentPolicySnapshot({ attempt: attemptRatio });
    const rulesRatio = policySvc.resolveQuestionMarkingRules({
      aqRow: { marks: 3, negativeMarks: 0.5, partialMarkingAllowed: true },
      policySnapshot: snapRatio,
    });
    assert.equal(rulesRatio.effectiveNegativeMarks, 0.99);
    assert.equal(rulesRatio.evaluationPolicy.partialMarkingMode, 'partial_proportional');
  });

  it('clamps evaluated marks strictly within bounds and validates manual score inputs', () => {
    assert.equal(
      policySvc.clampAwardedMarks({ awardedMarks: 10, maximumMarks: 4, maxNegativeDeduction: 1 }),
      4
    );
    assert.equal(
      policySvc.clampAwardedMarks({ awardedMarks: -3, maximumMarks: 4, maxNegativeDeduction: 1 }),
      -1
    );
    assert.equal(
      policySvc.validateManualMarksBounds({ awardedMarks: 3.456, maximumMarks: 5 }),
      3.46
    );
    assert.throws(
      () => policySvc.validateManualMarksBounds({ awardedMarks: 5.5, maximumMarks: 5 }),
      /cannot exceed question maximum/i
    );
    assert.throws(
      () => policySvc.validateManualMarksBounds({ awardedMarks: -1, maximumMarks: 5 }),
      /cannot be negative/i
    );
    assert.throws(
      () => policySvc.validateManualMarksBounds({ awardedMarks: 'bad', maximumMarks: 5 }),
      /valid finite number/i
    );
  });
});
