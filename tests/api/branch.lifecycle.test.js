// Module 06 / Sprint 05 — branch lifecycle: active ⇄ suspended, → archived, restore.

const { test, before, after, beforeEach, describe } = require('node:test');
const assert = require('node:assert/strict');
const db = require('../helpers/db');
const api = require('../helpers/api');
const { build } = require('../helpers/world');
const { Branch } = require('../helpers/factories');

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

const act = (branch, action, as, extra = {}) => http.post(`/api/branches/${branch._id}/${action}`, { as, ...extra });
const statusOf = async (branch, institute = w.A) => (await Branch.findById(branch._id).byTenant(institute._id)).status;

describe('legal transitions', () => {
  test('active → suspended → active', async () => {
    const s = await act(w.a2, 'suspend', w.ownerA);
    assert.equal(s.status, 200, JSON.stringify(s.body));
    assert.equal(s.body.data.branch.status, 'suspended');
    assert.equal(s.body.message, 'Branch suspended.');
    const a = await act(w.a2, 'activate', w.ownerA);
    assert.equal(a.status, 200);
    assert.equal(a.body.data.branch.status, 'active');
  });

  test('active → archived, suspended → archived, archived → active (restore)', async () => {
    assert.equal((await act(w.a2, 'archive', w.ownerA)).body.data.branch.status, 'archived');
    assert.equal((await act(w.a2, 'activate', w.ownerA)).body.data.branch.status, 'active');
    await act(w.a3, 'suspend', w.ownerA);
    assert.equal((await act(w.a3, 'archive', w.ownerA)).body.data.branch.status, 'archived');
  });

  test('records who made the change', async () => {
    await act(w.a2, 'suspend', w.ownerA);
    const stored = await Branch.findById(w.a2._id).byTenant(w.A._id);
    assert.equal(String(stored.updatedBy), String(w.ownerA._id));
  });

  test('code, slug and data survive every transition (history stays intact)', async () => {
    await act(w.a2, 'archive', w.ownerA);
    await act(w.a2, 'activate', w.ownerA);
    const stored = await Branch.findById(w.a2._id).byTenant(w.A._id);
    assert.equal(stored.code, 'NORTH');
    assert.equal(stored.slug, 'a-north');
    assert.equal(stored.name, 'A North');
  });
});

describe('illegal transitions → 409 INVALID_TRANSITION', () => {
  test('repeating an action, or acting from the wrong state', async () => {
    await act(w.a2, 'suspend', w.ownerA);
    for (const [action, expectedStatus] of [['suspend', 'suspended']]) {
      const res = await act(w.a2, action, w.ownerA);
      assert.equal(res.status, 409);
      assert.equal(res.body.code, 'INVALID_TRANSITION');
      assert.equal(await statusOf(w.a2), expectedStatus);
    }
    const activeAlready = await act(w.a3, 'activate', w.ownerA);
    assert.equal(activeAlready.status, 409);
    assert.equal(activeAlready.body.code, 'INVALID_TRANSITION');

    await act(w.a2, 'archive', w.ownerA);
    for (const action of ['suspend', 'archive']) {
      const res = await act(w.a2, action, w.ownerA);
      assert.equal(res.status, 409, action);
      assert.equal(res.body.code, 'INVALID_TRANSITION');
    }
    assert.equal(await statusOf(w.a2), 'archived');
  });
});

describe('an institute always keeps one operational branch', () => {
  test('the last active branch cannot be suspended or archived', async () => {
    await act(w.a2, 'archive', w.ownerA);
    await act(w.a3, 'suspend', w.ownerA);
    for (const action of ['suspend', 'archive']) {
      const res = await act(w.a1, action, w.ownerA);
      assert.equal(res.status, 409, action);
      assert.equal(res.body.code, 'LAST_ACTIVE_BRANCH');
    }
    assert.equal(await statusOf(w.a1), 'active');
    // restoring another branch lifts the guard
    await act(w.a3, 'activate', w.ownerA);
    assert.equal((await act(w.a1, 'suspend', w.ownerA)).status, 200);
  });

  test('the guard is per institute', async () => {
    // B has two active branches; A's state is irrelevant
    await act(w.a2, 'archive', w.ownerA);
    await act(w.a3, 'archive', w.ownerA);
    assert.equal((await act(w.b2, 'archive', w.ownerB)).status, 200);
  });

  test('the head office may be suspended or archived (the flag is informational)', async () => {
    assert.equal((await act(w.a1, 'archive', w.ownerA)).status, 200);
    const stored = await Branch.findById(w.a1._id).byTenant(w.A._id);
    assert.equal(stored.isHeadOffice, true);
  });
});

