// Module 09 / Sprint 03 — the Student API over HTTP (the real Express app, signed-JWT cookies): authentication, per-endpoint permissions,
// scope, strict bodies, `no-store` on every answer, no delete route, and nothing the browser sends can change whose students these are.

const { test, before, after, beforeEach, describe } = require('node:test');
const assert = require('node:assert/strict');
const db = require('../helpers/db');
const api = require('../helpers/api');
const { build } = require('../helpers/world');
const { Student, Branch, createStudent, createPlan, provisionSubscription } = require('../helpers/factories');
const { src } = require('../helpers/server');

const StudentEvent = src('models/StudentEvent');
const Counter = src('models/Counter');

let http;
let w;

before(async () => {
  await db.connect();
  await db.syncIndexes(Student, StudentEvent, Counter, Branch);
  http = await api.start();
});
after(async () => {
  await http.stop();
  await db.disconnect();
});
beforeEach(async () => {
  await db.clear();
  w = await build();
  const plan = await createPlan({ code: 'API' }, { 'branches.max': 10, 'students.max': 100, 'tutors.max': 10, 'admins.max': 10 });
  await provisionSubscription(w.A._id, plan);
  await provisionSubscription(w.B._id, plan);
});

const A1 = (overrides) => createStudent(w.A._id, w.a1._id, overrides);
const ended = (s) => ({ status: s, enrollments: [{ branchId: w.a1._id, startedAt: new Date('2025-01-01'), endedAt: new Date('2025-12-01'), endReason: s }] });
const get = (path, as, extra = {}) => http.get(`/api/students${path}`, { as, ...extra });
const ROLES_WITHOUT_STUDENT_ACCESS = ['superAdmin', 'tutorA1', 'studentA1', 'parentA1'];

describe('authentication and the permission of each endpoint', () => {
  test('anonymous callers and bad credentials are 401 on every endpoint', async () => {
    const s = await A1();
    const calls = [
      ['get', ''], ['get', `/${s._id}`], ['patch', `/${s._id}`], ['post', `/${s._id}/status`], ['post', `/${s._id}/archive`],
    ];
    for (const [method, path] of calls) {
      const body = method === 'get' ? undefined : {};
      assert.equal((await http[method](`/api/students${path}`, { body })).status, 401, `${method} ${path}`);
      assert.equal((await http[method](`/api/students${path}`, { body, cookies: { token: 'garbage' } })).status, 401, `${method} ${path} (bad token)`);
    }
  });

  test('roles without student permissions get 403 on every endpoint — and learn nothing', async () => {
    const s = await A1(ended('withdrawn'));
    for (const who of ROLES_WITHOUT_STUDENT_ACCESS) {
      for (const [method, path, body] of [
        ['get', ''], ['get', `/${s._id}`], ['patch', `/${s._id}`, { grade: 'x' }], ['post', `/${s._id}/status`, { status: 'active' }], ['post', `/${s._id}/archive`, {}],
      ]) {
        const res = await http[method](`/api/students${path}`, { as: w[who], body });
        assert.equal(res.status, 403, `${who} ${method} ${path}`);
        assert.equal(res.body.data, undefined);
        assert.ok(!/student|admission|branch/i.test(res.body.message), res.text);
      }
    }
    assert.equal((await Student.findById(s._id).byTenant(w.A._id)).status, 'withdrawn');
  });

  test('a branch administrator cannot archive (403) but can do everything else on their own branch', async () => {
    const s = await A1(ended('withdrawn'));
    assert.equal((await http.post(`/api/students/${s._id}/archive`, { as: w.adminA1, body: {} })).status, 403);
    assert.equal((await http.patch(`/api/students/${s._id}`, { as: w.adminA1, body: { grade: 'Class 12' } })).status, 200);
    assert.equal((await http.post(`/api/students/${s._id}/status`, { as: w.adminA1, body: { status: 'active' } })).status, 200);
  });
});

