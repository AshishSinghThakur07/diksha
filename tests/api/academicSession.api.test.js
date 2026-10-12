// Module 14 / Sprint 6 — the Academic Session API over HTTP (the real Express app, signed-JWT cookies):
// authentication, per-endpoint permissions, tenant scope, strict bodies, and no delete route. Mirrors
// tests/api/student.api.test.js.

const { test, before, after, beforeEach, describe } = require('node:test');
const assert = require('node:assert/strict');
const db = require('../helpers/db');
const api = require('../helpers/api');
const { build } = require('../helpers/world');
const { AcademicSession, createAcademicSession } = require('../helpers/factories');
const { src } = require('../helpers/server');

const AcademicSessionEvent = src('models/AcademicSessionEvent');

let http;
let w;

before(async () => {
  await db.connect();
  await db.syncIndexes(AcademicSession, AcademicSessionEvent);
  http = await api.start();
});
after(async () => {
  await http.stop();
  await db.disconnect();
});
beforeEach(async () => {
  await db.clear();
  w = await build();
});

const A1 = (overrides) => createAcademicSession(w.A._id, overrides);
const get = (path, as, extra = {}) => http.get(`/api/academic-sessions${path}`, { as, ...extra });
const ROLES_WITHOUT_SESSION_ACCESS = ['superAdmin', 'tutorA1', 'studentA1', 'parentA1'];

describe('authentication and the permission of each endpoint', () => {
  test('anonymous callers and bad credentials are 401 on every endpoint', async () => {
    const s = await A1();
    const calls = [
      ['get', ''], ['get', `/${s._id}`], ['patch', `/${s._id}`], ['post', `/${s._id}/status`], ['post', `/${s._id}/current`], ['post', `/${s._id}/archive`],
    ];
    for (const [method, path] of calls) {
      const body = method === 'get' ? undefined : {};
      assert.equal((await http[method](`/api/academic-sessions${path}`, { body })).status, 401, `${method} ${path}`);
      assert.equal((await http[method](`/api/academic-sessions${path}`, { body, cookies: { token: 'garbage' } })).status, 401, `${method} ${path} (bad token)`);
    }
  });

  test('roles without session permissions get 403 on every endpoint — and learn nothing (minimum verification item #2)', async () => {
    const s = await A1();
    for (const who of ROLES_WITHOUT_SESSION_ACCESS) {
      for (const [method, path, body] of [
        ['get', ''], ['get', `/${s._id}`], ['patch', `/${s._id}`, { name: 'x' }], ['post', `/${s._id}/status`, { status: 'active' }], ['post', `/${s._id}/archive`, {}],
      ]) {
        const res = await http[method](`/api/academic-sessions${path}`, { as: w[who], body });
        assert.equal(res.status, 403, `${who} ${method} ${path}`);
        assert.equal(res.body.data, undefined);
      }
    }
    assert.equal((await AcademicSession.findById(s._id).byTenant(w.A._id)).status, 'upcoming');
  });

  test('a branch administrator can read but not create / update / archive sessions (minimum verification item #6: no unauthorized branch association)', async () => {
    const s = await A1();
    assert.equal((await get('', w.adminA1)).status, 200);
    assert.equal((await get(`/${s._id}`, w.adminA1)).status, 200);
    assert.equal((await http.post('/api/academic-sessions', { as: w.adminA1, body: { name: 'x', sessionCode: 'X1', startDate: '2025-06-01', endDate: '2026-04-30' } })).status, 403);
    assert.equal((await http.patch(`/api/academic-sessions/${s._id}`, { as: w.adminA1, body: { name: 'x' } })).status, 403);
    assert.equal((await http.post(`/api/academic-sessions/${s._id}/archive`, { as: w.adminA1, body: {} })).status, 403);
  });

  test('there is no DELETE route — a session is never removed', async () => {
    const s = await A1();
    assert.equal((await http.delete(`/api/academic-sessions/${s._id}`, { as: w.ownerA })).status, 404);
  });
});

describe('the happy path over HTTP', () => {
  test('create → list → open → edit → activate → set current → complete → archive', async () => {
    const created = await http.post('/api/academic-sessions', { as: w.ownerA, body: { name: '2025-26', sessionCode: '2025-26', startDate: '2025-06-01', endDate: '2026-04-30' } });
    assert.equal(created.status, 201);
    const id = created.body.data.session.id;

    const list = await get('', w.ownerA);
    assert.equal(list.status, 200);
    assert.equal(list.body.data.pagination.total, 1);

    const one = await get(`/${id}`, w.ownerA);
    assert.equal(one.status, 200);
    assert.equal(one.body.data.session.sessionCode, '2025-26');

    const edited = await http.patch(`/api/academic-sessions/${id}`, { as: w.ownerA, body: { description: 'main session' } });
    assert.equal(edited.status, 200);
    assert.equal(edited.body.data.session.description, 'main session');

    const activated = await http.post(`/api/academic-sessions/${id}/status`, { as: w.ownerA, body: { status: 'active' } });
    assert.equal(activated.status, 200);
    assert.equal(activated.body.data.session.status, 'active');

    const current = await http.post(`/api/academic-sessions/${id}/current`, { as: w.ownerA, body: {} });
    assert.equal(current.status, 200);
    assert.equal(current.body.data.session.isCurrent, true);

    const completed = await http.post(`/api/academic-sessions/${id}/status`, { as: w.ownerA, body: { status: 'completed' } });
    assert.equal(completed.status, 200);
    assert.equal(completed.body.data.session.isCurrent, false, 'leaving active clears isCurrent');

    const archived = await http.post(`/api/academic-sessions/${id}/archive`, { as: w.ownerA, body: { reason: 'done' } });
    assert.equal(archived.status, 200);
    assert.equal(archived.body.data.session.archived, true);

    // historical integrity: still fetchable, not deleted
    const after = await get(`/${id}`, w.ownerA);
    assert.equal(after.status, 200);
    assert.equal(after.body.data.session.archived, true);
  });

  test('strict body: unknown and server-owned fields are rejected by name (mass-assignment defence)', async () => {
    const res = await http.post('/api/academic-sessions', {
      as: w.ownerA,
      body: { name: 'x', sessionCode: 'X9', startDate: '2025-06-01', endDate: '2026-04-30', status: 'active', isCurrent: true, instituteId: String(w.B._id) },
    });
    assert.equal(res.status, 400);
    assert.equal(res.body.data, undefined);
    assert.ok(res.body.data === undefined);
  });

  test('a duplicate session code within the same institute is a 409 over HTTP', async () => {
    await A1({ sessionCode: 'DUP-HTTP' });
    const res = await http.post('/api/academic-sessions', { as: w.ownerA, body: { name: 'x', sessionCode: 'DUP-HTTP', startDate: '2025-06-01', endDate: '2026-04-30' } });
    assert.equal(res.status, 409);
  });

  test('a session id from another institute is a 404 over HTTP — tenant isolation (minimum verification item #1)', async () => {
    const sessB = await createAcademicSession(w.B._id);
    assert.equal((await get(`/${sessB._id}`, w.ownerA)).status, 404);
  });
});
