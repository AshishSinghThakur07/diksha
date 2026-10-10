// tests/integration/auth.signup.test.js
// POST /api/auth/signup — institute onboarding: a new institute and its owner are created together.
//
// Covers: happy path + response shape, server-decided role/tenant (never from the client),
// validation without side effects, slug allocation, rollback on failure, and the same-email race.

const { describe, it, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');

const db = require('../helpers/db');
const { startApp } = require('../helpers/api-client');
const { src } = require('../helpers/server');

const User = src('models/User');
const Institute = src('models/Institute');

let app;
let call;
let counter = 0;

const signupBody = (overrides = {}) => {
  counter += 1;
  return {
    instituteName: `Bright Future Academy ${counter}`,
    fullName: 'Rahul Sharma',
    email: `owner${counter}@example.test`,
    password: 'Diksha@123',
    ...overrides,
  };
};

const signup = (overrides) => call('POST', '/api/auth/signup', { body: signupBody(overrides) });

describe('POST /api/auth/signup — institute onboarding', () => {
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
  });

  describe('happy path', () => {
    it('creates an active trial institute and its owner, and signs the owner in', async () => {
      const res = await signup({ instituteName: 'Bright Future Academy', email: 'Rahul@Example.TEST ' });

      assert.equal(res.status, 201);
      assert.equal(res.body.success, true);

      const institute = await Institute.findById(res.body.data.institute.id);
      assert.ok(institute, 'institute was persisted');
      assert.equal(institute.name, 'Bright Future Academy');
      assert.equal(institute.slug, 'bright-future-academy');
      assert.equal(institute.status, 'active');
      assert.equal(institute.subscriptionPlan, 'trial');

      const user = await User.findById(res.body.data.user.id).select('+password');
      assert.ok(user, 'owner was persisted');
      assert.equal(user.role, 'owner');
      assert.equal(String(user.instituteId), String(institute._id));
      assert.equal(user.email, 'rahul@example.test', 'email is trimmed and lower-cased');
      assert.equal(user.status, 'active');
      assert.equal(user.isEmailVerified, false);
      assert.match(user.password, /^\$2[aby]\$/, 'password is stored as a bcrypt hash');
      assert.notEqual(user.password, 'Diksha@123');

      assert.equal(String(institute.createdBy), String(user._id), 'institute is attributed to its owner');

      assert.ok(res.cookie.startsWith('token='), 'auth cookie is set');
      assert.ok(
        res.setCookie.find((c) => c.startsWith('token=')).toLowerCase().includes('httponly'),
        'auth cookie is httpOnly'
      );
    });

    it('returns role, instituteId, preferredLanguage and avatarUrl, and never the password', async () => {
      const res = await signup({ phone: '9876543210', preferredLanguage: 'hi' });
      assert.equal(res.status, 201);

      const { user, institute } = res.body.data;
      assert.equal(user.role, 'owner');
      assert.equal(user.instituteId, institute.id);
      assert.equal(user.preferredLanguage, 'hi');
      assert.equal(user.avatarUrl, '');
      assert.equal(user.phone, '9876543210');
      assert.equal(user.isEmailVerified, false);
      assert.ok(user.createdAt);
      assert.deepEqual(Object.keys(institute).sort(), ['id', 'name', 'slug', 'status', 'subscriptionPlan']);

      const serialized = JSON.stringify(res.body);
      assert.ok(!/password/i.test(serialized), 'no password field anywhere in the response');
      assert.ok(!/passwordReset/i.test(serialized), 'no reset-token field in the response');
    });

    it('stores preferredLanguage under profile (not as an unknown top-level field)', async () => {
      const res = await signup({ preferredLanguage: 'hi' });
      const raw = await User.collection.findOne({ _id: new (db.mongoose.Types.ObjectId)(res.body.data.user.id) });
      assert.equal(raw.profile.preferredLanguage, 'hi');
      assert.equal(raw.preferredLanguage, undefined);
      assert.equal(raw.avatarUrl, undefined);
    });

    it('defaults the language to English', async () => {
      const res = await signup();
      assert.equal(res.body.data.user.preferredLanguage, 'en');
    });

    it('the cookie it sets works for /api/auth/me and /api/account/profile with the same shape', async () => {
      const created = await signup({ preferredLanguage: 'hi' });
      const me = await call('GET', '/api/auth/me', { cookie: created.cookie });
      const profile = await call('GET', '/api/account/profile', { cookie: created.cookie });

      assert.equal(me.status, 200);
      assert.equal(me.body.data.user.role, 'owner');
      assert.equal(me.body.data.user.instituteId, created.body.data.institute.id);
      assert.equal(me.body.data.user.preferredLanguage, 'hi');
      assert.equal(me.body.data.user.avatarUrl, '');
      assert.deepEqual(profile.body.data.user, me.body.data.user);
    });

    it('lets the new owner log in with the password they chose', async () => {
      const body = signupBody();
      await call('POST', '/api/auth/signup', { body });

      const login = await call('POST', '/api/auth/login', {
        body: { email: body.email.toUpperCase(), password: body.password },
      });
      assert.equal(login.status, 200);
      assert.equal(login.body.data.user.role, 'owner');
      assert.ok(login.body.data.user.instituteId);
      assert.equal(login.body.data.user.preferredLanguage, 'en');
      assert.equal(login.body.data.user.avatarUrl, '');
    });
  });

  describe('identity is decided by the server', () => {
    it('rejects a client-supplied role', async () => {
      for (const role of ['owner', 'admin', 'super_admin', 'INSTITUTE_ADMIN']) {
        const res = await signup({ role });
        assert.equal(res.status, 400, `role=${role}`);
      }
      assert.equal(await User.countDocuments({}), 0);
      assert.equal(await Institute.countDocuments({}), 0);
    });

    it('rejects a client-supplied instituteId: nobody can join an existing institute', async () => {
      const victim = await signup();
      const before = await User.countDocuments({ instituteId: victim.body.data.institute.id });

      const res = await signup({ instituteId: victim.body.data.institute.id });

      assert.equal(res.status, 400);
      assert.equal(await User.countDocuments({ instituteId: victim.body.data.institute.id }), before);
      assert.equal(await Institute.countDocuments({}), 1, 'no extra institute was created either');
    });

    it('ignores every other privileged field and never lets the client pick plan, status or flags', async () => {
      const res = await signup({
        status: 'suspended',
        isEmailVerified: true,
        isPhoneVerified: true,
        subscriptionPlan: 'enterprise',
        parentId: '64b7f0f0f0f0f0f0f0f0f0f0',
        createdBy: '64b7f0f0f0f0f0f0f0f0f0f0',
        institute: { status: 'suspended', subscriptionPlan: 'enterprise' },
      });
      assert.equal(res.status, 201);

      const user = await User.findById(res.body.data.user.id);
      assert.equal(user.status, 'active');
      assert.equal(user.isEmailVerified, false);
      assert.equal(user.isPhoneVerified, false);
      assert.equal(user.parentId, null);
      assert.equal(String(user.createdBy), String(user._id));

      const institute = await Institute.findById(res.body.data.institute.id);
      assert.equal(institute.subscriptionPlan, 'trial');
      assert.equal(institute.status, 'active');
    });
  });

  describe('validation (no side effects on failure)', () => {
    const expectNothingCreated = async () => {
      assert.equal(await User.countDocuments({}), 0, 'no user');
      assert.equal(await Institute.countDocuments({}), 0, 'no institute');
    };

    it('requires institute name, full name, email and password', async () => {
      for (const field of ['instituteName', 'fullName', 'email', 'password']) {
        const body = signupBody();
        delete body[field];
        const res = await call('POST', '/api/auth/signup', { body });
        assert.equal(res.status, 400, `missing ${field}`);
      }
      await expectNothingCreated();
    });

    it('treats blank (whitespace-only) required fields as missing', async () => {
      const res = await signup({ instituteName: '   ' });
      assert.equal(res.status, 400);
      await expectNothingCreated();
    });

    it('rejects non-string input with 400 instead of crashing', async () => {
      const bad = [
        { email: { $ne: null } },
        { password: ['Diksha@123'] },
        { fullName: 42 },
        { instituteName: { $gt: '' } },
        { phone: 9876543210 },
        { preferredLanguage: { $ne: 'en' } },
      ];
      for (const overrides of bad) {
        const res = await signup(overrides);
        assert.equal(res.status, 400, JSON.stringify(overrides));
      }
      await expectNothingCreated();
    });

    it('rejects a short password', async () => {
      const res = await signup({ password: 'short' });
      assert.equal(res.status, 400);
      await expectNothingCreated();
    });

    it('rejects an unsupported language', async () => {
      const res = await signup({ preferredLanguage: 'fr' });
      assert.equal(res.status, 400);
      await expectNothingCreated();
    });

    it('reports field-level errors under the REQUEST field names and creates nothing', async () => {
      const res = await signup({
        instituteName: 'X', // too short
        fullName: 'Y', // too short
        email: 'not-an-email',
        phone: '12345', // not a valid Indian mobile number
      });

      assert.equal(res.status, 400);
      assert.ok(res.body.errors.instituteName, 'instituteName (not "name")');
      assert.ok(res.body.errors.fullName);
      assert.ok(res.body.errors.email);
      assert.ok(res.body.errors.phone);
      assert.equal(res.body.errors.name, undefined);
      await expectNothingCreated();
    });

    it('does not leave an institute behind when only the owner is invalid', async () => {
      const res = await signup({ phone: 'abc' });
      assert.equal(res.status, 400);
      assert.equal(await Institute.countDocuments({}), 0);
    });
  });

  describe('email uniqueness', () => {
    it('rejects an email that already has an account, in any institute, case-insensitively', async () => {
      const first = signupBody({ email: 'owner@example.test' });
      assert.equal((await call('POST', '/api/auth/signup', { body: first })).status, 201);

      const dup = await signup({ email: 'OWNER@example.test' });

      assert.equal(dup.status, 409);
      assert.equal(await User.countDocuments({}), 1);
      assert.equal(await Institute.countDocuments({}), 1, 'the second institute was not created');
    });

    it('backs out completely when a racing signup took the email between the check and the write', async (t) => {
      const existing = await signup({ email: 'race@example.test' });
      assert.equal(existing.status, 201);

      // Simulate the race window: the up-front duplicate check does not see the other account yet.
      t.mock.method(User, 'exists', async () => null);
      const res = await signup({ email: 'race@example.test' });

      assert.equal(res.status, 409);
      assert.equal(await User.countDocuments({ email: 'race@example.test' }), 1, 'only the first account remains');
      assert.equal(await Institute.countDocuments({}), 1, 'the loser’s institute was rolled back');
    });
  });

  describe('institute slug', () => {
    it('gives two institutes with the same name distinct slugs', async () => {
      const a = await signup({ instituteName: 'Success Point Institute' });
      const b = await signup({ instituteName: 'Success Point Institute' });
      assert.equal(a.status, 201);
      assert.equal(b.status, 201);

      assert.equal(a.body.data.institute.slug, 'success-point-institute');
      assert.notEqual(b.body.data.institute.slug, a.body.data.institute.slug);
      assert.match(b.body.data.institute.slug, /^success-point-institute-[a-f0-9]{6}$/);
    });

    it('handles names with no latin characters (e.g. Hindi)', async () => {
      const a = await signup({ instituteName: 'दीक्षा कोचिंग' });
      const b = await signup({ instituteName: 'भविष्य अकादमी' });
      assert.equal(a.status, 201);
      assert.equal(b.status, 201);
      assert.match(a.body.data.institute.slug, /^institute(-[a-f0-9]{6})?$/);
      assert.notEqual(a.body.data.institute.slug, b.body.data.institute.slug);
      assert.equal(a.body.data.institute.name, 'दीक्षा कोचिंग');
    });

    it('produces a valid slug from punctuation, accents and mixed case', async () => {
      const res = await signup({ instituteName: "  Père's  Coaching -- Centre!! (Delhi)  " });
      assert.equal(res.status, 201);
      assert.equal(res.body.data.institute.slug, 'peres-coaching-centre-delhi');
    });
  });

  describe('failure handling', () => {
    it('rolls the institute back if the owner cannot be saved', async (t) => {
      t.mock.method(User.prototype, 'save', async () => {
        throw new Error('simulated database failure');
      });

      const res = await signup();

      assert.equal(res.status, 500);
      assert.equal(await Institute.countDocuments({}), 0, 'no orphaned institute');
      assert.equal(await User.countDocuments({}), 0);
      assert.equal(res.cookie, '', 'no session is issued for a failed signup');
    });

    it('still fails cleanly, and logs the owner-less institute, if the rollback itself fails', async (t) => {
      t.mock.method(User.prototype, 'save', async () => {
        throw new Error('simulated database failure');
      });
      t.mock.method(Institute, 'deleteOne', async () => {
        throw new Error('rollback failed');
      });
      const logged = t.mock.method(console, 'error', () => {});

      const res = await signup();

      assert.equal(res.status, 500);
      // The error handler hides internals of unexpected failures, so neither error text reaches the client…
      assert.ok(!/simulated database failure|rollback failed/i.test(JSON.stringify(res.body)));
      // …but the failed rollback is logged with the institute that is now owner-less, so it can be cleaned up.
      const rollbackLog = logged.mock.calls.map((c) => c.arguments.join(' ')).find((l) => l.includes('Rollback failed'));
      assert.ok(rollbackLog, 'the failed rollback was logged');
      assert.match(rollbackLog, /owner-less institute [a-f0-9]{24}/);
    });

    it('survives a malformed JSON body with a client error, not a crash', async () => {
      const res = await fetch(`${app.baseUrl}/api/auth/signup`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: '{ not json',
      });
      assert.equal(res.status, 400);
    });
  });
});