describe('the happy path over HTTP', () => {
  test('list → open → edit → change status → archive', async () => {
    const s = await A1({ firstName: 'Ravi', lastName: 'Sharma' });

    const list = await get('', w.ownerA);
    assert.equal(list.status, 200);
    assert.equal(list.body.data.students[0].fullName, 'Ravi Sharma');
    assert.deepEqual(list.body.data.pagination, { total: 1, page: 1, limit: 20, pages: 1 });

    const one = await get(`/${s._id}`, w.ownerA);
    assert.equal(one.status, 200);
    assert.equal(one.body.data.student.id, String(s._id));

    const edited = await http.patch(`/api/students/${s._id}`, { as: w.ownerA, body: { grade: 'Class 11', address: { city: 'Lucknow' } } });
    assert.equal(edited.status, 200);
    assert.equal(edited.body.message, 'Student updated.');
    assert.equal(edited.body.data.student.address.city, 'Lucknow');

    const withdrawn = await http.post(`/api/students/${s._id}/status`, { as: w.ownerA, body: { status: 'withdrawn', reason: 'Moved' } });
    assert.equal(withdrawn.status, 200);
    assert.equal(withdrawn.body.data.student.status, 'withdrawn');

    const archived = await http.post(`/api/students/${s._id}/archive`, { as: w.ownerA, body: {} });
    assert.equal(archived.status, 200);
    assert.equal(archived.body.data.student.archived, true);
    assert.equal((await get('', w.ownerA)).body.data.pagination.total, 0);
  });

  test('every answer — success and failure — is `no-store`: student data is never kept by a browser, proxy or service worker', async () => {
    const s = await A1();
    const answers = [
      await get('', w.ownerA),                                   // 200
      await get(`/${s._id}`, w.ownerA),                          // 200
      await get('', null),                                       // 401
      await get('', w.tutorA1),                                  // 403
      await get('/64b64b64b64b64b64b64b64b', w.ownerA),         // 404
      await get('/nope', w.ownerA),                              // 400
      await http.patch(`/api/students/${s._id}`, { as: w.ownerA, body: { status: 'x' } }), // 400
      await http.patch(`/api/students/${s._id}`, { as: w.ownerA, rawBody: '{bad json' }),  // 400
    ];
    assert.deepEqual(answers.map((r) => r.status), [200, 200, 401, 403, 404, 400, 400, 400]);
    for (const res of answers) assert.equal(res.headers.get('cache-control'), 'no-store', `${res.status}`);
  });
});

describe('scope over HTTP', () => {
  test('a branch administrator sees only their branch; another branch\'s student is a 404', async () => {
    await A1();
    const north = await createStudent(w.A._id, w.a2._id);
    assert.equal((await get('', w.adminA1)).body.data.pagination.total, 1);
    assert.equal((await get(`/${north._id}`, w.adminA1)).status, 404);
    assert.equal((await http.patch(`/api/students/${north._id}`, { as: w.adminA1, body: { grade: 'x' } })).status, 404);
    assert.equal((await http.post(`/api/students/${north._id}/status`, { as: w.adminA1, body: { status: 'inactive' } })).status, 404);
  });

  test('another institute\'s student, and a missing one, are the same 404 body', async () => {
    const theirs = await createStudent(w.B._id, w.b1._id);
    const foreign = await get(`/${theirs._id}`, w.ownerA);
    const missing = await get('/64b64b64b64b64b64b64b64b', w.ownerA);
    assert.equal(foreign.status, 404);
    assert.deepEqual(foreign.body, missing.body);
  });

  test('a branch administrator with no branch grant sees an empty list', async () => {
    await A1();
    const res = await get('', w.adminNoBranch);
    assert.deepEqual([res.status, res.body.data.students, res.body.data.pagination.total], [200, [], 0]);
  });

  test('the branch filter: in scope works, another tenant\'s or a sibling branch is a 404, a malformed one is a 400', async () => {
    await createStudent(w.A._id, w.a2._id);
    assert.equal((await get(`?branch=${w.a2._id}`, w.ownerA)).body.data.pagination.total, 1);
    assert.equal((await get(`?branch=${w.a2._id}`, w.adminA1)).status, 404);
    assert.equal((await get(`?branch=${w.b1._id}`, w.ownerA)).status, 404);
    assert.equal((await get('?branch=nope', w.ownerA)).status, 400);
  });
});

describe('nothing the browser sends can change whose students these are', () => {
  test('institute, role and branch claims in the query, headers and cookies are ignored', async () => {
    await A1();
    await createStudent(w.B._id, w.b1._id);
    const claims = {
      headers: { 'X-Role': 'SUPER_ADMIN', 'X-Institute-Id': String(w.B._id), 'X-Branch-Id': String(w.b1._id) },
      cookies: { role: 'super_admin', instituteId: String(w.B._id), diksha_branch: String(w.b1._id) },
    };
    const res = await get(`?instituteId=${w.B._id}&role=SUPER_ADMIN&branch_id=${w.b1._id}`, w.ownerA, claims);
    assert.equal(res.status, 200);
    assert.equal(res.body.data.pagination.total, 1);
    assert.ok(!res.text.includes(String(w.B._id)));
  });

  test('the platform administrator cannot reach students by naming an institute (no student permission at all)', async () => {
    const s = await A1();
    for (const path of ['', `/${s._id}`]) {
      const res = await get(path, w.superAdmin, { headers: { 'X-Institute-Id': String(w.A._id) } });
      assert.equal(res.status, 403, path);
    }
  });
});

