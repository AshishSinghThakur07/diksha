// Module 06 / Sprint 03 — Branch CRUD over HTTP: authentication, scoping, validation, mass assignment.

const { test, before, after, beforeEach, describe } = require('node:test');
const assert = require('node:assert/strict');
const db = require('../helpers/db');
const api = require('../helpers/api');
const { build } = require('../helpers/world');
const { Branch, createInstitute, createUser, createBranch, provisionSubscription } = require('../helpers/factories');

let http;
let w;

before(async () => {
  await db.connect();
  await db.syncIndexes(Branch);
  http = await api.start();
});
after(async () => {
  await http.stop();
  await db.disconnect();
});
beforeEach(async () => {
  await db.clear();
  w = await build({ subscriptions: true });
});

const ids = (res) => res.body.data.branches.map((b) => b.id);
const setStatus = (branch, status) =>
  Branch.updateOne({ _id: branch._id }, { $set: { status } }).unscoped();

describe('authentication', () => {
  test('every endpoint rejects anonymous callers with 401', async () => {
    const calls = [
      http.get('/api/branches'),
      http.post('/api/branches', { body: { name: 'X1', code: 'X1' } }),
      http.get(`/api/branches/${w.a1._id}`),
      http.patch(`/api/branches/${w.a1._id}`, { body: { name: 'Hacked' } }),
    ];
    for (const res of await Promise.all(calls)) assert.equal(res.status, 401);
    assert.equal((await Branch.findById(w.a1._id).byTenant(w.A._id)).name, 'A Main');
  });

  test('a forged / garbage token is rejected', async () => {
    const res = await http.get('/api/branches', { headers: { Cookie: 'token=not.a.jwt' } });
    assert.equal(res.status, 401);
  });

  test('a deactivated user is rejected even with a valid token', async () => {
    const User = w.ownerA.constructor;
    await User.updateOne({ _id: w.ownerA._id }, { $set: { status: 'inactive' } });
    assert.equal((await http.get('/api/branches', { as: w.ownerA })).status, 401);
  });

  test('a user whose institute is suspended is locked out (platform admin is not)', async () => {
    const Institute = w.A.constructor;
    await Institute.updateOne({ _id: w.A._id }, { $set: { status: 'suspended' } });
    assert.equal((await http.get('/api/branches', { as: w.ownerA })).status, 403);
    const res = await http.get('/api/branches', { as: w.superAdmin, headers: { 'X-Institute-Id': String(w.A._id) } });
    assert.equal(res.status, 200);
  });
});

