// Module 09 / Sprint 04 — admission over HTTP (POST /api/students): the real Express app, signed-JWT cookies.
// What a client can and cannot do: it cannot pick a number, a status, an institute or a plan; it cannot get past the limit by any route; it cannot
// admit into a branch it may not see; two identical submissions make one student.

const { test, before, after, beforeEach, describe } = require('node:test');
const assert = require('node:assert/strict');
const db = require('../helpers/db');
const api = require('../helpers/api');
const { build } = require('../helpers/world');
const { Student, Branch, User, PlanEntitlement, createStudent, createPlan, provisionSubscription } = require('../helpers/factories');
const { src } = require('../helpers/server');

const StudentEvent = src('models/StudentEvent');
const Counter = src('models/Counter');

let http;
let w;
let plan;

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
  plan = await createPlan({ code: 'ADMIT' }, { 'branches.max': 10, 'students.max': 100, 'tutors.max': 10, 'admins.max': 10 });
  await provisionSubscription(w.A._id, plan);
  await provisionSubscription(w.B._id, plan);
});

let n = 0;
const body = (overrides = {}) => {
  n += 1;
  const letters = String(n).split('').map((d) => 'abcdefghij'[d]).join('');
  return { branchId: String(w.a1._id), firstName: `Stud${letters}`, lastName: 'Admitted', phone: `98${String(20000000 + n)}`, ...overrides };
};
const post = (as, overrides, extra = {}) => http.post('/api/students', { as, body: body(overrides), ...extra });
const count = () => Student.countDocuments({}).unscoped();
const limit = async (value) => PlanEntitlement.updateOne({ planId: plan._id, key: 'students.max' }, { $set: { limit: value } });

describe('POST /api/students', () => {
  test('admits a student: 201, the server\'s number, status active, an open enrollment — and `no-store`', async () => {
    const res = await post(w.ownerA, { firstName: 'Ravi', lastName: 'Sharma', grade: 'Class 11' });
    assert.equal(res.status, 201);
    assert.equal(res.headers.get('cache-control'), 'no-store');
    assert.equal(res.body.message, 'Student admitted.');
    const s = res.body.data.student;
    assert.match(s.admissionNumber, /^STU-\d{4}-0001$/);
    assert.deepEqual([s.status, s.fullName, s.grade, s.branch.name, s.enrollment.open], ['active', 'Ravi Sharma', 'Class 11', 'A Main', true]);
    assert.equal(await count(), 1);
  });

  test('anonymous: 401; a bad token: 401', async () => {
    assert.equal((await http.post('/api/students', { body: body() })).status, 401);
    assert.equal((await http.post('/api/students', { body: body(), cookies: { token: 'garbage' } })).status, 401);
    assert.equal(await count(), 0);
  });

  test('roles without student.create: 403, and nothing is written or numbered', async () => {
    for (const who of ['superAdmin', 'tutorA1', 'studentA1', 'parentA1']) {
      const res = await post(w[who]);
      assert.equal(res.status, 403, who);
      assert.equal(res.body.data, undefined);
    }
    assert.equal(await count(), 0);
    assert.equal(await Counter.countDocuments({}).unscoped(), 0);
  });

  test('the client cannot choose the number, the status, the institute, the enrollment or the plan: each is a 400 naming the field', async () => {
    for (const [key, value] of [['admissionNumber', 'STU-2026-0001'], ['status', 'completed'], ['instituteId', String(w.B._id)], ['enrollments', []], ['createdBy', String(w.ownerB._id)],
      ['plan', 'enterprise'], ['limit', 99999], ['usage', 0], ['role', 'SUPER_ADMIN'], ['archivedAt', '2020-01-01']]) {
      const res = await post(w.ownerA, { [key]: value });
      assert.equal(res.status, 400, key);
      assert.equal(res.body.errors[key], 'This field is not allowed.', key);
    }
    assert.equal(await count(), 0);
    assert.equal(await Counter.countDocuments({}).unscoped(), 0, 'not one number was consumed');
  });

  test('a branch the caller may not see is a 404 — a sibling branch, another institute\'s branch and a missing one look identical', async () => {
    const answers = [
      await post(w.adminA1, { branchId: String(w.a2._id) }),
      await post(w.ownerA, { branchId: String(w.b1._id) }),
      await post(w.ownerA, { branchId: '64b64b64b64b64b64b64b64b' }),
    ];
    assert.deepEqual(answers.map((r) => r.status), [404, 404, 404]);
    assert.equal(new Set(answers.map((r) => JSON.stringify(r.body))).size, 1);
    assert.equal(await count(), 0);
  });

  test('field errors name the field and never echo the value; an impossible date is a 400, not a 500', async () => {
    const res = await post(w.ownerA, { firstName: '<script>alert(1)</script>', phone: 'TOPSECRET', dateOfBirth: '2026-02-30', email: 'nope' });
    assert.equal(res.status, 400);
    assert.deepEqual(Object.keys(res.body.errors).sort(), ['dateOfBirth', 'email', 'firstName', 'phone']);
    assert.ok(!res.text.includes('TOPSECRET') && !res.text.includes('<script>'));
  });

  test('a phone or an e-mail is required', async () => {
    const res = await http.post('/api/students', { as: w.ownerA, body: { branchId: String(w.a1._id), firstName: 'Meera' } });
    assert.equal(res.status, 400);
    assert.equal(res.body.errors.phone, 'Provide a phone number or an email address.');
  });

  test('malformed JSON and oversized bodies are refused, `no-store`', async () => {
    const bad = await http.post('/api/students', { as: w.ownerA, rawBody: '{nope' });
    assert.equal(bad.status, 400);
    assert.equal(bad.headers.get('cache-control'), 'no-store');
    const big = await post(w.ownerA, { schoolName: 'x'.repeat(20000) });
    assert.ok([400, 413].includes(big.status));
    assert.equal(await count(), 0);
  });

  test('no login account is created', async () => {
    const before = await User.countDocuments({});
    await post(w.ownerA);
    assert.equal(await User.countDocuments({}), before);
  });
});

