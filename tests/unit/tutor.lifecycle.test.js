// Module 11 / Sprint 03 — the tutor status lifecycle: the transition table is checked against the matrix written in
// docs/modules/module-11/DATA_MODEL.md §3 (the oracle is the documentation, not the implementation).

const { test, describe } = require('node:test');
const assert = require('node:assert/strict');
const { src } = require('../helpers/server');

const { TRANSITIONS, canTransition, isReinstatement } = src('tutor/lifecycle');
const { TUTOR_STATUS, OCCUPYING_STATUSES } = src('models/Tutor');

const ALL = ['active', 'inactive', 'suspended', 'archived'];

// the documented matrix, row = from, column = to
const DOCUMENTED = {
  active:    { active: false, inactive: true,  suspended: true,  archived: true },
  inactive:  { active: true,  inactive: false, suspended: true,  archived: true },
  suspended: { active: true,  inactive: true,  suspended: false, archived: true },
  archived:  { active: true,  inactive: true,  suspended: true,  archived: false },
};

describe('the transition table', () => {
  test('exactly the documented matrix — all 16 pairs', () => {
    assert.deepEqual(Object.keys(DOCUMENTED).sort(), [...ALL].sort());
    for (const from of ALL) {
      for (const to of ALL) assert.equal(canTransition(from, to), DOCUMENTED[from][to], `${from} → ${to}`);
    }
  });

  test('the four statuses are the model vocabulary, and the table has a row for each', () => {
    assert.deepEqual(Object.values(TUTOR_STATUS).sort(), [...ALL].sort());
    assert.deepEqual(Object.keys(TRANSITIONS).sort(), [...ALL].sort());
  });

  test('no status can "change" to itself', () => {
    for (const s of ALL) assert.equal(canTransition(s, s), false, s);
  });

  test('unknown, inherited and non-string values never transition (deny by default)', () => {
    for (const bad of ['completed', 'ACTIVE', '', 'constructor', '__proto__', 'toString', 'hasOwnProperty', null, undefined, 5, {}, []]) {
      assert.equal(canTransition(bad, 'active'), false, `from ${String(bad)}`);
      assert.equal(canTransition('active', bad), false, `to ${String(bad)}`);
    }
  });

  test('the table is frozen: nothing can add a transition at run time', () => {
    assert.ok(Object.isFrozen(TRANSITIONS) && ALL.every((s) => Object.isFrozen(TRANSITIONS[s])));
    assert.throws(() => { 'use strict'; TRANSITIONS.archived.push('inactive'); }, TypeError);
  });

  test('from archived, every occupying status is reachable directly (reinstatement is not limited to "active")', () => {
    assert.deepEqual([...TRANSITIONS.archived].sort(), [...OCCUPYING_STATUSES].sort());
  });
});

describe('reinstatement', () => {
  test('archived → any occupying status is a REINSTATEMENT (a plan seat is needed again)', () => {
    for (const to of OCCUPYING_STATUSES) assert.equal(isReinstatement('archived', to), true, to);
  });

  test('moving between occupying states is never a reinstatement', () => {
    for (const from of OCCUPYING_STATUSES) {
      for (const to of OCCUPYING_STATUSES) assert.equal(isReinstatement(from, to), false, `${from} → ${to}`);
    }
  });

  test('nothing is a reinstatement INTO archived', () => {
    for (const from of ALL) assert.equal(isReinstatement(from, 'archived'), false, from);
  });
});
