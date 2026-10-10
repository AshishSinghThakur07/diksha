// tests/integration/auth.session.test.js
// Login / me / profile: the response shape (role, instituteId, profile-backed fields) and the
// profile update that used to be silently dropped because the fields were written to the wrong path.

const { describe, it, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');

const db = require('../helpers/db');
const { startApp, authCookie } = require('../helpers/api-client');
const { src } = require('../helpers/server');

const User = src('models/User');
const Institute = src('models/Institute');

let app;
let call;
let institute;
let owner;
let teacher;

const PASSWORD = 'Diksha@123';

describe('login / me / profile', () => {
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
    institute = await Institute.create({ name: 'Bright Future Academy', slug: 'bright-future-academy' });
    // One real password (login tests); the rest authenticate with a signed cookie.
    owner = await User.create({
      instituteId: institute._id,
      role: 'owner',
      fullName: 'Asha Owner',
      email: 'asha@example.test',
      password: PASSWORD,
      profile: { preferredLanguage: 'hi', avatarUrl: 'https://cdn.example.test/asha.png' },
    });
    teacher = await User.create({
      instituteId: institute._id,
      role: 'teacher',
      fullName: 'Tara Teacher',
      email: 'tara@example.test',
    });
  });

  describe('POST /api/auth/login', () => {
    it('returns role, instituteId and the profile-backed language and avatar', async () => {
      const res = await call('POST', '/api/auth/login', { body: { email: 'ASHA@example.test', password: PASSWORD } });

      assert.equal(res.status, 200);
      const { user } = res.body.data;
      assert.equal(user.id, String(owner._id));
      assert.equal(user.role, 'owner');
      assert.equal(user.instituteId, String(institute._id));
      assert.equal(user.preferredLanguage, 'hi');
      assert.equal(user.avatarUrl, 'https://cdn.example.test/asha.png');
      assert.equal(user.fullName, 'Asha Owner');
      assert.equal(user.email, 'asha@example.test');
      assert.ok(res.cookie.startsWith('token='));
      assert.ok(!/password/i.test(JSON.stringify(res.body)));
    });

    it('falls back to "en" and an empty avatar for a user with no profile data', async () => {
      const bare = await User.collection.insertOne({
        instituteId: institute._id,
        role: 'student',
        fullName: 'Legacy Student',
        email: 'legacy@example.test',
        status: 'active',
        // no `profile` sub-document at all (pre-profile data)
      });
      const res = await call('GET', '/api/auth/me', { cookie: authCookie({ _id: bare.insertedId }) });
      assert.equal(res.status, 200);
      assert.equal(res.body.data.user.preferredLanguage, 'en');
      assert.equal(res.body.data.user.avatarUrl, '');
    });

    it('rejects a wrong password and an unknown email with the same generic message', async () => {
      const wrongPassword = await call('POST', '/api/auth/login', { body: { email: 'asha@example.test', password: 'nope-nope' } });
      const unknown = await call('POST', '/api/auth/login', { body: { email: 'ghost@example.test', password: PASSWORD } });

      assert.equal(wrongPassword.status, 401);
      assert.equal(unknown.status, 401);
      assert.equal(wrongPassword.body.message, unknown.body.message);
      assert.equal(wrongPassword.cookie, '');
    });

    it('rejects non-string credentials with 400, not a server error', async () => {
      const res = await call('POST', '/api/auth/login', { body: { email: { $ne: null }, password: { $ne: null } } });
      assert.equal(res.status, 400);
    });

    it('does not log in a deactivated account', async () => {
      await User.updateOne({ _id: owner._id }, { $set: { status: 'inactive' } });
      const res = await call('POST', '/api/auth/login', { body: { email: 'asha@example.test', password: PASSWORD } });
      assert.equal(res.status, 401);
      assert.equal(res.cookie, '');
    });
  });

  describe('GET /api/auth/me', () => {
    it('requires authentication', async () => {
      assert.equal((await call('GET', '/api/auth/me')).status, 401);
      assert.equal((await call('GET', '/api/auth/me', { cookie: 'token=garbage' })).status, 401);
    });

    it('returns the same shape as login, with the stored role and institute', async () => {
      const res = await call('GET', '/api/auth/me', { cookie: authCookie(teacher) });

      assert.equal(res.status, 200);
      const { user } = res.body.data;
      assert.equal(user.role, 'teacher');
      assert.equal(user.instituteId, String(institute._id));
      assert.equal(user.preferredLanguage, 'en');
      assert.equal(user.avatarUrl, '');
    });

    it('accepts a Bearer token as well as the cookie', async () => {
      const token = authCookie(owner).slice('token='.length);
      const res = await call('GET', '/api/auth/me', { token });
      assert.equal(res.status, 200);
      assert.equal(res.body.data.user.id, String(owner._id));
    });
  });

  describe('PUT /api/account/profile', () => {
    it('persists preferredLanguage and avatarUrl under profile and returns them', async () => {
      const res = await call('PUT', '/api/account/profile', {
        cookie: authCookie(teacher),
        body: { preferredLanguage: 'hi', avatarUrl: ' https://cdn.example.test/tara.png ', fullName: 'Tara T.' },
      });

      assert.equal(res.status, 200);
      assert.equal(res.body.data.user.preferredLanguage, 'hi');
      assert.equal(res.body.data.user.avatarUrl, 'https://cdn.example.test/tara.png');
      assert.equal(res.body.data.user.fullName, 'Tara T.');

      // The bug being guarded against: these used to be dropped on the floor.
      const stored = await User.findById(teacher._id);
      assert.equal(stored.profile.preferredLanguage, 'hi');
      assert.equal(stored.profile.avatarUrl, 'https://cdn.example.test/tara.png');

      const me = await call('GET', '/api/auth/me', { cookie: authCookie(teacher) });
      assert.equal(me.body.data.user.preferredLanguage, 'hi');
    });

    it('updates one profile field without wiping its siblings', async () => {
      await call('PUT', '/api/account/profile', { cookie: authCookie(owner), body: { preferredLanguage: 'en' } });

      const stored = await User.findById(owner._id);
      assert.equal(stored.profile.preferredLanguage, 'en');
      assert.equal(stored.profile.avatarUrl, 'https://cdn.example.test/asha.png', 'avatar untouched');
    });

    it('rejects an unsupported language and non-string values', async () => {
      const cookie = authCookie(teacher);
      assert.equal((await call('PUT', '/api/account/profile', { cookie, body: { preferredLanguage: 'fr' } })).status, 400);
      assert.equal((await call('PUT', '/api/account/profile', { cookie, body: { fullName: { $set: 1 } } })).status, 400);
      assert.equal((await call('PUT', '/api/account/profile', { cookie, body: {} })).status, 400);
    });

    it('cannot be used to change role, institute, status or email (mass assignment)', async () => {
      const otherInstitute = await Institute.create({ name: 'Other Institute', slug: 'other-institute' });

      const res = await call('PUT', '/api/account/profile', {
        cookie: authCookie(teacher),
        body: {
          fullName: 'Still Tara',
          role: 'owner',
          instituteId: String(otherInstitute._id),
          status: 'suspended',
          email: 'attacker@example.test',
          isEmailVerified: true,
        },
      });

      assert.equal(res.status, 200);
      const stored = await User.findById(teacher._id);
      assert.equal(stored.fullName, 'Still Tara');
      assert.equal(stored.role, 'teacher');
      assert.equal(String(stored.instituteId), String(institute._id));
      assert.equal(stored.status, 'active');
      assert.equal(stored.email, 'tara@example.test');
      assert.equal(stored.isEmailVerified, false);
    });
  });
});
