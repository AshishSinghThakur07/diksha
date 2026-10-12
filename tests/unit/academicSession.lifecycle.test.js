// Module 14 / Sprint 3 — the academic session status lifecycle: the transition table is checked against
// the matrix documented in docs/modules/module-14/DATA_MODEL.md §4 (the oracle is the documentation, not
// the implementation).

const { test, describe } = require('node:test');
const assert = require('node:assert/strict');
const { src } = require('../helpers/server');

const { TRANSITIONS, canTransition, leavesActive } = src('academicSession/lifecycle');
const { SESSION_STATUS } = src('models/AcademicSession');

const ALL = ['upcoming', 'active', 'completed', 'archived'];

// the documented matrix, row = from, column = to
const DOCUMENTED = {
  upcoming: { upcoming: false, active: true, completed: false, archived: true },
  active:   { upcoming: false, active: false, completed: true, archived: true },
  completed: { upcoming: false, active: false, completed: false, archived: true },
  archived:  { upcoming: false, active: false, completed: false, archived: false },
};

describe('the transition table', () => {
  test('exactly the documented matrix — all 16 pairs', () => {
    assert.deepEqual(Object.keys(DOCUMENTED).sort(), [...ALL].sort());
    for (const from of ALL) {
      for (const to of ALL) assert.equal(canTransition(from, to), DOCUMENTED[from][to], `${from} → ${to}`);
    }
  });

  test('the four statuses are the model vocabulary, and the table has a row for each', () => {
    assert.deepEqual(Object.values(SESSION_STATUS).sort(), [...ALL].sort());
    assert.deepEqual(Object.keys(TRANSITIONS).sort(), [...ALL].sort());
  });

  test('no status can "change" to itself', () => {
    for (const s of ALL) assert.equal(canTransition(s, s), false, s);
  });

  test('archived is terminal: no transition leaves it', () => {
    assert.deepEqual([...TRANSITIONS.archived], []);
  });

  test('completed never goes back to active — unlike the student lifecycle, there is no reinstatement here', () => {
    assert.equal(canTransition('completed', 'active'), false);
    assert.deepEqual([...TRANSITIONS.completed], ['archived']);
  });

  test('unknown, inherited and non-string values never transition (deny by default)', () => {
    for (const bad of ['ACTIVE', '', 'constructor', '__proto__', 'toString', 'hasOwnProperty', null, undefined, 5, {}, []]) {
      assert.equal(canTransition(bad, 'active'), false, `from ${String(bad)}`);
      assert.equal(canTransition('active', bad), false, `to ${String(bad)}`);
    }
  });

  test('the table is frozen: nothing can add a transition at run time', () => {
    assert.ok(Object.isFrozen(TRANSITIONS) && ALL.every((s) => Object.isFrozen(TRANSITIONS[s])));
    assert.throws(() => { 'use strict'; TRANSITIONS.upcoming.push('completed'); }, TypeError);
  });

  test('leavesActive: only true when coming FROM active', () => {
    for (const from of ALL) assert.equal(leavesActive(from), from === 'active', from);
  });

  test('every legal transition out of active clears isCurrent (leavesActive is true for both its targets)', () => {
    for (const to of TRANSITIONS.active) assert.equal(leavesActive('active'), true, to);
  });
});
