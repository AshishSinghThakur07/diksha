// Module 06 / Sprint 06 — branch membership & admin foundation.

const { test, before, after, beforeEach, describe } = require('node:test');
const assert = require('node:assert/strict');
const db = require('../helpers/db');
const api = require('../helpers/api');
const { build } = require('../helpers/world');
const { Branch, Membership, User, createUser, createMembership } = require('../helpers/factories');

let http;
let w;

before(async () => {
  await db.connect();
  await db.syncIndexes(Branch, Membership);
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

const members = (branch, as, extra) => http.get(`/api/branches/${branch._id}/members`, { as, ...extra });
const candidates = (branch, as, q = '') => http.get(`/api/branches/${branch._id}/member-candidates${q}`, { as });
const assign = (branch, as, body, extra) => http.post(`/api/branches/${branch._id}/members`, { as, body, ...extra });
const remove = (branch, userId, as, extra) =>
  http.delete(`/api/branches/${branch._id}/members/${userId}`, { as, ...extra });
const idsOf = (res, key = 'members') => res.body.data[key].map((m) => m.userId).sort();
const sorted = (...users) => users.map((u) => String(u._id)).sort();
const membershipsOf = (user) => Membership.find({ userId: user._id }).unscoped().lean();

describe('listing members', () => {
  test('institute admin sees everyone attached to the branch', async () => {
    const res = await members(w.a1, w.ownerA);
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.deepEqual(idsOf(res), sorted(w.adminA1, w.tutorA1, w.studentA1, w.parentA1));
    const admin = res.body.data.members.find((m) => m.userId === String(w.adminA1._id));
    assert.deepEqual(Object.keys(admin).sort(), ['email', 'fullName', 'role', 'since', 'userId']);
    assert.equal(admin.role, 'BRANCH_ADMIN');
  });

  test('a branch admin sees the members of their own branch only', async () => {
    assert.equal((await members(w.a1, w.adminA1)).status, 200);
    assert.equal((await members(w.a2, w.adminA1)).status, 404);
    assert.equal((await members(w.a1, w.adminNoBranch)).status, 404);
  });

  test('tutor / student / parent cannot list members; anonymous gets 401', async () => {
    for (const user of [w.tutorA1, w.studentA1, w.parentA1]) assert.equal((await members(w.a1, user)).status, 403);
    assert.equal((await members(w.a1, null)).status, 401);
  });

  test('another institute cannot see the branch’s members (404)', async () => {
    assert.equal((await members(w.a1, w.ownerB)).status, 404);
    assert.equal((await members(w.a1, w.adminB1)).status, 404);
    assert.equal((await members(w.b1, w.ownerA)).status, 404);
  });

  test('inactive memberships, mismatching roles and deactivated users are not listed', async () => {
    await Membership.updateOne({ userId: w.tutorA1._id }, { $set: { status: 'suspended' } }).unscoped();
    await Membership.updateOne({ userId: w.studentA1._id }, { $set: { role: 'BRANCH_ADMIN' } }).unscoped(); // tampered
    await User.updateOne({ _id: w.parentA1._id }, { $set: { status: 'inactive' } });
    assert.deepEqual(idsOf(await members(w.a1, w.ownerA)), sorted(w.adminA1));
  });
});

describe('assigning a branch administrator', () => {
  test('institute admin attaches an existing branch-admin user; the user gains access to exactly that branch', async () => {
    assert.equal((await http.get(`/api/branches/${w.a2._id}`, { as: w.adminNoBranch })).status, 404);

    const res = await assign(w.a2, w.ownerA, { userId: String(w.adminNoBranch._id) });
    assert.equal(res.status, 201, JSON.stringify(res.body));
    assert.equal(res.body.data.member.role, 'BRANCH_ADMIN');

    const [m] = await membershipsOf(w.adminNoBranch);
    assert.equal(m.role, 'BRANCH_ADMIN');
    assert.equal(String(m.instituteId), String(w.A._id));
    assert.deepEqual(m.branchIds.map(String), [String(w.a2._id)]);
    assert.equal(m.status, 'active');

    assert.equal((await http.get(`/api/branches/${w.a2._id}`, { as: w.adminNoBranch })).status, 200);
    const edit = await http.patch(`/api/branches/${w.a2._id}`, { as: w.adminNoBranch, body: { description: 'mine now' } });
    assert.equal(edit.status, 200);
    // …and nothing else
    assert.equal((await http.get(`/api/branches/${w.a3._id}`, { as: w.adminNoBranch })).status, 404);
    assert.equal((await http.get(`/api/branches/${w.a1._id}`, { as: w.adminNoBranch })).status, 404);
    assert.deepEqual(
      (await http.get('/api/branches', { as: w.adminNoBranch })).body.data.branches.map((b) => b.id),
      [String(w.a2._id)]
    );
  });

  test('a user can administer several branches; assigning twice is idempotent', async () => {
    assert.equal((await assign(w.a2, w.ownerA, { userId: String(w.adminA1._id) })).status, 201);
    assert.equal((await assign(w.a3, w.ownerA, { userId: String(w.adminA1._id) })).status, 201);
    const again = await assign(w.a3, w.ownerA, { userId: String(w.adminA1._id) });
    assert.equal(again.status, 200);
    assert.equal(again.body.message, 'Already a member of this branch.');

    const ms = await membershipsOf(w.adminA1);
    assert.equal(ms.length, 1); // one membership document per (user, institute, role)
    assert.deepEqual(ms[0].branchIds.map(String).sort(), [w.a1, w.a2, w.a3].map((b) => String(b._id)).sort());
  });

  test('two simultaneous assignments of the same user create one membership, one grant', async () => {
    const body = { userId: String(w.adminNoBranch._id) };
    const results = await Promise.all([assign(w.a2, w.ownerA, body), assign(w.a2, w.ownerA, body), assign(w.a2, w.ownerA, body)]);
    assert.ok(results.every((r) => r.status === 200 || r.status === 201), JSON.stringify(results.map((r) => r.status)));
    const ms = await membershipsOf(w.adminNoBranch);
    assert.equal(ms.length, 1);
    assert.equal(ms[0].branchIds.length, 1);
  });

  test('tutors can be assigned too', async () => {
    const res = await assign(w.a2, w.ownerA, { userId: String(w.tutorA1._id) });
    assert.equal(res.status, 201);
    assert.equal(res.body.data.member.role, 'TUTOR');
  });

  test('only institute / platform admins may assign: branch admins and everyone else get 403', async () => {
    for (const user of [w.adminA1, w.adminA2, w.adminNoBranch, w.tutorA1, w.studentA1, w.parentA1]) {
      const res = await assign(w.a1, user, { userId: String(w.adminNoBranch._id) });
      assert.equal(res.status, 403, user.role);
    }
    assert.equal((await assign(w.a1, null, { userId: String(w.adminNoBranch._id) })).status, 401);
    assert.equal((await membershipsOf(w.adminNoBranch)).length, 0);
  });

  test('platform admin assigns inside a named institute', async () => {
    const res = await assign(w.b2, w.superAdmin, { userId: String(w.adminB1._id) }, { headers: { 'X-Institute-Id': String(w.B._id) } });
    assert.equal(res.status, 201);
  });
});

describe('assignment cannot be abused', () => {
  test('a user of another institute cannot be attached: 404 and no membership is created', async () => {
    const res = await assign(w.a2, w.ownerA, { userId: String(w.adminB1._id) });
    assert.equal(res.status, 404);
    assert.equal(res.body.message, 'User not found.');
    const bMembership = (await membershipsOf(w.adminB1))[0];
    assert.deepEqual(bMembership.branchIds.map(String), [String(w.b1._id)]);
  });

  test('a branch of another institute cannot be targeted (404)', async () => {
    assert.equal((await assign(w.b2, w.ownerA, { userId: String(w.adminA1._id) })).status, 404);
    assert.equal((await assign(w.b2, w.ownerA, { userId: String(w.adminB1._id) })).status, 404);
  });

  test('roles are derived from the user, never from the request: escalation attempts are rejected', async () => {
    for (const extra of [{ role: 'INSTITUTE_ADMIN' }, { role: 'SUPER_ADMIN' }, { instituteId: String(w.B._id) },
      { branchIds: [String(w.a1._id)] }, { status: 'active' }]) {
      const res = await assign(w.a2, w.ownerA, { userId: String(w.adminNoBranch._id), ...extra });
      assert.equal(res.status, 400, JSON.stringify(extra));
    }
    assert.equal((await membershipsOf(w.adminNoBranch)).length, 0);
  });

  test('roles that are not assignable are refused with a clear reason', async () => {
    for (const user of [w.studentA1, w.parentA1, w.ownerA]) {
      const res = await assign(w.a2, w.ownerA, { userId: String(user._id) });
      assert.equal(res.status, 409, user.role);
      assert.equal(res.body.code, 'ROLE_NOT_ASSIGNABLE');
    }
    const platformUser = await assign(w.a2, w.ownerA, { userId: String(w.superAdmin._id) });
    assert.equal(platformUser.status, 404); // lives in another institute
  });

  test('inactive users and inactive memberships cannot be attached', async () => {
    await User.updateOne({ _id: w.adminNoBranch._id }, { $set: { status: 'inactive' } });
    const res = await assign(w.a2, w.ownerA, { userId: String(w.adminNoBranch._id) });
    assert.equal(res.status, 409);
    assert.equal(res.body.code, 'USER_INACTIVE');

    await Membership.updateOne({ userId: w.adminA1._id }, { $set: { status: 'suspended' } }).unscoped();
    const res2 = await assign(w.a2, w.ownerA, { userId: String(w.adminA1._id) });
    assert.equal(res2.status, 409);
    assert.equal(res2.body.code, 'MEMBERSHIP_INACTIVE');
    const [m] = await membershipsOf(w.adminA1);
    assert.deepEqual(m.branchIds.map(String), [String(w.a1._id)]); // untouched
  });

  test('malformed or missing userId is a 400', async () => {
    for (const body of [{}, { userId: 'nope' }, { userId: 123 }, { userId: { $ne: null } }, { userId: [String(w.adminA1._id)] }]) {
      const res = await assign(w.a2, w.ownerA, body);
      assert.equal(res.status, 400, JSON.stringify(body));
    }
    assert.equal((await assign(w.a2, w.ownerA, { userId: '64b64b64b64b64b64b64b64b' })).status, 404);
  });

  test('status gate: archived branches take no membership changes; suspended ones accept them from institute admins', async () => {
    await Branch.updateOne({ _id: w.a2._id }, { $set: { status: 'archived' } }).unscoped();
    const blocked = await assign(w.a2, w.ownerA, { userId: String(w.adminNoBranch._id) });
    assert.equal(blocked.status, 403);
    assert.equal(blocked.body.code, 'BRANCH_ARCHIVED');

    await Branch.updateOne({ _id: w.a3._id }, { $set: { status: 'suspended' } }).unscoped();
    assert.equal((await assign(w.a3, w.ownerA, { userId: String(w.adminNoBranch._id) })).status, 201);
  });

  test('a tampered membership (role differs from the user’s own role) grants nothing', async () => {
    // a student row that claims BRANCH_ADMIN on a2
    await Membership.create({ userId: w.studentA1._id, instituteId: w.A._id, role: 'BRANCH_ADMIN', branchIds: [w.a2._id], status: 'active' });
    assert.equal((await http.get(`/api/branches/${w.a2._id}`, { as: w.studentA1 })).status, 404);
    const patch = await http.patch(`/api/branches/${w.a2._id}`, { as: w.studentA1, body: { name: 'pwned' } });
    assert.equal(patch.status, 403);
    // …and a membership naming another institute grants nothing either
    await assert.rejects(Membership.create({ userId: w.adminNoBranch._id, instituteId: w.B._id, role: 'BRANCH_ADMIN', branchIds: [w.a2._id, w.b1._id], status: 'active' }), { code: '23503' });
    assert.equal((await http.get(`/api/branches/${w.a2._id}`, { as: w.adminNoBranch })).status, 404);
    assert.equal((await http.get(`/api/branches/${w.b1._id}`, { as: w.adminNoBranch })).status, 404);
  });
});

describe('removing a member', () => {
  test('institute admin removes a member; the user immediately loses access', async () => {
    assert.equal((await http.get(`/api/branches/${w.a1._id}`, { as: w.tutorA1 })).status, 200);
    const res = await remove(w.a1, w.tutorA1._id, w.ownerA);
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.equal((await http.get(`/api/branches/${w.a1._id}`, { as: w.tutorA1 })).status, 404);
    assert.ok(!idsOf(await members(w.a1, w.ownerA)).includes(String(w.tutorA1._id)));
    // the institute membership itself remains (only the branch grant is gone)
    const [m] = await membershipsOf(w.tutorA1);
    assert.deepEqual(m.branchIds, []);
    assert.equal(m.status, 'active');
  });

  test('removing someone who is not a member is a 404; a malformed id a 400', async () => {
    assert.equal((await remove(w.a2, w.tutorA1._id, w.ownerA)).status, 404);
    assert.equal((await remove(w.a2, 'nope', w.ownerA)).status, 400);
    assert.equal((await remove(w.a2, '64b64b64b64b64b64b64b64b', w.ownerA)).status, 404);
  });

  test('only institute / platform admins may remove', async () => {
    for (const user of [w.adminA1, w.tutorA1, w.studentA1, w.parentA1, w.adminA2]) {
      const res = await remove(w.a1, w.tutorA1._id, user);
      assert.equal(res.status, 403, user.role);
    }
    assert.equal((await remove(w.a1, w.tutorA1._id, null)).status, 401);
    assert.equal((await http.get(`/api/branches/${w.a1._id}`, { as: w.tutorA1 })).status, 200);
  });

  test('another institute’s admin cannot remove members, and the other institute’s grants are never touched', async () => {
    assert.equal((await remove(w.a1, w.tutorA1._id, w.ownerB)).status, 404);
    assert.equal((await remove(w.b1, w.adminB1._id, w.ownerA)).status, 404);
    // ownerA naming B's member on A's branch: not a member of that branch → 404, B's data untouched
    assert.equal((await remove(w.a1, w.adminB1._id, w.ownerA)).status, 404);
    const [m] = await membershipsOf(w.adminB1);
    assert.deepEqual(m.branchIds.map(String), [String(w.b1._id)]);
  });

  test('removal is blocked on archived branches', async () => {
    await Branch.updateOne({ _id: w.a1._id }, { $set: { status: 'archived' } }).unscoped();
    const res = await remove(w.a1, w.tutorA1._id, w.ownerA);
    assert.equal(res.status, 403);
    assert.equal(res.body.code, 'BRANCH_ARCHIVED');
  });
});

describe('member candidates', () => {
  test('lists assignable, active, not-yet-attached users of the same institute only', async () => {
    const res = await candidates(w.a2, w.ownerA);
    assert.equal(res.status, 200);
    assert.deepEqual(idsOf(res, 'candidates'), sorted(w.adminA1, w.adminNoBranch, w.tutorA1));
    for (const c of res.body.data.candidates) assert.deepEqual(Object.keys(c).sort(), ['email', 'fullName', 'role', 'since', 'userId']);
  });

  test('search is literal and scoped; students, owners and other institutes never appear', async () => {
    const other = await createUser(w.B._id, 'teacher', { fullName: 'Zed Outsider' });
    await createMembership(other._id, w.B._id, 'TUTOR', [w.b1._id]);
    const hit = await candidates(w.a2, w.ownerA, '?search=zed');
    assert.deepEqual(idsOf(hit, 'candidates'), []);
    const literal = await candidates(w.a2, w.ownerA, '?search=.*');
    assert.deepEqual(idsOf(literal, 'candidates'), []);
    const byName = await candidates(w.a2, w.ownerA, `?search=${encodeURIComponent(w.adminNoBranch.fullName)}`);
    assert.deepEqual(idsOf(byName, 'candidates'), sorted(w.adminNoBranch));
  });

  test('requires branch.manage_members', async () => {
    for (const user of [w.adminA1, w.adminA2, w.tutorA1, w.studentA1, w.parentA1]) {
      assert.equal((await candidates(w.a1, user)).status, 403, user.role);
    }
    assert.equal((await candidates(w.b1, w.ownerA)).status, 404);
    assert.equal((await candidates(w.a1, null)).status, 401);
  });
});

describe('access to the member endpoints after changes', () => {
  test('a suspended membership removes all branch access', async () => {
    await Membership.updateOne({ userId: w.adminA1._id }, { $set: { status: 'suspended' } }).unscoped();
    assert.equal((await http.get(`/api/branches/${w.a1._id}`, { as: w.adminA1 })).status, 404);
    assert.deepEqual((await http.get('/api/branches', { as: w.adminA1 })).body.data.branches, []);
  });
});