describe('the plan limit cannot be got around', () => {
  test('at the limit the answer is 403 PLAN_LIMIT_REACHED with the safe numbers — and nothing is written', async () => {
    await limit(2);
    assert.equal((await post(w.ownerA)).status, 201);
    assert.equal((await post(w.ownerA)).status, 201);
    const refused = await post(w.ownerA);
    assert.equal(refused.status, 403);
    assert.equal(refused.body.code, 'PLAN_LIMIT_REACHED');
    assert.deepEqual([refused.body.details.limit, refused.body.details.used], [2, 2]);
    assert.equal(await count(), 2);
  });

  test('claims in the query string, headers, cookies or body change nothing: the plan and the usage come from the server', async () => {
    await limit(1);
    await post(w.ownerA);
    const claims = {
      headers: { 'X-Plan': 'enterprise', 'X-Student-Limit': '9999', 'X-Usage': '0', 'X-Institute-Id': String(w.B._id) },
      cookies: { plan: 'enterprise', limit: '9999', usage: '0' },
    };
    const res = await http.post('/api/students?limit=9999&plan=enterprise&usage=0&capacity=100', { as: w.ownerA, body: body(), ...claims });
    assert.equal(res.status, 403);
    assert.equal(res.body.code, 'PLAN_LIMIT_REACHED');
    assert.equal(await count(), 1);
  });

  test('another route does not get around it: a branch administrator is held to the same limit, and PATCH cannot raise a status to take a seat unchecked', async () => {
    await limit(1);
    const first = (await post(w.adminA1)).body.data.student;
    assert.equal((await post(w.adminA1)).status, 403);
    const ended = await createStudent(w.A._id, w.a1._id, { status: 'withdrawn', enrollments: [{ branchId: w.a1._id, startedAt: new Date('2025-01-01'), endedAt: new Date('2025-06-01'), endReason: 'withdrawn' }] });
    // the only ways to put a student back into an enrolled status are the status endpoint (capacity-checked) …
    const back = await http.post(`/api/students/${ended._id}/status`, { as: w.ownerA, body: { status: 'active' } });
    assert.equal(back.status, 403);
    assert.equal(back.body.code, 'PLAN_LIMIT_REACHED');
    // … and nothing else: an edit cannot carry a status (400), and the admission endpoint creates only new students
    const sneaky = await http.patch(`/api/students/${ended._id}`, { as: w.ownerA, body: { status: 'active' } });
    assert.equal(sneaky.status, 400);
    assert.equal((await Student.findById(ended._id).byTenant(w.A._id).lean()).status, 'withdrawn');
    assert.ok(first.id);
  });

  test('a plan without students says so; no subscription is refused with its own code', async () => {
    await limit(0);
    const res = await post(w.ownerA);
    assert.equal(res.status, 403);
    assert.match(res.body.message, /not included in your current plan/);
    await db.mongoose.connection.collection('subscriptions').deleteMany({ instituteId: w.B._id });
    const none = await post(w.ownerB, { branchId: String(w.b1._id) });
    assert.equal(none.status, 403);
    assert.equal(none.body.code, 'SUBSCRIPTION_REQUIRED');
  });

  test('twelve simultaneous requests against a limit of five never store more than five', async () => {
    await limit(5);
    const results = await Promise.all(Array.from({ length: 12 }, () => post(w.ownerA)));
    for (const r of results) assert.ok([201, 403].includes(r.status), `unexpected ${r.status}`);
    const created = results.filter((r) => r.status === 201).length;
    assert.ok(created <= 5);
    assert.equal(await count(), created);
  });
});

describe('duplicates', () => {
  test('the same student submitted twice at once is admitted once (409 for the rest)', async () => {
    const same = { firstName: 'Ravi', lastName: 'Sharma', phone: '9876543210', dateOfBirth: '2008-05-05' };
    const results = await Promise.all(Array.from({ length: 6 }, () => post(w.ownerA, same)));
    assert.equal(results.filter((r) => r.status === 201).length, 1);
    for (const r of results.filter((x) => x.status !== 201)) {
      assert.equal(r.status, 409);
      assert.equal(r.body.code, 'DUPLICATE_STUDENT');
    }
    assert.equal(await count(), 1);
  });

  test('the duplicate message does not reveal the existing student', async () => {
    await post(w.ownerA, { firstName: 'Ravi', lastName: 'Sharma', phone: '9876543210', dateOfBirth: '2008-05-05' });
    const res = await post(w.ownerA, { firstName: 'Ravi', lastName: 'Sharma', phone: '9000000000', dateOfBirth: '2008-05-05' });
    assert.equal(res.status, 409);
    assert.ok(!/STU-|9876543210|_id|id"/.test(res.text), res.text);
  });
});

describe('what is still not possible', () => {
  test('a student cannot be deleted, replaced or admitted through another verb', async () => {
    const s = (await post(w.ownerA)).body.data.student;
    assert.equal((await http.delete(`/api/students/${s.id}`, { as: w.ownerA })).status, 404);
    assert.equal((await http.put('/api/students', { as: w.ownerA, body: body() })).status, 404);
    assert.equal((await http.post(`/api/students/${s.id}`, { as: w.ownerA, body: body() })).status, 404);
    assert.equal(await count(), 1);
  });
});
