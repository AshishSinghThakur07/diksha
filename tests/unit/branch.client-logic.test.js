// Module 06 / Sprint 09 — client-side logic that must not drift from the server:
//  - the lifecycle presentation rules mirror the server's transition table and permission names
//  - API errors are classified into the states the UI renders (network / validation / forbidden / …)

const { test, describe, before } = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { pathToFileURL } = require('url');
const { src } = require('../helpers/server');

const { LIFECYCLE_ACTIONS: serverActions, canTransition } = src('services/branch.lifecycle');
const { ALL_PERMISSIONS } = src('authorization/permissions');

let lifecycle;
let service;

before(async () => {
  const client = (rel) => import(pathToFileURL(path.resolve(__dirname, '../../client/src', rel)).href);
  lifecycle = await client('utils/branchLifecycle.js');
  service = await client('utils/describeError.js');
});

describe('lifecycle rules: client mirrors server', () => {
  test('same actions, same source states, same permissions', () => {
    assert.deepEqual(Object.keys(lifecycle.LIFECYCLE_ACTIONS).sort(), Object.keys(serverActions).sort());
    for (const [action, rule] of Object.entries(serverActions)) {
      const mirror = lifecycle.LIFECYCLE_ACTIONS[action];
      assert.deepEqual([...mirror.from].sort(), [...rule.from].sort(), `${action}: allowed source states`);
      assert.equal(mirror.permission, rule.permission, `${action}: permission`);
      assert.ok(ALL_PERMISSIONS.includes(mirror.permission));
    }
  });

  test('availableActions offers exactly the moves the server would accept for a fully-privileged caller', () => {
    for (const status of ['active', 'suspended', 'archived']) {
      const branch = { status, permissions: ALL_PERMISSIONS };
      const offered = lifecycle.availableActions(branch).sort();
      const accepted = Object.keys(serverActions).filter((a) => canTransition(a, status)).sort();
      assert.deepEqual(offered, accepted, status);
    }
  });

  test('without the permission nothing is offered, whatever the status', () => {
    for (const status of ['active', 'suspended', 'archived']) {
      assert.deepEqual(lifecycle.availableActions({ status, permissions: ['branch.read', 'branch.update'] }), []);
    }
  });

  test('labels distinguish restoring an archived branch from activating a suspended one', () => {
    assert.equal(lifecycle.resolve(lifecycle.LIFECYCLE_ACTIONS.activate.label, { status: 'archived' }), 'Restore');
    assert.equal(lifecycle.resolve(lifecycle.LIFECYCLE_ACTIONS.activate.label, { status: 'suspended' }), 'Activate');
  });
});

describe('describeError classification', () => {
  const http = (status, data) => ({ response: { status, data } });

  test('no response at all is a network error', () => {
    const e = service.describeError({ request: {}, message: 'Network Error' });
    assert.equal(e.kind, 'network');
    assert.match(e.message, /connection/i);
  });

  test('maps each status to the state the UI renders', () => {
    assert.equal(service.describeError(http(400, { message: 'bad', errors: { name: 'x' } })).kind, 'validation');
    assert.deepEqual(service.describeError(http(400, { message: 'bad', errors: { name: 'x' } })).fieldErrors, { name: 'x' });
    assert.equal(service.describeError(http(401, {})).kind, 'auth');
    assert.equal(service.describeError(http(403, { message: 'no', code: 'BRANCH_SUSPENDED' })).code, 'BRANCH_SUSPENDED');
    assert.equal(service.describeError(http(404, { message: 'nope' })).kind, 'notFound');
    assert.equal(service.describeError(http(409, { message: 'dup', errors: { code: 'x' } })).kind, 'conflict');
  });

  test('server failures show a generic message, never the raw payload', () => {
    const e = service.describeError(http(500, { message: 'MongoNetworkError: secret host db.internal:27017' }));
    assert.equal(e.kind, 'server');
    assert.ok(!/mongo|secret|internal/i.test(e.message));
  });
});
