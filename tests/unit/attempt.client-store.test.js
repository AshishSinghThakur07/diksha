// tests/unit/attempt.client-store.test.js
// Module 30 Sprint 06 — Client Attempt Zustand Store, Clock Skew Sync, Autosave Queue & Sequential Lock Unit Tests.

const { describe, it, before, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { pathToFileURL } = require('url');

const CLIENT = path.resolve(__dirname, '../../client/src');
let storeMod;
let paletteMod;

describe('Module 30 Sprint 06 — Client Attempt Store, Countdown Offset & Palette Summary', () => {
  before(async () => {
    storeMod = await import(pathToFileURL(path.join(CLIENT, 'stores/useAttemptStore.js')).href);
    paletteMod = await import(pathToFileURL(path.join(CLIENT, 'utils/mcqSelectionEngine.js')).href);
  });

  beforeEach(() => {
    storeMod.useAttemptStore.getState().resetAttemptSession();
  });

  it('computes polymorphic response completeness and drift-adjusted timer countdowns cleanly', () => {
    assert.equal(storeMod.computeResponseIsAnswered('single_choice', { selectedOptionIds: ['opt_d_1'] }), true);
    assert.equal(storeMod.computeResponseIsAnswered('single_choice', { selectedOptionIds: [] }), false);
    assert.equal(storeMod.computeResponseIsAnswered('fill_blank', { blankResponses: { b1: '  Newton ' } }), true);
    assert.equal(storeMod.computeResponseIsAnswered('fill_blank', { blankResponses: { b1: '   ' } }), false);
    assert.equal(storeMod.computeResponseIsAnswered('numerical', { numericalValue: 0 }), true);
    assert.equal(storeMod.computeResponseIsAnswered('numerical', { numericalValue: null }), false);
    assert.equal(storeMod.computeResponseIsAnswered('short_answer', { textResponse: 'Force equals mass times acc' }), true);
    assert.equal(storeMod.computeResponseIsAnswered('passage', { subResponses: { s1: { numericalValue: 4.5 } } }), true);

    // Server clock ahead by +60s relative to skewed client clock
    const clientNow = Date.parse('2026-12-01T10:00:00.000Z');
    const serverNow = '2026-12-01T10:01:00.000Z';
    const expiresAt = '2026-12-01T10:31:00.000Z';
    const offset = storeMod.computeServerClockOffsetMs(serverNow, clientNow);
    assert.equal(offset, 60000);
    assert.equal(storeMod.calculateRemainingSecondsFromOffset(expiresAt, offset, clientNow), 1800);
    assert.equal(storeMod.formatCountdownClock(3665), '01:01:05');
    assert.equal(storeMod.formatCountdownClock(125), '02:05');
  });

  it('manages dirty queue autosave acknowledgments, newer-draft protection & sequential policy locking', () => {
    const store = storeMod.useAttemptStore;
    store.getState().initFromBundle(
      {
        attempt: {
          _id: 'att-1',
          attemptNumber: 1,
          status: 'in_progress',
          currentQuestionIndex: 0,
          assessmentSnapshot: { navigationPolicy: 'sequential', reviewPolicy: 'lock_reviewed' },
        },
        timer: {
          serverNow: '2026-12-01T10:00:00.000Z',
          expiresAt: '2026-12-01T10:30:00.000Z',
          status: 'in_progress',
        },
        questions: [
          { questionId: 'q1', questionType: 'single_choice', savedState: { revision: 0, responsePayload: {} } },
          { questionId: 'q2', questionType: 'numerical', savedState: { revision: 0, responsePayload: {} } },
          { questionId: 'q3', questionType: 'fill_blank', savedState: { revision: 0, responsePayload: {} } },
        ],
      },
      Date.parse('2026-12-01T10:00:00.000Z')
    );

    // Sequential mode blocks skipping from Q1 directly to Q3
    assert.equal(store.getState().canNavigateToIndex(0), true);
    assert.equal(store.getState().canNavigateToIndex(1), true);
    assert.equal(store.getState().canNavigateToIndex(2), false);

    // Rapid edits enqueue monotonic clientSaveIds
    const save1 = store.getState().setAnswerDraft('q1', { selectedOptionIds: ['opt_d_1'] });
    const save2 = store.getState().setAnswerDraft('q1', { selectedOptionIds: ['opt_d_2'] });
    assert.notEqual(save1, save2);
    assert.equal(store.getState().pendingQueue.q1.clientSaveId, save2);

    // Older ACK (save1) must NOT clear newer queued local draft (save2)
    store.getState().applyServerSaveAck({
      questionId: 'q1',
      clientSaveId: save1,
      serverResponse: { revision: 1, isAnswered: true, responsePayload: { selectedOptionIds: ['opt_d_1'] } },
    });
    assert.ok(store.getState().pendingQueue.q1);
    assert.deepEqual(store.getState().responsesByQuestionId.q1.responsePayload.selectedOptionIds, ['opt_d_2']);

    // Latest ACK (save2) clears queue cleanly
    store.getState().applyServerSaveAck({
      questionId: 'q1',
      clientSaveId: save2,
      serverResponse: { revision: 2, isAnswered: true, responsePayload: { selectedOptionIds: ['opt_d_2'] } },
    });
    assert.equal(store.getState().pendingQueue.q1, undefined);
    assert.equal(store.getState().saveStatus, 'saved');

    // Polymorphic QuestionNavigation palette counts recognize non-MCQ isAnswered state
    store.getState().navigateTo(1);
    store.getState().setAnswerDraft('q2', { numericalValue: 42 });
    const summary = paletteMod.summarizeQuestionPalette(
      store.getState().questions,
      store.getState().responsesByQuestionId
    );
    assert.equal(summary.counts.answered, 2);
    assert.equal(summary.counts.notVisited, 1);

    // Offline failure puts queue in retrying state without dropping data
    store.getState().markPendingFailure(['q2'], 'Network lost', true);
    assert.equal(store.getState().saveStatus, 'retrying');
    assert.equal(store.getState().pendingQueue.q2.attempts, 1);
  });
});
