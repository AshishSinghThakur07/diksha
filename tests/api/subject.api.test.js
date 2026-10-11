// Module 13 — the Subject API over HTTP. Mirrors course.api.test.js.

const { test, before, after, beforeEach, describe } = require('node:test');
const assert = require('node:assert/strict');
const db = require('../helpers/db');
const api = require('../helpers/api');
const { build } = require('../helpers/world');
const { src } = require('../helpers/server');

const Subject = src('models/Subject');

let http;
let w;

before(async () => {
  await db.connect();
  await db.syncIndexes(Subject);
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

const get = (path, as) => http.get(`/api/subjects${path}`, { as });
const post = (path, as, body = {}) => http.post(`/api/subjects${path}`, { as, body });
const patch = (path, as, body = {}) => http.patch(`/api/subjects${path}`, { as, body });

const createSubjectAs = (as, overrides = {}) => post('', as, { name: 'Physics', subjectCode: 'PHY', ...overrides });

describe('authentication and permissions', () => {
  test('anonymous and unauthorized roles are refused', async () => {
    assert.equal((await get('', null)).status, 401);
    assert.equal((await get('', w.tutorA1)).status, 403);
    assert.equal((await post('', w.adminA1, { name: 'Chemistry', subjectCode: 'CHEM' })).status, 403); // read-only for branch admins
  });
});

describe('the happy path and validation', () => {
  test('create → list → get → update → archive → restore', async () => {
    const created = await createSubjectAs(w.ownerA);
    assert.equal(created.status, 201);
    const subject = created.body.data.subject;

    assert.equal((await get('', w.ownerA)).body.data.subjects.length, 1);
    assert.equal((await get(`/${subject.id}`, w.ownerA)).status, 200);

    const updated = await patch(`/${subject.id}`, w.ownerA, { description: 'Core science subject' });
    assert.equal(updated.body.data.subject.description, 'Core science subject');

    const archived = await post(`/${subject.id}/archive`, w.ownerA);
    assert.equal(archived.body.data.subject.status, 'archived');
    assert.equal((await patch(`/${subject.id}`, w.ownerA, { name: 'x' })).status, 409);

    const restored = await post(`/${subject.id}/restore`, w.ownerA);
    assert.equal(restored.body.data.subject.status, 'active');
  });

  test('duplicate subject code within the same institute is rejected (409)', async () => {
    await createSubjectAs(w.ownerA, { subjectCode: 'DUP' });
    const second = await createSubjectAs(w.ownerA, { subjectCode: 'DUP', name: 'Another' });
    assert.equal(second.status, 409);
  });

  test('required fields are enforced (400, no record created)', async () => {
    const res = await post('', w.ownerA, { name: '', subjectCode: '' });
    assert.equal(res.status, 400);
    assert.equal((await Subject.find({}).byTenant(w.A._id)).length, 0);
  });
});

describe('cross-tenant isolation', () => {
  test("institute B cannot read or mutate institute A's subject", async () => {
    const created = await createSubjectAs(w.ownerA);
    const id = created.body.data.subject.id;
    assert.equal((await get(`/${id}`, w.ownerB)).status, 404);
    assert.equal((await patch(`/${id}`, w.ownerB, { name: 'x' })).status, 404);
    assert.equal((await post(`/${id}/archive`, w.ownerB)).status, 404);
  });
});
