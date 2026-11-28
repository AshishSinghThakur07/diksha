// tests/unit/mcqNavigationState.test.js
// Module 27 Sprint 06 — Server AnswerSelectionService & Client mcqSelectionEngine Parity Unit Tests.

const { describe, it, before } = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { pathToFileURL } = require('url');
const { src } = require('../helpers/server');

const contracts = src('services/mcq/mcqContracts');
const selectionSvc = src('services/mcq/answerSelection.service');

const CLIENT = path.resolve(__dirname, '../../client/src');
let clientEngine;

const makeSnapshot = (id, type = 'single_choice') =>
  contracts.createMcqQuestionSnapshot({
    _id: id,
    questionType: type,
    questionText: `Sample question ${id}`,
    options: [
      { optionId: 'a', text: 'Option A' },
      { optionId: 'b', text: 'Option B' },
    ],
    marks: 4,
    negativeMarks: 1,
    answerKey: { correctOptionIds: ['a'] },
  });

describe('Module 27 Sprint 06 — MCQ Navigation & Response State Tracking', () => {
  before(async () => {
    clientEngine = await import(pathToFileURL(path.join(CLIENT, 'utils/mcqSelectionEngine.js')).href);
  });

  it('tracks not_visited -> unanswered -> answered -> answered_and_marked -> marked_for_review cleanly', () => {
    const q1 = makeSnapshot('q1');
    const q2 = makeSnapshot('q2');
    const q3 = makeSnapshot('q3');
    const state = selectionSvc.createInitialSelectionState(['q1', 'q2', 'q3']);

    // Initial summary: 3 not_visited
    assert.deepEqual(selectionSvc.summarizeNavigationState(['q1', 'q2', 'q3'], state).counts, {
      total: 3,
      notVisited: 3,
      unanswered: 0,
      answered: 0,
      markedForReview: 0,
      answeredAndMarked: 0,
    });

    // Visit q1 without answering
    const s1 = selectionSvc.markQuestionVisited(state, 'q1');
    assert.equal(s1.status, 'unanswered');

    // Answer q1
    const s1Ans = selectionSvc.applySelectionUpdate(state, { snapshot: q1, selectedOptionIds: ['a'] });
    assert.equal(s1Ans.status, 'answered');

    // Flag q1 while answered -> answered_and_marked
    const s1Flag = selectionSvc.toggleFlagForReview(state, 'q1', true);
    assert.equal(s1Flag.status, 'answered_and_marked');

    // Clear q1 while flagged -> marked_for_review
    const s1Cleared = selectionSvc.clearSelectionResponse(state, 'q1');
    assert.equal(s1Cleared.status, 'marked_for_review');
    assert.deepEqual(s1Cleared.selectedOptionIds, []);

    // Unflag q1 -> unanswered
    const s1Unflag = selectionSvc.toggleFlagForReview(state, 'q1', false);
    assert.equal(s1Unflag.status, 'unanswered');

    // Answer q2 and visit q3
    selectionSvc.applySelectionUpdate(state, { snapshot: q2, selectedOptionIds: ['b'], flaggedForReview: true });
    selectionSvc.markQuestionVisited(state, 'q3');

    const finalSummary = selectionSvc.summarizeNavigationState(['q1', 'q2', 'q3'], state);
    assert.deepEqual(finalSummary.counts, {
      total: 3,
      notVisited: 0,
      unanswered: 2,
      answered: 0,
      markedForReview: 0,
      answeredAndMarked: 1,
    });

    // Parity with client mcqSelectionEngine
    const clientSummary = clientEngine.summarizeQuestionPalette([q1, q2, q3], {
      q1: state.get('q1'),
      q2: state.get('q2'),
      q3: state.get('q3'),
    });
    assert.deepEqual(clientSummary.counts, finalSummary.counts);
  });
});