describe('list', () => {
  test('institute admin sees every branch of their own institute, and only theirs', async () => {
    const res = await http.get('/api/branches', { as: w.ownerA });
    assert.equal(res.status, 200);
    assert.deepEqual(ids(res).sort(), [w.a1, w.a2, w.a3].map((b) => String(b._id)).sort());
    assert.deepEqual(res.body.data.pagination, { total: 3, page: 1, limit: 20, pages: 1 });
  });

  test('branch admin sees only their assigned branch; one without a membership sees none', async () => {
    assert.deepEqual(ids(await http.get('/api/branches', { as: w.adminA1 })), [String(w.a1._id)]);
    assert.deepEqual(ids(await http.get('/api/branches', { as: w.adminA2 })), [String(w.a2._id)]);
    const none = await http.get('/api/branches', { as: w.adminNoBranch });
    assert.equal(none.status, 200);
    assert.deepEqual(ids(none), []);
  });

  test('tutor, student and parent see only their own branch', async () => {
    for (const user of [w.tutorA1, w.studentA1, w.parentA1]) {
      assert.deepEqual(ids(await http.get('/api/branches', { as: user })), [String(w.a1._id)]);
    }
  });

  test('a client-supplied instituteId / branchId is ignored — scope comes from the session', async () => {
    const res = await http.get(`/api/branches?instituteId=${w.B._id}&branchId=${w.b1._id}`, { as: w.ownerA });
    assert.equal(res.status, 200);
    assert.deepEqual(ids(res).sort(), [w.a1, w.a2, w.a3].map((b) => String(b._id)).sort());
    // …and so is the X-Institute-Id header for anyone who is not a platform admin
    const viaHeader = await http.get('/api/branches', { as: w.ownerA, headers: { 'X-Institute-Id': String(w.B._id) } });
    assert.deepEqual(ids(viaHeader).sort(), [w.a1, w.a2, w.a3].map((b) => String(b._id)).sort());
  });

  test('status filter, search (name / code / city) and sorting', async () => {
    await setStatus(w.a3, 'suspended');
    await Branch.updateOne({ _id: w.a2._id }, { $set: { 'address.city': 'Kanpur' } }).unscoped();

    assert.deepEqual(ids(await http.get('/api/branches?status=suspended', { as: w.ownerA })), [String(w.a3._id)]);
    assert.deepEqual(ids(await http.get('/api/branches?search=north', { as: w.ownerA })), [String(w.a2._id)]);
    assert.deepEqual(ids(await http.get('/api/branches?search=SOUTH', { as: w.ownerA })), [String(w.a3._id)]);
    assert.deepEqual(ids(await http.get('/api/branches?search=kanpur', { as: w.ownerA })), [String(w.a2._id)]);
    const desc = await http.get('/api/branches?sort=-name', { as: w.ownerA });
    assert.deepEqual(desc.body.data.branches.map((b) => b.name), ['A South', 'A Main', 'A North'].sort().reverse());
  });

  test('search is a literal string, not a regular expression', async () => {
    assert.deepEqual(ids(await http.get('/api/branches?search=.*', { as: w.ownerA })), []);
    assert.deepEqual(ids(await http.get('/api/branches?search=(a%2B)%2B%24', { as: w.ownerA })), []);
  });

  test('pagination', async () => {
    const p1 = await http.get('/api/branches?limit=2&page=1&sort=code', { as: w.ownerA });
    const p2 = await http.get('/api/branches?limit=2&page=2&sort=code', { as: w.ownerA });
    assert.equal(p1.body.data.branches.length, 2);
    assert.equal(p2.body.data.branches.length, 1);
    assert.deepEqual(p1.body.data.pagination, { total: 3, page: 1, limit: 2, pages: 2 });
    assert.equal(new Set([...ids(p1), ...ids(p2)]).size, 3);
  });

  test('malformed or hostile query values are rejected with 400', async () => {
    for (const q of ['status=deleted', 'sort=password', 'page=0', 'page=abc', 'limit=1000', 'limit=-1',
      'search[$ne]=x', 'status[$ne]=active', 'page[$gt]=0']) {
      const res = await http.get(`/api/branches?${q}`, { as: w.ownerA });
      assert.equal(res.status, 400, q);
      assert.equal(res.body.success, false);
    }
  });
});

