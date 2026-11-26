// Module 11 / Sprint 03 — the Tutor API over HTTP (the real Express app, signed-JWT cookies): authentication, per-endpoint permissions,
// scope, strict bodies, `no-store` on every answer, no delete route, and nothing the browser sends can change whose tutors these are.

const { test, before, after, beforeEach, describe } = require('node:test');
const assert = require('node:assert/strict');
const db = require('../helpers/db');
const api = require('../helpers/api');
const { build } = require('../helpers/world');
const { Tutor, TutorBranchAssignment, Branch, createTutor, createUser, createPlan, provisionSubscription } = require('../helpers/factories');
const { src } = require('../helpers/server');

const TutorEvent = src('models/TutorEvent');
const Counter = src('models/Counter');

let http;
let w;

before(async () => {
  await db.connect();
  await db.syncIndexes(Tutor, TutorBranchAssignment, TutorEvent, Counter, Branch);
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

const get = (path, as, extra = {}) => http.get(`/api/tutors${path}`, { as, ...extra });
const ROLES_WITHOUT_TUTOR_ACCESS = ['superAdmin', 'tutorA1', 'studentA1', 'parentA1'];

describe('authentication and the permission of each endpoint', () => {
  test('anonymous callers and bad credentials are 401 on every endpoint', async () => {
    const t = await createTutor(w.A._id);
    const calls = [
      ['get', ''], ['get', `/${t._id}`], ['patch', `/${t._id}`], ['post', `/${t._id}/status`], ['post', `/${t._id}/archive`],
    ];
    for (const [method, path] of calls) {
      const body = method === 'get' ? undefined : {};
      assert.equal((await http[method](`/api/tutors${path}`, { body })).status, 401, `${method} ${path}`);
      assert.equal((await http[method](`/api/tutors${path}`, { body, cookies: { token: 'garbage' } })).status, 401, `${method} ${path} (bad token)`);
    }
  });

  test('roles without tutor permissions get 403 on every endpoint — and learn nothing', async () => {
    const t = await createTutor(w.A._id);
    for (const who of ROLES_WITHOUT_TUTOR_ACCESS) {
      for (const [method, path, body] of [
        ['get', ''], ['get', `/${t._id}`], ['patch', `/${t._id}`, { specialization: 'x' }], ['post', `/${t._id}/status`, { status: 'inactive' }], ['post', `/${t._id}/archive`, {}],
      ]) {
        const res = await http[method](`/api/tutors${path}`, { as: w[who], body });
        assert.equal(res.status, 403, `${who} ${method} ${path}`);
        assert.equal(res.body.data, undefined);
        assert.ok(!/tutor/i.test(res.body.message), res.text);
      }
    }
    assert.equal((await Tutor.findById(t._id).byTenant(w.A._id)).status, 'active');
  });

  test('a branch administrator cannot archive or link accounts (403) but can do everything else on an assigned tutor', async () => {
    const t = await createTutor(w.A._id);
    await TutorBranchAssignment.create({ instituteId: w.A._id, tutorId: t._id, branchId: w.a1._id });
    assert.equal((await http.post(`/api/tutors/${t._id}/archive`, { as: w.adminA1, body: {} })).status, 403);
    assert.equal((await http.patch(`/api/tutors/${t._id}`, { as: w.adminA1, body: { specialization: 'Physics' } })).status, 200);
    assert.equal((await http.post(`/api/tutors/${t._id}/status`, { as: w.adminA1, body: { status: 'inactive' } })).status, 200);
  });
});

describe('the happy path over HTTP', () => {
  test('create (institute-wide, no branch) → list → open → edit → change status → archive', async () => {
    const created = await http.post('/api/tutors', { as: w.ownerA, body: { firstName: 'Anita', lastName: 'Verma', phone: '9876543210' } });
    assert.equal(created.status, 201);
    assert.match(created.body.data.tutor.tutorCode, /^TUT-\d{4}-\d{4}$/);
    const id = created.body.data.tutor.id;

    const list = await get('', w.ownerA);
    assert.equal(list.status, 200);
    assert.equal(list.body.data.tutors[0].fullName, 'Anita Verma');
    assert.deepEqual(list.body.data.pagination, { total: 1, page: 1, limit: 20, pages: 1 });

    const one = await get(`/${id}`, w.ownerA);
    assert.equal(one.status, 200);
    assert.equal(one.body.data.tutor.id, id);

    const edited = await http.patch(`/api/tutors/${id}`, { as: w.ownerA, body: { specialization: 'Organic Chemistry', experienceYears: 5 } });
    assert.equal(edited.status, 200);
    assert.equal(edited.body.data.tutor.specialization, 'Organic Chemistry');

    const inactive = await http.post(`/api/tutors/${id}/status`, { as: w.ownerA, body: { status: 'inactive', reason: 'On leave' } });
    assert.equal(inactive.status, 200);
    assert.equal(inactive.body.data.tutor.status, 'inactive');

    const archived = await http.post(`/api/tutors/${id}/archive`, { as: w.ownerA, body: {} });
    assert.equal(archived.status, 200);
    assert.equal(archived.body.data.tutor.archived, true);
    assert.equal((await get('', w.ownerA)).body.data.pagination.total, 0);
    assert.equal((await get('?status=archived', w.ownerA)).body.data.pagination.total, 1);
  });

  test('a branch administrator MUST supply at least one of their own branches to create a tutor', async () => {
    const noBranch = await http.post('/api/tutors', { as: w.adminA1, body: { firstName: 'Meera', phone: '9000000001' } });
    assert.equal(noBranch.status, 400);
    assert.ok(noBranch.body.errors.branchIds);

    const foreignBranch = await http.post('/api/tutors', { as: w.adminA1, body: { firstName: 'Meera', phone: '9000000001', branchIds: [String(w.a2._id)] } });
    assert.equal(foreignBranch.status, 404, 'a2 is not adminA1\'s branch');

    const ok = await http.post('/api/tutors', { as: w.adminA1, body: { firstName: 'Meera', phone: '9000000001', branchIds: [String(w.a1._id)] } });
    assert.equal(ok.status, 201);
    assert.deepEqual(ok.body.data.tutor.branches.map((b) => b.id), [String(w.a1._id)]);
    // the branch admin can now see it again later, because it IS assigned to their branch
    assert.equal((await get(`/${ok.body.data.tutor.id}`, w.adminA1)).status, 200);
  });

  test('every answer — success and failure — is `no-store`: tutor data is never kept by a browser, proxy or service worker', async () => {
    const t = await createTutor(w.A._id);
    const answers = [
      await get('', w.ownerA),
      await get(`/${t._id}`, w.ownerA),
      await get('', null),
      await get('', w.tutorA1),
      await get('/64b64b64b64b64b64b64b64b', w.ownerA),
      await get('/nope', w.ownerA),
      await http.patch(`/api/tutors/${t._id}`, { as: w.ownerA, body: { status: 'x' } }),
      await http.patch(`/api/tutors/${t._id}`, { as: w.ownerA, rawBody: '{bad json' }),
    ];
    assert.deepEqual(answers.map((r) => r.status), [200, 200, 401, 403, 404, 400, 400, 400]);
    for (const res of answers) assert.equal(res.headers.get('cache-control'), 'no-store', `${res.status}`);
  });
});

describe('scope over HTTP', () => {
  test('a branch administrator sees only tutors assigned to their branch; an unassigned or foreign-branch tutor is a 404', async () => {
    const mine = await createTutor(w.A._id);
    await TutorBranchAssignment.create({ instituteId: w.A._id, tutorId: mine._id, branchId: w.a1._id });
    const unassigned = await createTutor(w.A._id);
    const elsewhere = await createTutor(w.A._id);
    await TutorBranchAssignment.create({ instituteId: w.A._id, tutorId: elsewhere._id, branchId: w.a2._id });

    assert.equal((await get('', w.adminA1)).body.data.pagination.total, 1);
    assert.equal((await get(`/${unassigned._id}`, w.adminA1)).status, 404);
    assert.equal((await get(`/${elsewhere._id}`, w.adminA1)).status, 404);
    assert.equal((await get(`/${mine._id}`, w.adminA1)).status, 200);
  });

  test('another institute\'s tutor, and a missing one, are the same 404 body', async () => {
    const theirs = await createTutor(w.B._id);
    const foreign = await get(`/${theirs._id}`, w.ownerA);
    const missing = await get('/64b64b64b64b64b64b64b64b', w.ownerA);
    assert.equal(foreign.status, 404);
    assert.deepEqual(foreign.body, missing.body);
  });

  test('a branch administrator with no branch grant sees an empty list', async () => {
    await createTutor(w.A._id);
    const res = await get('', w.adminNoBranch);
    assert.deepEqual([res.status, res.body.data.tutors, res.body.data.pagination.total], [200, [], 0]);
  });

  test('the branch filter: in scope works, another tenant\'s or a sibling branch is a 404, a malformed one is a 400', async () => {
    const t = await createTutor(w.A._id);
    await TutorBranchAssignment.create({ instituteId: w.A._id, tutorId: t._id, branchId: w.a2._id });
    assert.equal((await get(`?branch=${w.a2._id}`, w.ownerA)).body.data.pagination.total, 1);
    assert.equal((await get(`?branch=${w.a2._id}`, w.adminA1)).status, 404);
    assert.equal((await get(`?branch=${w.b1._id}`, w.ownerA)).status, 404);
    assert.equal((await get('?branch=nope', w.ownerA)).status, 400);
  });
});

describe('branch associations over HTTP', () => {
  test('assign, list, and remove', async () => {
    const t = await createTutor(w.A._id);
    const assign = await http.post(`/api/tutors/${t._id}/branches`, { as: w.ownerA, body: { branchId: String(w.a1._id) } });
    assert.equal(assign.status, 201);
    assert.deepEqual(assign.body.data.branches.map((b) => b.id), [String(w.a1._id)]);

    const dup = await http.post(`/api/tutors/${t._id}/branches`, { as: w.ownerA, body: { branchId: String(w.a1._id) } });
    assert.equal(dup.status, 409);

    const list = await http.get(`/api/tutors/${t._id}/branches`, { as: w.ownerA });
    assert.equal(list.status, 200);
    assert.equal(list.body.data.branches.length, 1);

    const removed = await http.delete(`/api/tutors/${t._id}/branches/${w.a1._id}`, { as: w.ownerA });
    assert.equal(removed.status, 200);
    assert.deepEqual(removed.body.data.branches, []);
  });

  test('a branch administrator cannot assign a tutor to a branch outside their own grant', async () => {
    const t = await createTutor(w.A._id);
    await TutorBranchAssignment.create({ instituteId: w.A._id, tutorId: t._id, branchId: w.a1._id });
    const res = await http.post(`/api/tutors/${t._id}/branches`, { as: w.adminA1, body: { branchId: String(w.a2._id) } });
    assert.equal(res.status, 404);
  });
});

describe('portal account linking over HTTP', () => {
  test('ownerA can link an existing teacher user, provision a new teacher user, enforce uniqueness, reject wrong roles, and unlink', async () => {
    const t1 = await createTutor(w.A._id, { firstName: 'Ramesh', lastName: 'Kulkarni', phone: '9812345670' });
    const t2 = await createTutor(w.A._id, { firstName: 'Neha', lastName: 'Joshi', phone: '9812345671' });

    // Non-institute-admin cannot link (403)
    assert.equal((await http.post(`/api/tutors/${t1._id}/account-link`, { as: w.adminA1, body: { userId: String(w.tutorA1._id) } })).status, 403);
    assert.equal((await http.post(`/api/tutors/${t1._id}/account-link`, { as: w.tutorA1, body: { userId: String(w.tutorA1._id) } })).status, 403);

    // Wrong role rejected (400)
    const wrongRole = await http.post(`/api/tutors/${t1._id}/account-link`, { as: w.ownerA, body: { userId: String(w.parentA1._id) } });
    assert.equal(wrongRole.status, 400);
    assert.equal(wrongRole.body.code, 'INVALID_ACCOUNT_ROLE');

    // Cross-tenant target tutor or target user -> 404
    const tutorUserB = await createUser(w.B._id, 'teacher');
    assert.equal((await http.post(`/api/tutors/${t1._id}/account-link`, { as: w.ownerB, body: { userId: String(tutorUserB._id) } })).status, 404);
    assert.equal((await http.post(`/api/tutors/${t1._id}/account-link`, { as: w.ownerA, body: { userId: String(tutorUserB._id) } })).status, 404);

    // Link existing teacher user (w.tutorA1)
    const linked = await http.post(`/api/tutors/${t1._id}/account-link`, { as: w.ownerA, body: { userId: String(w.tutorA1._id) } });
    assert.equal(linked.status, 200);
    assert.equal(linked.body.data.tutor.linked, true);
    assert.equal(linked.body.data.tutor.linkedUserId, String(w.tutorA1._id));
    assert.equal(linked.body.data.tutor.linkedUser.id, String(w.tutorA1._id));

    // Duplicate user link to second tutor -> 409 ACCOUNT_ALREADY_LINKED
    const dupUser = await http.post(`/api/tutors/${t2._id}/account-link`, { as: w.ownerA, body: { userId: String(w.tutorA1._id) } });
    assert.equal(dupUser.status, 409);
    assert.equal(dupUser.body.code, 'ACCOUNT_ALREADY_LINKED');

    // Provision + link new teacher login on t2
    const provisioned = await http.post(`/api/tutors/${t2._id}/account-link`, {
      as: w.ownerA,
      body: { email: 'neha.tutor@example.com', password: 'Password123!' },
    });
    assert.equal(provisioned.status, 200);
    assert.equal(provisioned.body.data.tutor.linked, true);
    assert.equal(provisioned.body.data.tutor.linkedUser.email, 'neha.tutor@example.com');

    // Newly provisioned teacher login works immediately
    const login = await http.post('/api/auth/login', { body: { email: 'neha.tutor@example.com', password: 'Password123!' } });
    assert.equal(login.status, 200);
    assert.equal(login.body.data.user.role, 'teacher');

    // Unlink t1
    const unlinked = await http.post(`/api/tutors/${t1._id}/account-unlink`, { as: w.ownerA, body: { reason: 'Reassigning login' } });
    assert.equal(unlinked.status, 200);
    assert.equal(unlinked.body.data.tutor.linked, false);
    assert.equal(unlinked.body.data.tutor.linkedUserId, null);

    const events = await TutorEvent.find({ tutorId: t1._id }).byTenant(w.A._id).sort({ createdAt: 1 }).lean();
    assert.deepEqual(events.map((e) => e.type), ['TUTOR_ACCOUNT_LINKED', 'TUTOR_ACCOUNT_UNLINKED']);
  });
});
