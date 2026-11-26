// Module 09 / Sprint 06 — the client's view of the student lifecycle must not drift from the server's:
//   • the transition table and the "ended" statuses are the same
//   • the buttons offered are exactly the moves the server would accept for a fully privileged caller, and none without the permission
//   • archiving is offered only where the server allows it
//   • the confirmation copy says what a move does (an enrollment ends / a plan place is needed)
//   • a student's own page and edit page are routes App.jsx defines, and the path carries the id only

const { test, describe, before } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { pathToFileURL } = require('url');
const { src } = require('../helpers/server');

const server = src('student/lifecycle');
const { STUDENT_STATUS, ENDED_STATUSES: SERVER_ENDED, OCCUPYING_STATUSES } = src('models/Student');
const { parse, changeStatusSchema, archiveSchema } = src('validators/student.validator');

const CLIENT = path.resolve(__dirname, '../../client/src');
let life;
let present;
let routes;

before(async () => {
  life = await import(pathToFileURL(path.join(CLIENT, 'utils/studentLifecycle.js')).href);
  present = await import(pathToFileURL(path.join(CLIENT, 'utils/studentPresentation.js')).href);
  const app = fs.readFileSync(path.join(CLIENT, 'App.jsx'), 'utf8');
  routes = [...app.matchAll(/<Route\s+path="([^"]+)"/g)].map((m) => m[1]).filter((p) => p !== '*');
});

const STATUSES = Object.values(STUDENT_STATUS);
const full = (status, extra = {}) => ({
  id: '0123456789abcdef01234567', status, archived: false, admissionNumber: 'STU-2026-0001', fullName: 'Ravi Sharma',
  branch: { id: 'b', name: 'Main', status: 'active' },
  permissions: { update: true, manageStatus: true, archive: true }, ...extra,
});

describe('the transition table equals the server\'s', () => {
  test('same statuses, same targets from each', () => {
    assert.deepEqual(Object.keys(life.TRANSITIONS).sort(), [...STATUSES].sort());
    for (const from of STATUSES) assert.deepEqual([...life.TRANSITIONS[from]].sort(), [...server.TRANSITIONS[from]].sort(), from);
  });

  test('every pair agrees with the server\'s canTransition', () => {
    for (const from of STATUSES) for (const to of STATUSES) {
      assert.equal(life.TRANSITIONS[from].includes(to), server.canTransition(from, to), `${from} → ${to}`);
    }
  });

  test('the ended statuses and "reinstatement" agree', () => {
    assert.deepEqual([...life.ENDED_STATUSES].sort(), [...SERVER_ENDED].sort());
    assert.deepEqual([...life.OCCUPYING_STATUSES].sort(), [...OCCUPYING_STATUSES].sort());
    for (const from of STATUSES) for (const to of STATUSES) {
      assert.equal(life.isReinstatement(from, to), server.isReinstatement(from, to), `${from} → ${to}`);
    }
  });

  test('the reason limit is the server\'s', () => {
    const ok = 'x'.repeat(life.REASON_MAX);
    assert.doesNotThrow(() => parse(changeStatusSchema, { status: 'inactive', reason: ok }));
    assert.throws(() => parse(changeStatusSchema, { status: 'inactive', reason: `${ok}x` }));
    assert.doesNotThrow(() => parse(archiveSchema, { reason: ok }));
    assert.throws(() => parse(archiveSchema, { reason: `${ok}x` }));
  });
});

describe('which moves are offered', () => {
  test('exactly the moves the server would accept, for a fully privileged caller', () => {
    for (const status of STATUSES) {
      const offered = life.availableMoves(full(status)).sort();
      const accepted = STATUSES.filter((to) => server.canTransition(status, to)).sort();
      assert.deepEqual(offered, accepted, status);
    }
  });

  test('nothing without the permission, on an archived record, or for an unknown status', () => {
    for (const status of STATUSES) {
      assert.deepEqual(life.availableMoves(full(status, { permissions: { update: true, manageStatus: false, archive: true } })), [], `${status}: no permission`);
      assert.deepEqual(life.availableMoves(full(status, { archived: true })), [], `${status}: archived`);
      assert.deepEqual(life.availableMoves(full(status, { permissions: undefined })), [], `${status}: no hints`);
    }
    for (const bad of ['', 'deleted', 'constructor', '__proto__', 'toString', undefined, null, 5]) {
      assert.deepEqual(life.availableMoves(full(bad)), [], String(bad));
    }
    assert.deepEqual(life.availableMoves(null), []);
    assert.deepEqual(life.availableMoves(undefined), []);
  });

  test('the offered list is a copy (the frozen table cannot be changed through it)', () => {
    const moves = life.availableMoves(full('active'));
    moves.push('hacked');
    assert.ok(!life.TRANSITIONS.active.includes('hacked'));
    assert.ok(Object.isFrozen(life.TRANSITIONS) && Object.isFrozen(life.TRANSITIONS.active));
  });

  test('archiving: only an ended, not yet archived student, for a caller who may archive', () => {
    for (const status of STATUSES) {
      assert.equal(life.canArchive(full(status)), SERVER_ENDED.includes(status), status);
      assert.equal(life.canArchive(full(status, { archived: true })), false, `${status}: already archived`);
      assert.equal(life.canArchive(full(status, { permissions: { update: true, manageStatus: true, archive: false } })), false, `${status}: no permission`);
    }
    assert.equal(life.canArchive(null), false);
    assert.equal(life.canArchive({}), false);
  });
});