describe('get', () => {
  test('returns the branch with the caller’s per-branch permissions and no internal fields', async () => {
    const res = await http.get(`/api/branches/${w.a1._id}`, { as: w.ownerA });
    assert.equal(res.status, 200);
    const b = res.body.data.branch;
    assert.equal(b.name, 'A Main');
    assert.equal(b.isHeadOffice, true);
    assert.ok(b.permissions.includes('branch.update'));
    for (const hidden of ['createdBy', 'updatedBy', '__v', 'instituteId', '_id']) {
      assert.ok(!(hidden in b), `${hidden} must not be serialized`);
    }
    const asTutor = (await http.get(`/api/branches/${w.a1._id}`, { as: w.tutorA1 })).body.data.branch;
    assert.deepEqual(asTutor.permissions, ['branch.read']);
  });

  test('cross-tenant, cross-branch and nonexistent ids are indistinguishable: all 404', async () => {
    const ghost = '64b64b64b64b64b64b64b64b';
    const probes = [
      http.get(`/api/branches/${w.b1._id}`, { as: w.ownerA }),       // other institute
      http.get(`/api/branches/${w.a2._id}`, { as: w.adminA1 }),      // same institute, other branch
      http.get(`/api/branches/${w.a2._id}`, { as: w.tutorA1 }),
      http.get(`/api/branches/${w.a1._id}`, { as: w.adminNoBranch }),
      http.get(`/api/branches/${ghost}`, { as: w.ownerA }),
    ];
    const results = await Promise.all(probes);
    for (const res of results) assert.equal(res.status, 404);
    assert.deepEqual(new Set(results.map((r) => r.body.message)), new Set(['Branch not found.']));
  });

  test('a malformed id is a 400, never a server error', async () => {
    for (const bad of ['123', 'not-an-id', '%24ne', '..%2F..%2Fetc', '0'.repeat(25)]) {
      const res = await http.get(`/api/branches/${bad}`, { as: w.ownerA });
      assert.equal(res.status, 400, bad);
    }
  });

  test('platform admin targets another institute explicitly; nobody else can', async () => {
    const asSuper = await http.get(`/api/branches/${w.b1._id}`, {
      as: w.superAdmin,
      headers: { 'X-Institute-Id': String(w.B._id) },
    });
    assert.equal(asSuper.status, 200);
    // without the header the platform admin is bound to their home institute
    assert.equal((await http.get(`/api/branches/${w.b1._id}`, { as: w.superAdmin })).status, 404);
    // a malformed header is rejected
    const bad = await http.get('/api/branches', { as: w.superAdmin, headers: { 'X-Institute-Id': 'nope' } });
    assert.equal(bad.status, 400);
    // an institute admin sending the header gets nothing extra
    const sneaky = await http.get(`/api/branches/${w.b1._id}`, {
      as: w.ownerA,
      headers: { 'X-Institute-Id': String(w.B._id) },
    });
    assert.equal(sneaky.status, 404);
  });
});