describe('strict bodies', () => {
  test('server-controlled fields are refused by name (400), and nothing is written', async () => {
    const s = await A1();
    for (const key of ['status', 'branchId', 'admissionNumber', 'instituteId', 'enrollments', 'archivedAt', 'createdBy', 'searchTerms', 'dedupeKey']) {
      const res = await http.patch(`/api/students/${s._id}`, { as: w.ownerA, body: { grade: 'x', [key]: 'v' } });
      assert.equal(res.status, 400, key);
      assert.equal(res.body.code, 'VALIDATION_ERROR');
      assert.equal(res.body.errors[key], 'This field is not allowed.', key);
    }
    assert.equal((await Student.findById(s._id).byTenant(w.A._id).lean()).grade, '');
  });

  test('a hostile __proto__ body is named and refused', async () => {
    const s = await A1();
    const res = await http.patch(`/api/students/${s._id}`, { as: w.ownerA, rawBody: '{"grade":"x","__proto__":{"admin":true}}' });
    assert.equal(res.status, 400);
    assert.equal(res.body.errors.__proto__, 'This field is not allowed.');
  });

  test('field errors name the field and never echo the value', async () => {
    const s = await A1();
    const res = await http.patch(`/api/students/${s._id}`, { as: w.ownerA, body: { phone: 'TOPSECRET-123', dateOfBirth: '2026-02-30', firstName: '<script>alert(1)</script>' } });
    assert.equal(res.status, 400);
    assert.deepEqual(Object.keys(res.body.errors).sort(), ['dateOfBirth', 'firstName', 'phone']);
    assert.ok(!res.text.includes('TOPSECRET') && !res.text.includes('<script>'));
  });

  test('an impossible date is a 400, never a 500', async () => {
    const s = await A1();
    for (const d of ['2026-02-30', '2008-13-45', '0000-00-00']) {
      const res = await http.patch(`/api/students/${s._id}`, { as: w.ownerA, body: { dateOfBirth: d } });
      assert.equal(res.status, 400, d);
    }
  });

  test('a status change names the target only; "archived" is not a status', async () => {
    const s = await A1();
    assert.equal((await http.post(`/api/students/${s._id}/status`, { as: w.ownerA, body: { status: 'archived' } })).status, 400);
    assert.equal((await http.post(`/api/students/${s._id}/status`, { as: w.ownerA, body: { status: 'inactive', branchId: String(w.a2._id) } })).status, 400);
    assert.equal((await http.post(`/api/students/${s._id}/status`, { as: w.ownerA, body: { status: 'active' } })).status, 409, 'active → active is not a transition');
  });

  test('a request body over the 10 kb limit is refused', async () => {
    const s = await A1();
    const res = await http.patch(`/api/students/${s._id}`, { as: w.ownerA, body: { grade: 'x', schoolName: 'y'.repeat(20000) } });
    assert.ok([400, 413].includes(res.status), String(res.status));
  });
});

describe('what is NOT there', () => {
  test('there is no way to delete a student: DELETE is a 404 for everyone, and nothing changes', async () => {
    const s = await A1();
    for (const who of ['ownerA', 'adminA1', 'superAdmin']) {
      assert.equal((await http.delete(`/api/students/${s._id}`, { as: w[who] })).status, 404, who);
    }
    assert.equal(await Student.countDocuments({}).byTenant(w.A._id), 1);
  });

  test('PUT is not an update either; and the collection itself cannot be replaced or deleted', async () => {
    const s = await A1();
    assert.equal((await http.put(`/api/students/${s._id}`, { as: w.ownerA, body: { firstName: 'X' } })).status, 404);
    assert.equal((await http.delete('/api/students', { as: w.ownerA })).status, 404);
    assert.equal((await http.put('/api/students', { as: w.ownerA, body: {} })).status, 404);
  });

  test('responses never contain derived or internal fields, whoever asks', async () => {
    const s = await A1({ firstName: 'Ravi', dateOfBirth: new Date('2008-05-05') });
    for (const who of ['ownerA', 'adminA1']) {
      for (const res of [await get('', w[who]), await get(`/${s._id}`, w[who])]) {
        for (const secret of ['searchTerms', 'dedupeKey', 'createdBy', 'updatedBy', 'archivedBy', 'instituteId', '"_id"', '__v', 'stack']) assert.ok(!res.text.includes(secret), `${who}: ${secret}`);
      }
    }
  });
});
