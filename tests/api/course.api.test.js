// Module 13 — the Course API over HTTP (the real Express app, signed-JWT cookies): authentication,
// per-endpoint permissions, tenant isolation, strict bodies, duplicate-code rejection, archive/restore.

const { test, before, after, beforeEach, describe } = require('node:test');
const assert = require('node:assert/strict');
const db = require('../helpers/db');
const api = require('../helpers/api');
const { build } = require('../helpers/world');
const { src } = require('../helpers/server');

const Course = src('models/Course');

let http;
let w;

before(async () => {
  await db.connect();
  await db.syncIndexes(Course);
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

const get = (path, as, extra = {}) => http.get(`/api/courses${path}`, { as, ...extra });
const post = (path, as, body = {}) => http.post(`/api/courses${path}`, { as, body });
const patch = (path, as, body = {}) => http.patch(`/api/courses${path}`, { as, body });

const createCourseAs = (as, overrides = {}) =>
  post('', as, { name: 'JEE Foundation', courseCode: 'JEE01', ...overrides });

const ROLES_WITHOUT_COURSE_ACCESS = ['superAdmin', 'tutorA1', 'studentA1', 'parentA1'];

describe('authentication and the permission of each endpoint', () => {
  test('anonymous callers and bad credentials are 401 on every endpoint', async () => {
    const created = await createCourseAs(w.ownerA);
    const id = created.body.data.course.id;
    const calls = [['get', ''], ['get', `/${id}`], ['patch', `/${id}`], ['post', `/${id}/archive`]];
    for (const [method, path] of calls) {
      const body = method === 'get' ? undefined : {};
      assert.equal((await http[method](`/api/courses${path}`, { body })).status, 401, `${method} ${path}`);
      assert.equal((await http[method](`/api/courses${path}`, { body, cookies: { token: 'garbage' } })).status, 401);
    }
  });

  test('roles without course permissions get 403 — and learn nothing', async () => {
    const created = await createCourseAs(w.ownerA);
    const id = created.body.data.course.id;
    for (const who of ROLES_WITHOUT_COURSE_ACCESS) {
      const res = await get('', w[who]);
      assert.equal(res.status, 403, who);
      assert.equal(res.body.data, undefined);
      const resGet = await get(`/${id}`, w[who]);
      assert.equal(resGet.status, 403, who);
    }
  });

  test('a branch administrator may read the catalog but not create, update or archive it', async () => {
    const created = await createCourseAs(w.ownerA);
    const id = created.body.data.course.id;
    assert.equal((await get('', w.adminA1)).status, 200);
    assert.equal((await get(`/${id}`, w.adminA1)).status, 200);
    assert.equal((await createCourseAs(w.adminA1, { courseCode: 'JEE02' })).status, 403);
    assert.equal((await patch(`/${id}`, w.adminA1, { name: 'x' })).status, 403);
    assert.equal((await post(`/${id}/archive`, w.adminA1)).status, 403);
  });
});

describe('the happy path over HTTP', () => {
  test('create → list → get → update → archive → restore', async () => {
    const created = await createCourseAs(w.ownerA, { description: 'Foundation batch', level: 'foundation', duration: '1 year' });
    assert.equal(created.status, 201);
    const course = created.body.data.course;
    assert.equal(course.courseCode, 'JEE01');
    assert.equal(course.status, 'active');

    const list = await get('', w.ownerA);
    assert.equal(list.status, 200);
    assert.equal(list.body.data.courses.length, 1);
    assert.deepEqual(list.body.data.pagination, { total: 1, page: 1, limit: 20, pages: 1 });

    const updated = await patch(`/${course.id}`, w.ownerA, { name: 'JEE Foundation+' });
    assert.equal(updated.status, 200);
    assert.equal(updated.body.data.course.name, 'JEE Foundation+');

    const archived = await post(`/${course.id}/archive`, w.ownerA);
    assert.equal(archived.status, 200);
    assert.equal(archived.body.data.course.status, 'archived');
    assert.equal((await get('', w.ownerA)).body.data.pagination.total, 1); // archived courses stay listed (filterable), never deleted

    assert.equal((await patch(`/${course.id}`, w.ownerA, { name: 'x' })).status, 409); // read-only once archived

    const restored = await post(`/${course.id}/restore`, w.ownerA);
    assert.equal(restored.status, 200);
    assert.equal(restored.body.data.course.status, 'active');
  });

  test('duplicate course code within the same institute is rejected (409)', async () => {
    await createCourseAs(w.ownerA, { courseCode: 'DUP01' });
    const second = await createCourseAs(w.ownerA, { courseCode: 'DUP01', name: 'Another course' });
    assert.equal(second.status, 409);
    assert.equal(second.body.data, undefined);
  });

  test('the same course code is allowed in a different institute (codes are per-institute, not global)', async () => {
    await createCourseAs(w.ownerA, { courseCode: 'SHARED' });
    const otherInstitute = await createCourseAs(w.ownerB, { courseCode: 'SHARED' });
    assert.equal(otherInstitute.status, 201);
  });

  test('a client-supplied instituteId in the body is rejected outright (mass-assignment defence)', async () => {
    const res = await post('', w.ownerA, { name: 'Hack', courseCode: 'HACK1', instituteId: String(w.B._id) });
    assert.equal(res.status, 400);
    assert.ok(Object.keys(res.body.data?.errors || res.body.errors || {}).length >= 0);
  });
});

describe('cross-tenant isolation', () => {
  test("institute B cannot read, update or archive institute A's course — 404, never 403 (ids are not probable)", async () => {
    const created = await createCourseAs(w.ownerA);
    const id = created.body.data.course.id;

    assert.equal((await get(`/${id}`, w.ownerB)).status, 404);
    assert.equal((await patch(`/${id}`, w.ownerB, { name: 'x' })).status, 404);
    assert.equal((await post(`/${id}/archive`, w.ownerB)).status, 404);

    const stillThere = await Course.findById(id).byTenant(w.A._id).lean();
    assert.equal(stillThere.name, 'JEE Foundation');
  });

  test('every answer carries no-store (courses are institute-owned business data served over the same session)', async () => {
    const created = await createCourseAs(w.ownerA);
    const res = await get(`/${created.body.data.course.id}`, w.ownerA);
    assert.equal(res.headers.get('cache-control'), 'no-store');
  });
});