describe('create', () => {
  const body = (extra = {}) => ({ name: 'Lucknow Main Branch', code: 'lko01', ...extra });

  test('institute admin creates a branch; defaults, normalization and server-controlled fields', async () => {
    const res = await http.post('/api/branches', {
      as: w.ownerA,
      body: body({
        phone: '+91 98765-43210',
        email: '  Lko@Example.COM ',
        description: 'Flagship',
        address: { city: 'Lucknow', state: 'Uttar Pradesh', pincode: '226001' },
        contactPerson: { name: 'A. Verma', phone: '09123456780' },
      }),
    });
    assert.equal(res.status, 201, JSON.stringify(res.body));
    const b = res.body.data.branch;
    assert.equal(b.code, 'LKO01');
    assert.equal(b.slug, 'lucknow-main-branch');
    assert.equal(b.status, 'active');
    assert.equal(b.isHeadOffice, false); // institute A already has a head office
    assert.equal(b.phone, '9876543210');
    assert.equal(b.email, 'lko@example.com');
    assert.equal(b.contactPerson.phone, '9123456780');
    assert.equal(b.address.country, 'India');

    const stored = await Branch.findById(b.id).byTenant(w.A._id);
    assert.equal(String(stored.instituteId), String(w.A._id));
    assert.equal(String(stored.createdBy), String(w.ownerA._id));
  });

  test('the first branch of an institute becomes its head office', async () => {
    const empty = await createInstitute();
    await provisionSubscription(empty._id, w.basePlan);
    const owner = await createUser(empty._id, 'owner');
    const res = await http.post('/api/branches', { as: owner, body: body() });
    assert.equal(res.status, 201);
    assert.equal(res.body.data.branch.isHeadOffice, true);
    const second = await http.post('/api/branches', { as: owner, body: body({ code: 'LKO02', name: 'Second' }) });
    assert.equal(second.body.data.branch.isHeadOffice, false);
  });

  test('slug is generated uniquely when omitted', async () => {
    const first = await http.post('/api/branches', { as: w.ownerA, body: body({ code: 'S1' }) });
    const second = await http.post('/api/branches', { as: w.ownerA, body: body({ code: 'S2' }) });
    assert.equal(first.body.data.branch.slug, 'lucknow-main-branch');
    assert.equal(second.body.data.branch.slug, 'lucknow-main-branch-2');
  });

  test('duplicate code / slug inside the institute → 409 with the field named; across institutes → fine', async () => {
    const dupCode = await http.post('/api/branches', { as: w.ownerA, body: body({ code: 'main', name: 'Another' }) });
    assert.equal(dupCode.status, 409);
    assert.ok(dupCode.body.errors.code);

    const dupSlug = await http.post('/api/branches', { as: w.ownerA, body: body({ code: 'NEW', slug: 'a-main' }) });
    assert.equal(dupSlug.status, 409);
    assert.ok(dupSlug.body.errors.slug);

    // institute B already uses code MAIN and slug b-main; A may use MAIN-like values independently
    const other = await http.post('/api/branches', { as: w.ownerB, body: body({ code: 'NORTH', slug: 'a-north' }) });
    assert.equal(other.status, 201);

    // errors never leak ids or index names
    assert.ok(!JSON.stringify(dupCode.body).match(/idx_|instituteId|E11000|[a-f0-9]{24}/));
  });

  test('roles without branch.create are refused (403) and nothing is written', async () => {
    const before = await Branch.countDocuments({}).unscoped();
    for (const user of [w.adminA1, w.adminNoBranch, w.tutorA1, w.studentA1, w.parentA1]) {
      const res = await http.post('/api/branches', { as: user, body: body({ code: 'NOPE1' }) });
      assert.equal(res.status, 403);
    }
    assert.equal(await Branch.countDocuments({}).unscoped(), before);
  });

  test('mass assignment: protected / unknown fields are rejected, not silently dropped', async () => {
    const before = await Branch.countDocuments({}).unscoped();
    const attempts = {
      instituteId: String(w.B._id),
      createdBy: String(w.ownerB._id),
      updatedBy: String(w.ownerB._id),
      status: 'archived',
      isHeadOffice: true,
      role: 'SUPER_ADMIN',
      _id: '64b64b64b64b64b64b64b64b',
      settings: { language: 'hi' },
    };
    for (const [field, value] of Object.entries(attempts)) {
      const res = await http.post('/api/branches', { as: w.ownerA, body: body({ code: 'MASS1', [field]: value }) });
      assert.equal(res.status, 400, field);
      assert.equal(res.body.errors[field], 'This field is not allowed.', field);
    }
    assert.equal(await Branch.countDocuments({}).unscoped(), before);
  });

  test('a __proto__ / constructor key in the JSON body is rejected as an unknown field', async () => {
    const before = await Branch.countDocuments({}).unscoped();
    for (const key of ['__proto__', 'constructor', 'prototype']) {
      const res = await http.post('/api/branches', {
        as: w.ownerA,
        rawBody: `{"name":"Proto Test","code":"PROTO","${key}":{"admin":true}}`,
      });
      assert.equal(res.status, 400, key);
    }
    assert.equal(await Branch.countDocuments({}).unscoped(), before);
  });

  test('validation: every rule reports a per-field message', async () => {
    const cases = [
      [{ name: '' }, 'name'],
      [{ name: 'A' }, 'name'],
      [{ name: 'x'.repeat(201) }, 'name'],
      [{ name: undefined }, 'name'],
      [{ code: '' }, 'code'],
      [{ code: undefined }, 'code'],
      [{ code: 'has space' }, 'code'],
      [{ code: 'WAYTOOLONGCODE' }, 'code'],
      [{ code: '-X' }, 'code'],
      [{ slug: 'Bad Slug' }, 'slug'],
      [{ slug: 'x'.repeat(81) }, 'slug'],
      [{ phone: '12345' }, 'phone'],
      [{ phone: '5876543210' }, 'phone'],
      [{ email: 'nope' }, 'email'],
      [{ address: { pincode: '12345' } }, 'address.pincode'],
      [{ address: { pincode: 'abcdef' } }, 'address.pincode'],
      [{ contactPerson: { phone: '1' } }, 'contactPerson.phone'],
      [{ description: 'x'.repeat(1001) }, 'description'],
      [{ address: { line1: 'x'.repeat(201) } }, 'address.line1'],
      [{ address: { planet: 'Mars' } }, 'address.planet'],
    ];
    for (const [extra, field] of cases) {
      const res = await http.post('/api/branches', { as: w.ownerA, body: body({ code: 'VALID1', ...extra }) });
      assert.equal(res.status, 400, JSON.stringify(extra));
      assert.ok(res.body.errors[field], `expected error on ${field}: ${JSON.stringify(res.body)}`);
    }
  });

  test('non-object bodies and malformed JSON are 400', async () => {
    for (const payload of ['[]', '"string"', '123', 'null']) {
      const res = await http.post('/api/branches', { as: w.ownerA, rawBody: payload });
      assert.equal(res.status, 400, payload);
    }
    const bad = await http.post('/api/branches', { as: w.ownerA, rawBody: '{"name": ' });
    assert.equal(bad.status, 400);
    assert.equal(bad.body.message, 'Malformed JSON in request body.');
  });

  test('platform admin can create inside a named institute; the branch belongs to THAT institute', async () => {
    const res = await http.post('/api/branches', {
      as: w.superAdmin,
      body: body({ code: 'SUP1' }),
      headers: { 'X-Institute-Id': String(w.B._id) },
    });
    assert.equal(res.status, 201);
    const stored = await Branch.findById(res.body.data.branch.id).unscoped();
    assert.equal(String(stored.instituteId), String(w.B._id));
  });
});

