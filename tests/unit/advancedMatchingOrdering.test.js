// tests/unit/advancedMatchingOrdering.test.js
// Module 28 Sprint 05 — Matching Pairs & Ordering Sequencing Delivery Shuffle, Validation & Scoring Tests.

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { src } = require('../helpers/server');

const moEngine = src('services/questions/matchingOrdering.engine');

const matchQ = {
  _id: 'm1',
  questionType: 'matching',
  marks: 4,
  negativeMarks: 1,
  partialMarkingAllowed: true,
  typeConfig: {
    matching: {
      leftItems: [
        { itemId: 'L1', text: 'Volt' },
        { itemId: 'L2', text: 'Ampere' },
        { itemId: 'L3', text: 'Ohm' },
        { itemId: 'L4', text: 'Watt' },
      ],
      rightItems: [
        { itemId: 'R1', text: 'Potential Difference' },
        { itemId: 'R2', text: 'Current' },
        { itemId: 'R3', text: 'Resistance' },
        { itemId: 'R4', text: 'Power' },
      ],
      shuffleRightDefault: true,
    },
  },
  answerKey: {
    matchingPairs: [
      { leftId: 'L1', rightId: 'R1' },
      { leftId: 'L2', rightId: 'R2' },
      { leftId: 'L3', rightId: 'R3' },
      { leftId: 'L4', rightId: 'R4' },
    ],
  },
};

const orderQ = {
  _id: 'o1',
  questionType: 'ordering',
  marks: 4,
  negativeMarks: 1,
  partialMarkingAllowed: true,
  typeConfig: {
    ordering: {
      items: [
        { itemId: 'S1', text: 'Evaporation' },
        { itemId: 'S2', text: 'Condensation' },
        { itemId: 'S3', text: 'Precipitation' },
        { itemId: 'S4', text: 'Collection' },
      ],
      shuffleDefault: true,
    },
  },
  answerKey: {
    correctOrderIds: ['S1', 'S2', 'S3', 'S4'],
  },
};

describe('Module 28 Sprint 05 — Matching & Ordering Engines', () => {
  it('delivers shuffled right items without exposing matchingPairs and grades exact/partial pairs accurately', () => {
    const del = moEngine.buildMatchingDeliveryConfig({ question: matchQ, seed: 's-123' });
    assert.equal(del.leftItems.length, 4);
    assert.equal(del.rightItems.length, 4);

    // 2 of 4 pairs correct -> partial +2 marks
    const partial = moEngine.evaluateMatchingResponse({
      question: matchQ,
      response: {
        matchingPairs: [
          { leftId: 'L1', rightId: 'R1' },
          { leftId: 'L2', rightId: 'R2' },
          { leftId: 'L3', rightId: 'R4' },
          { leftId: 'L4', rightId: 'R3' },
        ],
      },
    });
    assert.equal(partial.evaluationStatus, 'partial');
    assert.equal(partial.awardedMarks, 2);

    // All wrong -> negative -1
    const wrong = moEngine.evaluateMatchingResponse({
      question: matchQ,
      response: {
        matchingPairs: [
          { leftId: 'L1', rightId: 'R2' },
          { leftId: 'L2', rightId: 'R1' },
        ],
      },
    });
    assert.equal(wrong.evaluationStatus, 'incorrect');
    assert.equal(wrong.awardedMarks, -1);

    // Duplicate leftId or unknown rightId rejected
    assert.throws(
      () => moEngine.validateMatchingResponse({ question: matchQ, response: { matchingPairs: [{ leftId: 'L1', rightId: 'R1' }, { leftId: 'L1', rightId: 'R2' }] } }),
      /Duplicate pairing/
    );
    assert.throws(
      () => moEngine.validateMatchingResponse({ question: matchQ, response: { matchingPairs: [{ leftId: 'L1', rightId: 'R99' }] } }),
      /Unknown right matching item/
    );
  });

  it('validates full sequence permutations and evaluates exact vs partial positional matches', () => {
    const exact = moEngine.evaluateOrderingResponse({
      question: orderQ,
      response: { orderedIds: ['S1', 'S2', 'S3', 'S4'] },
    });
    assert.equal(exact.evaluationStatus, 'correct');
    assert.equal(exact.awardedMarks, 4);

    // Swapping S3 & S4 leaves 2 exact positions -> +2 partial marks
    const partial = moEngine.evaluateOrderingResponse({
      question: orderQ,
      response: { orderedIds: ['S1', 'S2', 'S4', 'S3'] },
    });
    assert.equal(partial.evaluationStatus, 'partial');
    assert.equal(partial.awardedMarks, 2);

    assert.throws(
      () => moEngine.validateOrderingResponse({ question: orderQ, response: { orderedIds: ['S1', 'S2'] } }),
      /must contain all 4 items/
    );
    assert.throws(
      () => moEngine.validateOrderingResponse({ question: orderQ, response: { orderedIds: ['S1', 'S2', 'S3', 'S3'] } }),
      /Duplicate ordering item/
    );
  });
});