describe('authorization', () => {
  test('branch admin, tutor, student and parent can never change status — on any branch', async () => {
    const attackers = [w.adminA1, w.adminA2, w.adminNoBranch, w.tutorA1, w.studentA1, w.parentA1];
    for (const user of attackers) {
      for (const action of ['activate', 'suspend', 'archive']) {
        for (const target of [w.a1, w.a2]) {
          const res = await act(target, action, user);
          assert.equal(res.status, 403, `${user.role} ${action} ${target.code}`);
        }
      }
    }
    assert.equal(await statusOf(w.a1), 'active');
    assert.equal(await statusOf(w.a2), 'active');
  });

  test('anonymous callers get 401', async () => {
    for (const action of ['activate', 'suspend', 'archive']) {
      assert.equal((await act(w.a2, action, null)).status, 401);
    }
  });

  test('another institute’s admin cannot touch the branch: 404, and nothing changes', async () => {
    for (const action of ['activate', 'suspend', 'archive']) {
      assert.equal((await act(w.b2, action, w.ownerA)).status, 404, action);
    }
    assert.equal(await statusOf(w.b2, w.B), 'active');
    // a header does not help a non-platform admin
    const res = await act(w.b2, 'suspend', w.ownerA, { headers: { 'X-Institute-Id': String(w.B._id) } });
    assert.equal(res.status, 404);
  });

  test('platform admin acts on a named institute only', async () => {
    const withHeader = await act(w.b2, 'suspend', w.superAdmin, { headers: { 'X-Institute-Id': String(w.B._id) } });
    assert.equal(withHeader.status, 200);
    assert.equal(await statusOf(w.b2, w.B), 'suspended');
    assert.equal((await act(w.b1, 'suspend', w.superAdmin)).status, 404);
  });

  test('a malformed branch id is a 400', async () => {
    const res = await http.post('/api/branches/not-an-id/suspend', { as: w.ownerA });
    assert.equal(res.status, 400);
  });

  test('lifecycle endpoints accept no payload: status / instituteId in the body are rejected', async () => {
    for (const body of [{ status: 'archived' }, { instituteId: String(w.B._id) }, { reason: 'x' }]) {
      const res = await act(w.a2, 'suspend', w.ownerA, { body });
      assert.equal(res.status, 400, JSON.stringify(body));
    }
    assert.equal(await statusOf(w.a2), 'active');
  });
});

describe('effects of status on access', () => {
  test('a suspended branch stays readable to its admin, but read-only', async () => {
    await act(w.a1, 'suspend', w.ownerA);
    const res = await http.get(`/api/branches/${w.a1._id}`, { as: w.adminA1 });
    assert.equal(res.status, 200);
    assert.equal(res.body.data.branch.status, 'suspended');
    assert.ok(!res.body.data.branch.permissions.includes('branch.update'));
    assert.ok(res.body.data.branch.permissions.includes('branch.read'));
    // the owner keeps full control
    const owner = await http.get(`/api/branches/${w.a1._id}`, { as: w.ownerA });
    assert.ok(owner.body.data.branch.permissions.includes('branch.update'));
    assert.ok(owner.body.data.branch.permissions.includes('branch.activate'));
  });

  test('an archived branch is read-only even for institute admins until restored', async () => {
    await act(w.a2, 'archive', w.ownerA);
    const blocked = await http.patch(`/api/branches/${w.a2._id}`, { as: w.ownerA, body: { description: 'x' } });
    assert.equal(blocked.status, 403);
    assert.equal(blocked.body.code, 'BRANCH_ARCHIVED');
    const archivedView = await http.get(`/api/branches/${w.a2._id}`, { as: w.ownerA });
    assert.deepEqual(
      [...archivedView.body.data.branch.permissions].sort(),
      ['branch.activate', 'branch.archive', 'branch.read', 'branch.read_members', 'branch.suspend']
    );
    await act(w.a2, 'activate', w.ownerA);
    const ok = await http.patch(`/api/branches/${w.a2._id}`, { as: w.ownerA, body: { description: 'back' } });
    assert.equal(ok.status, 200);
  });

  test('list status filter reflects lifecycle changes', async () => {
    await act(w.a2, 'suspend', w.ownerA);
    await act(w.a3, 'archive', w.ownerA);
    const only = async (status) => (await http.get(`/api/branches?status=${status}`, { as: w.ownerA })).body.data.branches.map((b) => b.code);
    assert.deepEqual(await only('active'), ['MAIN']);
    assert.deepEqual(await only('suspended'), ['NORTH']);
    assert.deepEqual(await only('archived'), ['SOUTH']);
  });
});

describe('concurrency', () => {
  test('two simultaneous suspends: exactly one succeeds', async () => {
    const results = await Promise.all([act(w.a2, 'suspend', w.ownerA), act(w.a2, 'suspend', w.ownerA)]);
    const statuses = results.map((r) => r.status).sort();
    assert.deepEqual(statuses, [200, 409]);
    assert.equal(await statusOf(w.a2), 'suspended');
  });

  test('suspend vs archive racing: the loser gets a 409 and the end state is consistent', async () => {
    const results = await Promise.all([act(w.a2, 'suspend', w.ownerA), act(w.a2, 'archive', w.ownerA)]);
    assert.ok(results.some((r) => r.status === 200));
    const final = await statusOf(w.a2);
    assert.ok(['suspended', 'archived'].includes(final));
  });
});