describe('update', () => {
  test('institute admin updates a branch; unspecified fields are untouched', async () => {
    await Branch.updateOne({ _id: w.a2._id }, { $set: { phone: '9876543210', 'address.city': 'Kanpur' } }).unscoped();
    const res = await http.patch(`/api/branches/${w.a2._id}`, {
      as: w.ownerA,
      body: { name: 'A North (renamed)', description: 'New wing', address: { pincode: '208001' } },
    });
    assert.equal(res.status, 200, JSON.stringify(res.body));
    const b = res.body.data.branch;
    assert.equal(b.name, 'A North (renamed)');
    assert.equal(b.description, 'New wing');
    assert.equal(b.phone, '9876543210'); // untouched
    assert.equal(b.address.city, 'Kanpur'); // nested partial update merges, does not wipe siblings
    assert.equal(b.address.pincode, '208001');
    assert.equal(b.code, 'NORTH');
    const stored = await Branch.findById(w.a2._id).byTenant(w.A._id);
    assert.equal(String(stored.updatedBy), String(w.ownerA._id));
  });

  test('branch admin can update their own branch but not another one', async () => {
    const own = await http.patch(`/api/branches/${w.a1._id}`, { as: w.adminA1, body: { description: 'Updated by branch admin' } });
    assert.equal(own.status, 200);
    const other = await http.patch(`/api/branches/${w.a2._id}`, { as: w.adminA1, body: { description: 'sneaky' } });
    assert.equal(other.status, 404);
    assert.equal((await Branch.findById(w.a2._id).byTenant(w.A._id)).description, '');
  });

  test('tutor / student / parent cannot update, even their own branch', async () => {
    for (const user of [w.tutorA1, w.studentA1, w.parentA1]) {
      const res = await http.patch(`/api/branches/${w.a1._id}`, { as: user, body: { name: 'Hacked' } });
      assert.equal(res.status, 403);
    }
    assert.equal((await Branch.findById(w.a1._id).byTenant(w.A._id)).name, 'A Main');
  });

  test('cross-tenant update is a 404 and changes nothing', async () => {
    for (const user of [w.ownerA, w.adminA1]) {
      const res = await http.patch(`/api/branches/${w.b1._id}`, { as: user, body: { name: 'Hacked' } });
      assert.equal(res.status, 404);
    }
    assert.equal((await Branch.findById(w.b1._id).byTenant(w.B._id)).name, 'B Main');
  });

  test('status gate: suspended → branch admin refused, institute admin allowed; archived → nobody', async () => {
    await setStatus(w.a1, 'suspended');
    const blocked = await http.patch(`/api/branches/${w.a1._id}`, { as: w.adminA1, body: { description: 'x' } });
    assert.equal(blocked.status, 403);
    assert.equal(blocked.body.code, 'BRANCH_SUSPENDED');
    const allowed = await http.patch(`/api/branches/${w.a1._id}`, { as: w.ownerA, body: { description: 'by owner' } });
    assert.equal(allowed.status, 200);

    await setStatus(w.a1, 'archived');
    for (const user of [w.ownerA, w.superAdmin]) {
      const res = await http.patch(`/api/branches/${w.a1._id}`, {
        as: user,
        body: { description: 'x' },
        headers: user === w.superAdmin ? { 'X-Institute-Id': String(w.A._id) } : {},
      });
      assert.equal(res.status, 403);
      assert.equal(res.body.code, 'BRANCH_ARCHIVED');
    }
  });

  test('protected fields can never be changed through update', async () => {
    const attempts = {
      instituteId: String(w.B._id),
      createdBy: String(w.ownerB._id),
      status: 'archived',
      isHeadOffice: false,
      role: 'INSTITUTE_ADMIN',
      settings: { timezone: 'UTC' },
    };
    for (const [field, value] of Object.entries(attempts)) {
      const res = await http.patch(`/api/branches/${w.a2._id}`, { as: w.ownerA, body: { [field]: value } });
      assert.equal(res.status, 400, field);
    }
    const stored = await Branch.findById(w.a2._id).byTenant(w.A._id);
    assert.equal(String(stored.instituteId), String(w.A._id));
    assert.equal(stored.status, 'active');
    assert.equal(await Branch.findById(w.a2._id).byTenant(w.B._id), null);
  });

  test('an empty update is rejected', async () => {
    const res = await http.patch(`/api/branches/${w.a2._id}`, { as: w.ownerA, body: {} });
    assert.equal(res.status, 400);
  });

  test('duplicate code / slug on update → 409; re-submitting the same values is fine', async () => {
    const dupCode = await http.patch(`/api/branches/${w.a2._id}`, { as: w.ownerA, body: { code: 'main' } });
    assert.equal(dupCode.status, 409);
    assert.ok(dupCode.body.errors.code);
    const dupSlug = await http.patch(`/api/branches/${w.a2._id}`, { as: w.ownerA, body: { slug: 'a-main' } });
    assert.equal(dupSlug.status, 409);
    const same = await http.patch(`/api/branches/${w.a2._id}`, { as: w.ownerA, body: { code: 'north', slug: 'a-north' } });
    assert.equal(same.status, 200);
  });

  test('updates validate like creates', async () => {
    for (const bad of [{ name: 'A' }, { code: 'bad code' }, { phone: '1' }, { email: 'x' }, { address: { pincode: '1' } }]) {
      const res = await http.patch(`/api/branches/${w.a2._id}`, { as: w.ownerA, body: bad });
      assert.equal(res.status, 400, JSON.stringify(bad));
    }
  });
});

