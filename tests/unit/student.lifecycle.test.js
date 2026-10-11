// Module 09 / Sprint 03 — the student status lifecycle: the transition table is checked against the matrix written in
// docs/modules/module-09/DATA_MODEL.md §3 (the oracle is the documentation, not the implementation).

const { test, describe } = require('node:test');
const assert = require('node:assert/strict');
const { src } = require('../helpers/server');

const { TRANSITIONS, canTransition, isReinstatement, endsEnrollment } = src('student/lifecycle');
const { STUDENT_STATUS, OCCUPYING_STATUSES, ENDED_STATUSES } = src('models/Student');

const ALL = ['active', 'inactive', 'suspended', 'completed', 'withdrawn'];

// the documented matrix, row = from, column = to
const DOCUMENTED = {
  active:    { active: false, inactive: true,  suspended: true,  completed: true,  withdrawn: true },
  inactive:  { active: true,  inactive: false, suspended: true,  completed: false, withdrawn: true },
  suspended: { active: true,  inactive: true,  suspended: false, completed: false, withdrawn: true },
  completed: { active: true,  inactive: false, suspended: false, completed: false, withdrawn: false },
  withdrawn: { active: true,  inactive: false, suspended: false, completed: false, withdrawn: false },
};

describe('the transition table', () => {
  test('exactly the documented matrix — all 25 pairs', () => {
    assert.deepEqual(Object.keys(DOCUMENTED).sort(), [...ALL].sort());
    for (const from of ALL) {
      for (const to of ALL) assert.equal(canTransition(from, to), DOCUMENTED[from][to], `${from} → ${to}`);
    }
  });

  test('the five statuses are the model vocabulary, and the table has a row for each', () => {
    assert.deepEqual(Object.values(STUDENT_STATUS).sort(), [...ALL].sort());
    assert.deepEqual(Object.keys(TRANSITIONS).sort(), [...ALL].sort());
  });

  test('no status can "change" to itself', () => {
    for (const s of ALL) assert.equal(canTransition(s, s), false, s);
  });

  test('unknown, inherited and non-string values never transition (deny by default)', () => {
    for (const bad of ['archived', 'ACTIVE', '', 'constructor', '__proto__', 'toString', 'hasOwnProperty', null, undefined, 5, {}, []]) {
      assert.equal(canTransition(bad, 'active'), false, `from ${String(bad)}`);
      assert.equal(canTransition('active', bad), false, `to ${String(bad)}`);
    }
  });

  test('the table is frozen: nothing can add a transition at run time', () => {
    assert.ok(Object.isFrozen(TRANSITIONS) && ALL.every((s) => Object.isFrozen(TRANSITIONS[s])));
    assert.throws(() => { 'use strict'; TRANSITIONS.completed.push('inactive'); }, TypeError);
  });

  test('an ended student can only come back as active (a reinstatement), never straight to another state', () => {
    for (const from of ENDED_STATUSES) assert.deepEqual([...TRANSITIONS[from]], ['active']);
  });
});

describe('what a transition does to the enrollment', () => {
  test('enrolled → completed / withdrawn ENDS the open enrollment', () => {
    for (const from of OCCUPYING_STATUSES) {
      for (const to of ENDED_STATUSES) assert.equal(endsEnrollment(from, to), true, `${from} → ${to}`);
    }
  });

  test('completed / withdrawn → active is a REINSTATEMENT (a new enrollment and a plan seat)', () => {
    for (const from of ENDED_STATUSES) assert.equal(isReinstatement(from, 'active'), true, from);
  });

  test('moving between enrolled states touches neither', () => {
    for (const from of OCCUPYING_STATUSES) {
      for (const to of OCCUPYING_STATUSES) {
        assert.equal(endsEnrollment(from, to), false, `${from} → ${to}`);
        assert.equal(isReinstatement(from, to), false, `${from} → ${to}`);
      }
    }
  });

  test('every legal transition is exactly one of: within enrollment, ending it, or reinstating', () => {
    for (const from of ALL) {
      for (const to of TRANSITIONS[from]) {
        const kinds = [endsEnrollment(from, to), isReinstatement(from, to), OCCUPYING_STATUSES.includes(from) && OCCUPYING_STATUSES.includes(to)];
        assert.equal(kinds.filter(Boolean).length, 1, `${from} → ${to}`);
      }
    }
  });
});
