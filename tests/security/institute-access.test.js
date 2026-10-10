// tests/security/institute-access.test.js
// /api/institutes must not be a back door around tenant isolation. Once signup works, ANY visitor can
// obtain a login, so being authenticated must not be enough to read, change or archive someone
// else's institute (previously: any logged-in user could do all of it to any institute).

const { describe, it, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');

const db = require('../helpers/db');
const { startApp, authCookie } = require('../helpers/api-client');
const { src } = require('../helpers/server');

const User = src('models/User');
const Institute = src('models/Institute');

let app;
let call;
let instA;
let instB;
let ownerA;
let teacherA;
let ownerB;
let platformAdmin;

const reload = (id) => Institute.findById(id);

describe('institute access control', () => {
  before(async () => {
    await db.connect();
    await db.syncIndexes(User, Institute);
    app = await startApp();
    call = app.client;
  });

  after(async () => {
    await app.close();
    await db.disconnect();
  });

  beforeEach(async () => {
    await db.clear();
    instA = await Institute.create({
      name: 'Alpha Academy',
      slug: 'alpha-academy',
      subscriptionPlan: 'basic',
      settings: { language: 'en', maxBranches: 3, maxStudents: 800 },
      contact: { phone: '9876543210', email: 'hello@alpha.example.test' },
    });
    instB = await Institute.create({ name: 'Beta Institute', slug: 'beta-institute' });

    const member = (instituteId, role, name) => ({
      instituteId,
      role,
      fullName: name,
      email: `${name.toLowerCase().replace(/\s/g, '.')}@example.test`,
      status: 'active',
    });
    ownerA = await User.create(member(instA._id, 'owner', 'Alpha Owner'));
    teacherA = await User.create(member(instA._id, 'teacher', 'Alpha Teacher'));
    ownerB = await User.create(member(instB._id, 'owner', 'Beta Owner'));

    // 'super_admin' is the platform role from docs/security/authorization.md. The User schema does not
    // enumerate it on this branch yet, so the fixture bypasses schema validation on purpose.
    const inserted = await User.collection.insertOne(member(instA._id, 'super_admin', 'Platform Admin'));
    platformAdmin = { _id: inserted.insertedId };
  });

  describe('unauthenticated', () => {
    it('is rejected on every route', async () => {
      const id = String(instA._id);
      const calls = [
        call('GET', '/api/institutes'),
        call('POST', '/api/institutes', { body: { name: 'X Academy', slug: 'x-academy' } }),
        call('GET', `/api/institutes/${id}`),
        call('PUT', `/api/institutes/${id}`, { body: { name: 'Hijacked' } }),
        call('DELETE', `/api/institutes/${id}`),
      ];
      for (const res of await Promise.all(calls)) assert.equal(res.status, 401);
    });
  });

  describe('listing and creating institutes (platform administrators only)', () => {
    it('refuses to list institutes to an owner or a teacher', async () => {
      for (const user of [ownerA, teacherA]) {
        const res = await call('GET', '/api/institutes', { cookie: authCookie(user) });
        assert.equal(res.status, 403);
        assert.equal(res.body.data, undefined, 'no institute data leaks in the error');
      }
    });

    it('refuses to create an institute for an owner or a teacher, and creates nothing', async () => {
      for (const user of [ownerA, teacherA]) {
        const res = await call('POST', '/api/institutes', {
          cookie: authCookie(user),
          body: { name: 'Rogue Academy', slug: 'rogue-academy' },
        });
        assert.equal(res.status, 403);
      }
      assert.equal(await Institute.countDocuments({ slug: 'rogue-academy' }), 0);
    });

    it('lets a platform administrator list and create', async () => {
      const cookie = authCookie(platformAdmin);

      const list = await call('GET', '/api/institutes', { cookie });
      assert.equal(list.status, 200);
      assert.equal(list.body.data.total, 2);

      const created = await call('POST', '/api/institutes', {
        cookie,
        body: { name: 'Gamma Coaching', slug: 'gamma-coaching' },
      });
      assert.equal(created.status, 201);
      assert.equal(created.body.data.institute.slug, 'gamma-coaching');
    });
  });

  describe('reading an institute', () => {
    it('lets any member read their own institute', async () => {
      for (const user of [ownerA, teacherA]) {
        const res = await call('GET', `/api/institutes/${instA._id}`, { cookie: authCookie(user) });
        assert.equal(res.status, 200);
        assert.equal(res.body.data.institute.slug, 'alpha-academy');
      }
    });

    it('answers 404 — not 403 — for another tenant’s institute, so existence is not revealed', async () => {
      const foreign = await call('GET', `/api/institutes/${instB._id}`, { cookie: authCookie(ownerA) });
      const missing = await call('GET', `/api/institutes/${new (db.mongoose.Types.ObjectId)()}`, { cookie: authCookie(ownerA) });

      assert.equal(foreign.status, 404);
      assert.equal(missing.status, 404);
      assert.deepEqual(foreign.body, missing.body, 'indistinguishable from an institute that does not exist');
    });

    it('rejects a malformed id with 400', async () => {
      const res = await call('GET', '/api/institutes/not-an-id', { cookie: authCookie(ownerA) });
      assert.equal(res.status, 400);
    });

    it('lets a platform administrator read any institute', async () => {
      const res = await call('GET', `/api/institutes/${instB._id}`, { cookie: authCookie(platformAdmin) });
      assert.equal(res.status, 200);
    });
  });

  describe('updating an institute', () => {
    it('lets the owner edit their own institute profile', async () => {
      const res = await call('PUT', `/api/institutes/${instA._id}`, {
        cookie: authCookie(ownerA),
        body: { name: 'Alpha Academy Delhi', contact: { website: 'https://alpha.example.test' } },
      });

      assert.equal(res.status, 200);
      const stored = await reload(instA._id);
      assert.equal(stored.name, 'Alpha Academy Delhi');
      assert.equal(stored.contact.website, 'https://alpha.example.test');
      assert.equal(String(stored.updatedBy), String(ownerA._id));
    });

    it('merges nested sections instead of replacing them, so siblings and plan limits survive', async () => {
      const res = await call('PUT', `/api/institutes/${instA._id}`, {
        cookie: authCookie(ownerA),
        body: { settings: { language: 'hi' }, contact: { website: 'https://alpha.example.test' } },
      });

      assert.equal(res.status, 200);
      const stored = await reload(instA._id);
      assert.equal(stored.settings.language, 'hi');
      assert.equal(stored.settings.maxBranches, 3, 'limit not reset to the default');
      assert.equal(stored.settings.maxStudents, 800, 'limit not reset to the default');
      assert.equal(stored.contact.phone, '9876543210', 'sibling contact field kept');
      assert.equal(stored.contact.email, 'hello@alpha.example.test');
    });

    it('refuses an owner who tries to change status, plan or plan limits, and changes nothing', async () => {
      const attempts = [
        { status: 'suspended' },
        { subscriptionPlan: 'enterprise' },
        { settings: { maxStudents: 1000000 } },
        { settings: { maxBranches: 999 } },
        { name: 'Sneaky Rename', subscriptionPlan: 'enterprise' },
      ];
      for (const body of attempts) {
        const res = await call('PUT', `/api/institutes/${instA._id}`, { cookie: authCookie(ownerA), body });
        assert.equal(res.status, 400, JSON.stringify(body));
      }

      const stored = await reload(instA._id);
      assert.equal(stored.name, 'Alpha Academy', 'a rejected request applies none of its fields');
      assert.equal(stored.status, 'active');
      assert.equal(stored.subscriptionPlan, 'basic');
      assert.equal(stored.settings.maxStudents, 800);
      assert.equal(stored.settings.maxBranches, 3);
    });

    it('rejects nested sections that are not plain objects or carry operator-like keys', async () => {
      for (const body of [{ settings: 'x' }, { settings: [1] }, { settings: null }, { contact: { '$set': 1 } }, { address: { 'a.b': 1 } }]) {
        const res = await call('PUT', `/api/institutes/${instA._id}`, { cookie: authCookie(ownerA), body });
        assert.equal(res.status, 400, JSON.stringify(body));
      }
    });

    it('refuses a teacher in the same institute (403) and another tenant’s owner (404)', async () => {
      const asTeacher = await call('PUT', `/api/institutes/${instA._id}`, {
        cookie: authCookie(teacherA),
        body: { name: 'Teacher Was Here' },
      });
      const asForeignOwner = await call('PUT', `/api/institutes/${instA._id}`, {
        cookie: authCookie(ownerB),
        body: { name: 'Beta Was Here' },
      });

      assert.equal(asTeacher.status, 403);
      assert.equal(asForeignOwner.status, 404);
      assert.equal((await reload(instA._id)).name, 'Alpha Academy');
    });

    it('lets a platform administrator change status and plan', async () => {
      const res = await call('PUT', `/api/institutes/${instA._id}`, {
        cookie: authCookie(platformAdmin),
        body: { subscriptionPlan: 'enterprise', status: 'suspended', settings: { maxStudents: 5000 } },
      });

      assert.equal(res.status, 200);
      const stored = await reload(instA._id);
      assert.equal(stored.subscriptionPlan, 'enterprise');
      assert.equal(stored.status, 'suspended');
      assert.equal(stored.settings.maxStudents, 5000);
      assert.equal(stored.settings.maxBranches, 3, 'untouched sibling');
    });
  });

  describe('archiving an institute', () => {
    it('lets the owner archive their own institute', async () => {
      const res = await call('DELETE', `/api/institutes/${instA._id}`, { cookie: authCookie(ownerA) });
      assert.equal(res.status, 200);
      assert.equal((await reload(instA._id)).status, 'archived');
    });

    it('does not let a teacher archive their institute, nor an owner archive another tenant’s', async () => {
      const asTeacher = await call('DELETE', `/api/institutes/${instA._id}`, { cookie: authCookie(teacherA) });
      const asForeignOwner = await call('DELETE', `/api/institutes/${instA._id}`, { cookie: authCookie(ownerB) });

      assert.equal(asTeacher.status, 403);
      assert.equal(asForeignOwner.status, 404);
      assert.equal((await reload(instA._id)).status, 'active');
      assert.equal((await reload(instB._id)).status, 'active');
    });
  });

  describe('end to end: a stranger who signs up cannot touch other tenants', () => {
    it('a freshly onboarded owner can manage only their own institute', async () => {
      const signup = await call('POST', '/api/auth/signup', {
        body: {
          instituteName: 'Stranger Academy',
          fullName: 'Mallory Stranger',
          email: 'mallory@example.test',
          password: 'Diksha@123',
        },
      });
      assert.equal(signup.status, 201);
      const cookie = signup.cookie;
      const ownId = signup.body.data.institute.id;

      // Everything they could previously do to ANY institute is now refused for the others…
      assert.equal((await call('GET', '/api/institutes', { cookie })).status, 403);
      assert.equal((await call('GET', `/api/institutes/${instA._id}`, { cookie })).status, 404);
      assert.equal((await call('PUT', `/api/institutes/${instA._id}`, { cookie, body: { name: 'Pwned' } })).status, 404);
      assert.equal((await call('DELETE', `/api/institutes/${instA._id}`, { cookie })).status, 404);
      assert.equal((await reload(instA._id)).name, 'Alpha Academy');
      assert.equal((await reload(instA._id)).status, 'active');

      // …while their own institute works.
      assert.equal((await call('GET', `/api/institutes/${ownId}`, { cookie })).status, 200);
      assert.equal((await call('PUT', `/api/institutes/${ownId}`, { cookie, body: { legalName: 'Stranger Academy Pvt Ltd' } })).status, 200);
    });
  });
});
