// Module 06 / Sprint 09 — exhaustive authorization matrix.
//
// Every role x every branch endpoint x every kind of target is checked against an ORACLE that is written
// from the documented rules (docs/modules/module-06/AUTHORIZATION.md), not from the implementation:
//
//   anonymous                              -> 401
//   role does not hold the permission      -> 403   (decided before any resource is looked up)
//   target outside tenant / branch scope   -> 404   (indistinguishable from "does not exist")
//   otherwise                              -> allowed (2xx)
//
// A gap in any layer (route guard, service, scope filter, tenant guard) shows up as a mismatch here.

const { test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const db = require('../helpers/db');
const api = require('../helpers/api');
const { build } = require('../helpers/world');
const { Branch, Membership } = require('../helpers/factories');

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

const GHOST = { _id: '64b64b64b64b64b64b64b64b' };

// permission needed at ROLE level, per endpoint
const PERM = {
  read: 'branch.read',
  update: 'branch.update',
  settings: 'branch.manage_settings',
  suspend: 'branch.suspend',
  archive: 'branch.archive',
  activate: 'branch.activate',
  readMembers: 'branch.read_members',
  manageMembers: 'branch.manage_members',
};

const ROLE_PERMS = {
  anonymous: [],
  superAdmin: Object.values(PERM),
  ownerA: Object.values(PERM),
  ownerB: Object.values(PERM),
  adminA1: [PERM.read, PERM.update, PERM.settings, PERM.readMembers],
  adminA2: [PERM.read, PERM.update, PERM.settings, PERM.readMembers],
  adminNoBranch: [PERM.read, PERM.update, PERM.settings, PERM.readMembers],
  tutorA1: [PERM.read],
  studentA1: [PERM.read],
  parentA1: [PERM.read],
};

// Which branches each role can see (tenant + branch scope). Platform admin without X-Institute-Id is bound to
// its home institute (which has no branches).
const VISIBLE = {
  superAdmin: () => [],
  ownerA: () => [w.a1, w.a2, w.a3],
  ownerB: () => [w.b1, w.b2],
  adminA1: () => [w.a1],
  adminA2: () => [w.a2],
  adminNoBranch: () => [],
  tutorA1: () => [w.a1],
  studentA1: () => [w.a1],
  parentA1: () => [w.a1],
};

const setStatus = (b, status) => Branch.updateOne({ _id: b._id }, { $set: { status } }).unscoped();
const reset = (b) => setStatus(b, 'active');

// A user that belongs to the same institute as the target branch (membership flows through institute membership)
const userFor = (b) => (String(b.instituteId) === String(w.B._id) ? w.adminB1 : w.adminNoBranch);
// An existing member to remove: tutorA1 / adminB1 (re-attached to the target first so the probe is meaningful)
const memberFor = (b) => (String(b.instituteId) === String(w.B._id) ? w.adminB1 : w.tutorA1);
const attachMember = async (b) => {
  if (b._id === GHOST._id) return;
  await Membership.updateOne({ userId: memberFor(b)._id }, { $addToSet: { branchIds: b._id } }).unscoped();
};

const ENDPOINTS = [
  { name: 'GET    /:id',                perm: PERM.read,          call: (b, as) => http.get(`/api/branches/${b._id}`, { as }) },
  { name: 'PATCH  /:id',                perm: PERM.update,        call: (b, as) => http.patch(`/api/branches/${b._id}`, { as, body: { description: 'matrix' } }) },
  { name: 'GET    /:id/settings',       perm: PERM.read,          call: (b, as) => http.get(`/api/branches/${b._id}/settings`, { as }) },
  { name: 'PATCH  /:id/settings',       perm: PERM.settings,      call: (b, as) => http.patch(`/api/branches/${b._id}/settings`, { as, body: { timezone: 'UTC' } }) },
  { name: 'POST   /:id/suspend',        perm: PERM.suspend,       call: (b, as) => http.post(`/api/branches/${b._id}/suspend`, { as }), after: (b) => reset(b) },
  { name: 'POST   /:id/archive',        perm: PERM.archive,       call: (b, as) => http.post(`/api/branches/${b._id}/archive`, { as }), after: (b) => reset(b) },
  { name: 'POST   /:id/activate',       perm: PERM.activate,      before: (b) => (b._id === GHOST._id ? null : setStatus(b, 'suspended')), call: (b, as) => http.post(`/api/branches/${b._id}/activate`, { as }), after: (b) => reset(b) },
  { name: 'GET    /:id/members',        perm: PERM.readMembers,   call: (b, as) => http.get(`/api/branches/${b._id}/members`, { as }) },
  { name: 'GET    /:id/member-candidates', perm: PERM.manageMembers, call: (b, as) => http.get(`/api/branches/${b._id}/member-candidates`, { as }) },
  { name: 'POST   /:id/members',        perm: PERM.manageMembers, call: (b, as) => http.post(`/api/branches/${b._id}/members`, { as, body: { userId: String(userFor(b)._id) } }), after: () => Membership.deleteMany({ userId: w.adminNoBranch._id }).unscoped() },
  { name: 'DELETE /:id/members/:user',  perm: PERM.manageMembers, before: attachMember, call: (b, as) => http.delete(`/api/branches/${b._id}/members/${memberFor(b)._id}`, { as }) },
];

const oracle = (roleName, endpoint, target) => {
  if (roleName === 'anonymous') return 401;
  if (!ROLE_PERMS[roleName].includes(endpoint.perm)) return 403;
  const visible = VISIBLE[roleName]().some((b) => String(b._id) === String(target._id));
  return visible ? 'allowed' : 404;
};

const ROLES = () => ({
  anonymous: null,
  superAdmin: w.superAdmin,
  ownerA: w.ownerA,
  ownerB: w.ownerB,
  adminA1: w.adminA1,
  adminA2: w.adminA2,
  adminNoBranch: w.adminNoBranch,
  tutorA1: w.tutorA1,
  studentA1: w.studentA1,
  parentA1: w.parentA1,
});

const TARGETS = () => ({ 'own branch (a1)': w.a1, 'sibling branch (a2)': w.a2, 'other tenant (b1)': w.b1, 'nonexistent id': GHOST });

for (const endpoint of ENDPOINTS) {
  test(`${endpoint.name}: every role x every target matches the documented rules`, async () => {
    const mismatches = [];
    let checked = 0;

    for (const [roleName, user] of Object.entries(ROLES())) {
      for (const [targetName, target] of Object.entries(TARGETS())) {
        // lifecycle/members calls mutate: put the world back so each probe is independent
        for (const b of [w.a1, w.a2, w.a3, w.b1, w.b2]) await reset(b);
        if (endpoint.before) await endpoint.before(target);

        const expected = oracle(roleName, endpoint, target);
        const res = await endpoint.call(target, user);
        checked += 1;

        const ok = expected === 'allowed' ? res.status >= 200 && res.status < 300 : res.status === expected;
        if (!ok) mismatches.push(`${roleName} -> ${targetName}: expected ${expected}, got ${res.status} ${res.body && res.body.message}`);

        // denied responses must never carry data
        if (expected !== 'allowed') {
          assert.ok(!(res.body && res.body.data), `${roleName} -> ${targetName}: a denied response carried data`);
        }
        if (endpoint.after) await endpoint.after(target._id === GHOST._id ? w.a1 : target);
      }
    }

    assert.equal(checked, 40);
    assert.deepEqual(mismatches, [], `\n${mismatches.join('\n')}`);
  });
}

test('denied requests change nothing in the database', async () => {
  const snapshot = async () => JSON.stringify({
    branches: await Branch.find({}).unscoped().sort({ _id: 1 }).lean(),
    memberships: await Membership.find({}).unscoped().sort({ _id: 1 }).lean(),
  });
  const before = await snapshot();

  const attackers = [null, w.adminA2, w.adminNoBranch, w.tutorA1, w.studentA1, w.parentA1, w.ownerB, w.adminB1];
  for (const user of attackers) {
    await http.patch(`/api/branches/${w.a1._id}`, { as: user, body: { name: 'pwned' } });
    await http.patch(`/api/branches/${w.a1._id}/settings`, { as: user, body: { timezone: 'UTC' } });
    await http.post(`/api/branches/${w.a1._id}/archive`, { as: user });
    await http.post(`/api/branches/${w.a1._id}/suspend`, { as: user });
    await http.post(`/api/branches/${w.a1._id}/members`, { as: user, body: { userId: String(w.adminNoBranch._id) } });
    await http.delete(`/api/branches/${w.a1._id}/members/${w.tutorA1._id}`, { as: user });
    if (user !== w.ownerB) await http.post('/api/branches', { as: user, body: { name: 'Evil', code: 'EVIL' } }); // ownerB may create in B
  }
  assert.equal(await snapshot(), before);
});

test('no response, for any role, ever serializes internal or ownership fields', async () => {
  const forbidden = ['createdBy', 'updatedBy', '__v', 'password', 'passwordResetToken'];
  const found = [];
  const scan = (value, where) => {
    if (Array.isArray(value)) return value.forEach((v, i) => scan(v, `${where}[${i}]`));
    if (value && typeof value === 'object') {
      for (const [k, v] of Object.entries(value)) {
        if (forbidden.includes(k) || (k === 'instituteId' && where !== 'data.institute')) found.push(`${where}.${k}`);
        scan(v, `${where}.${k}`);
      }
    }
  };
  for (const [roleName, user] of Object.entries(ROLES())) {
    if (!user) continue;
    const headers = roleName === 'superAdmin' ? { 'X-Institute-Id': String(w.A._id) } : {};
    const responses = [
      await http.get('/api/branches', { as: user, headers }),
      await http.get('/api/branches/context', { as: user, headers }),
      await http.get(`/api/branches/${w.a1._id}`, { as: user, headers }),
      await http.get(`/api/branches/${w.a1._id}/settings`, { as: user, headers }),
      await http.get(`/api/branches/${w.a1._id}/members`, { as: user, headers }),
    ];
    responses.forEach((r, i) => scan(r.body, `${roleName}#${i}`));
  }
  assert.deepEqual(found, []);
});