describe('the confirmation copy says what a move does', () => {
  test('every move the table allows is described, with a confirm label and a toast', () => {
    for (const from of STATUSES) for (const to of server.TRANSITIONS[from]) {
      const move = life.describeMove(from, to);
      for (const key of ['option', 'effect', 'confirm', 'done']) assert.ok(move[key] && move[key].length > 3, `${from} → ${to}: ${key}`);
      assert.equal(typeof move.dangerous, 'boolean');
    }
  });

  test('ending an enrollment says so and says the plan place is freed', () => {
    for (const from of OCCUPYING_STATUSES) for (const to of SERVER_ENDED) {
      if (!server.canTransition(from, to)) continue;
      const { effect } = life.describeMove(from, to);
      assert.match(effect, /enrollment ends/i, `${from} → ${to}`);
      assert.match(effect, /plan/i, `${from} → ${to}`);
      assert.match(effect, /reinstate/i, `${from} → ${to}`);
    }
  });

  test('keeping a student enrolled says the place in the plan is kept', () => {
    for (const [from, to] of [['active', 'inactive'], ['active', 'suspended'], ['inactive', 'suspended'], ['suspended', 'inactive']]) {
      assert.match(life.describeMove(from, to).effect, /stays enrolled/i, `${from} → ${to}`);
      assert.match(life.describeMove(from, to).effect, /place in your plan/i, `${from} → ${to}`);
    }
  });

  test('reinstating says a new enrollment opens and a plan place is needed — and is worded differently from "mark active"', () => {
    for (const from of SERVER_ENDED) {
      const move = life.describeMove(from, 'active');
      assert.match(move.effect, /new enrollment/i);
      assert.match(move.effect, /place in your plan/i);
      assert.equal(move.confirm, 'Reinstate student');
    }
    assert.equal(life.describeMove('inactive', 'active').confirm, 'Mark active');
    assert.notEqual(life.describeMove('inactive', 'active').effect, life.describeMove('completed', 'active').effect);
  });

  test('only withdrawing is styled as dangerous', () => {
    for (const from of STATUSES) for (const to of server.TRANSITIONS[from]) {
      assert.equal(life.describeMove(from, to).dangerous, to === 'withdrawn', `${from} → ${to}`);
    }
  });

  test('archiving explains that the record is kept, read-only and not restorable from here', () => {
    assert.match(life.ARCHIVE_COPY.effect, /read-only/i);
    assert.match(life.ARCHIVE_COPY.effect, /not deleted/i);
    assert.match(life.ARCHIVE_COPY.effect, /cannot be restored/i);
  });
});

describe('the notice at the top of a record that cannot be changed', () => {
  test('says why', () => {
    assert.match(life.recordNotice(full('active', { archived: true })).message, /archived and read-only/i);
    assert.match(life.recordNotice(full('active', { branch: { status: 'suspended' } })).message, /branch is suspended/i);
    assert.match(life.recordNotice(full('active', { branch: { status: 'archived' } })).message, /branch is archived/i);
    assert.match(life.recordNotice(full('withdrawn')).message, /withdrawn.*enrollment has ended/i);
    assert.equal(life.recordNotice(full('active')), null);
    assert.equal(life.recordNotice(null), null);
  });

  test('an archived record outranks every other reason', () => {
    assert.match(life.recordNotice(full('withdrawn', { archived: true, branch: { status: 'suspended' } })).message, /archived and read-only/i);
  });
});

describe('a student\'s own pages', () => {
  const ID = '0123456789abcdef01234567';

  test('the path carries the id and nothing else', () => {
    assert.equal(present.studentPath(ID), `/dashboard/students/${ID}`);
    assert.equal(present.studentEditPath(ID), `/dashboard/students/${ID}/edit`);
    assert.equal(present.studentPath(ID.toUpperCase()), `/dashboard/students/${ID.toUpperCase()}`);
  });

  test('anything that is not a 24-hex id gets no link at all', () => {
    for (const bad of [undefined, null, '', 5, {}, [], 'new', '../admin', '../../etc/passwd', `${ID}/../x`, `${ID}?x=1`, `${ID}#x`, ` ${ID}`, `${ID} `, ID.slice(1), `${ID}0`,
      `${ID.slice(1)}g`, 'Ravi Sharma', '9876543210', 'ravi@example.com', 'https://evil.test', '//evil.test', 'javascript:alert(1)', '<script>', '__proto__']) {
      assert.equal(present.studentPath(bad), null, JSON.stringify(bad));
      assert.equal(present.studentEditPath(bad), null, JSON.stringify(bad));
    }
  });

  test('both paths are routes App.jsx defines (a link can never lead to a broken page)', () => {
    const defined = (concrete) => routes.some((pattern) => new RegExp(`^${pattern.replace(/:[A-Za-z]+/g, '[^/]+')}$`).test(concrete));
    assert.ok(defined(present.studentPath(ID)));
    assert.ok(defined(present.studentEditPath(ID)));
    assert.ok(defined('/dashboard/students/new'));
  });

  test('"new" is not an id, so the admission page can never be mistaken for a student', () => {
    assert.equal(present.studentPath('new'), null);
    const app = fs.readFileSync(path.join(CLIENT, 'App.jsx'), 'utf8');
    assert.ok(app.indexOf('path="/dashboard/students/new"') >= 0);
  });
});