describe('response hygiene', () => {
  test('error responses carry no stack traces, query details or internals', async () => {
    const res = await http.get('/api/branches/not-an-id', { as: w.ownerA });
    assert.equal(res.status, 400);
    assert.ok(!('stack' in res.body));
    assert.ok(!/mongo|mongoose|cast|objectid/i.test(res.text), res.text);
  });

  test('an unexpected failure returns a generic message and leaks nothing', async (t) => {
    t.mock.method(Branch, 'findOne', () => {
      throw new Error('boom: connection string mongodb://secret@db/internal');
    });
    const res = await http.get(`/api/branches/${w.a1._id}`, { as: w.ownerA });
    assert.equal(res.status, 500);
    assert.equal(res.body.message, 'Something went wrong. Please try again.');
    assert.ok(!/boom|secret|mongodb/i.test(res.text));
  });

  test('legacy documents with malformed nested data still serialize', async () => {
    const orphan = await createBranch(w.A._id, { status: 'active' });
    await Branch.collection.updateOne({ _id: orphan._id }, { $set: { contactPerson: 'corrupt' } });
    const res = await http.get(`/api/branches/${orphan._id}`, { as: w.ownerA });
    assert.equal(res.status, 200);
    assert.equal(res.body.data.branch.contactPerson.name, '');
  });
});
