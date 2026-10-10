// tests/integration/auth.password-reset.test.js
// forgot-password / reset-password: the token is stored as a SHA-256 digest, the user is found by an
// indexed lookup on that digest (no loading every pending user and bcrypt-comparing), and a token
// works exactly once.

const { describe, it, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('crypto');

const db = require('../helpers/db');
const { startApp } = require('../helpers/api-client');
const { src, serverRequire } = require('../helpers/server');

const User = src('models/User');
const Institute = src('models/Institute');
const bcrypt = serverRequire('bcryptjs');

let app;
let call;
let institute;
let user;

const OLD_PASSWORD = 'OldPassw0rd!';
const NEW_PASSWORD = 'NewPassw0rd!';

const sha256 = (value) => crypto.createHash('sha256').update(value).digest('hex');

/** Run forgot-password and capture the raw token the server would have emailed (dev log). */
const requestResetToken = async (t, email = 'asha@example.test') => {
  const logs = [];
  t.mock.method(console, 'log', (...args) => logs.push(args.join(' ')));
  const previous = process.env.NODE_ENV;
  process.env.NODE_ENV = 'development';
  try {
    const res = await call('POST', '/api/auth/forgot-password', { body: { email } });
    assert.equal(res.status, 200);
  } finally {
    process.env.NODE_ENV = previous;
  }
  const line = logs.find((l) => l.includes('Password reset token'));
  return line ? line.split(': ').pop().trim() : null;
};

const storedReset = (id) =>
  User.findById(id).select('+passwordResetToken +passwordResetExpires +password');

describe('password reset', () => {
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
    user = await User.create({
      instituteId: institute._id,
      role: 'owner',
      fullName: 'Asha Owner',
      email: 'asha@example.test',
      password: OLD_PASSWORD,
    });
  });

  describe('POST /api/auth/forgot-password', () => {
    it('stores only the SHA-256 digest of the token, never the token itself', async (t) => {
      const raw = await requestResetToken(t);
      assert.match(raw, /^[a-f0-9]{64}$/, 'a 256-bit hex token was issued');

      const stored = await storedReset(user._id);
      assert.equal(stored.passwordResetToken, sha256(raw));
      assert.notEqual(stored.passwordResetToken, raw);
      assert.ok(stored.passwordResetExpires > new Date());
      assert.ok(stored.passwordResetExpires < new Date(Date.now() + 61 * 60 * 1000), 'expires within the hour');
    });

    it('answers identically for a known and an unknown email', async () => {
      const known = await call('POST', '/api/auth/forgot-password', { body: { email: 'asha@example.test' } });
      const unknown = await call('POST', '/api/auth/forgot-password', { body: { email: 'ghost@example.test' } });

      assert.equal(known.status, 200);
      assert.equal(unknown.status, 200);
      assert.deepEqual(known.body, unknown.body);
    });

    it('rejects a missing or non-string email with 400', async () => {
      assert.equal((await call('POST', '/api/auth/forgot-password', { body: {} })).status, 400);
      assert.equal((await call('POST', '/api/auth/forgot-password', { body: { email: { $ne: null } } })).status, 400);
    });

    it('never puts the token (or its digest) in the response', async () => {
      const res = await call('POST', '/api/auth/forgot-password', { body: { email: 'asha@example.test' } });
      const stored = await storedReset(user._id);
      assert.ok(stored.passwordResetToken, 'a token was issued');
      assert.ok(!JSON.stringify(res.body).includes(stored.passwordResetToken));
    });
  });

  describe('POST /api/auth/reset-password', () => {
    it('resets the password with a valid token, clears it, and the new password logs in', async (t) => {
      const raw = await requestResetToken(t);

      const res = await call('POST', '/api/auth/reset-password', { body: { token: raw, password: NEW_PASSWORD } });
      assert.equal(res.status, 200);

      const stored = await storedReset(user._id);
      assert.equal(stored.passwordResetToken, undefined, 'token cleared');
      assert.equal(stored.passwordResetExpires, undefined);
      assert.ok(await bcrypt.compare(NEW_PASSWORD, stored.password), 'new password is stored hashed');

      assert.equal((await call('POST', '/api/auth/login', { body: { email: 'asha@example.test', password: NEW_PASSWORD } })).status, 200);
      assert.equal((await call('POST', '/api/auth/login', { body: { email: 'asha@example.test', password: OLD_PASSWORD } })).status, 401);
    });

    it('works exactly once', async (t) => {
      const raw = await requestResetToken(t);
      assert.equal((await call('POST', '/api/auth/reset-password', { body: { token: raw, password: NEW_PASSWORD } })).status, 200);
      const replay = await call('POST', '/api/auth/reset-password', { body: { token: raw, password: 'Another1Pass!' } });

      assert.equal(replay.status, 400);
      assert.ok(await bcrypt.compare(NEW_PASSWORD, (await storedReset(user._id)).password), 'password was not changed by the replay');
    });

    it('lets only one of several concurrent requests with the same token succeed', async (t) => {
      const raw = await requestResetToken(t);

      const results = await Promise.all(
        ['PassOne#1234', 'PassTwo#1234', 'PassThree#1234', 'PassFour#1234'].map((password) =>
          call('POST', '/api/auth/reset-password', { body: { token: raw, password } })
        )
      );

      assert.equal(results.filter((r) => r.status === 200).length, 1);
      assert.equal(results.filter((r) => r.status === 400).length, 3);
    });

    it('rejects an expired token', async (t) => {
      const raw = await requestResetToken(t);
      await User.updateOne({ _id: user._id }, { $set: { passwordResetExpires: new Date(Date.now() - 1000) } });

      const res = await call('POST', '/api/auth/reset-password', { body: { token: raw, password: NEW_PASSWORD } });
      assert.equal(res.status, 400);
      assert.ok(await bcrypt.compare(OLD_PASSWORD, (await storedReset(user._id)).password), 'password unchanged');
    });

    it('rejects a wrong token, and does not accept the stored digest as a token', async (t) => {
      await requestResetToken(t);
      const stored = await storedReset(user._id);

      for (const token of ['0'.repeat(64), 'garbage', stored.passwordResetToken]) {
        const res = await call('POST', '/api/auth/reset-password', { body: { token, password: NEW_PASSWORD } });
        assert.equal(res.status, 400, `token=${token}`);
      }
      assert.ok(await bcrypt.compare(OLD_PASSWORD, (await storedReset(user._id)).password));
    });

    it('validates its input: missing, non-string, and too-short', async (t) => {
      const raw = await requestResetToken(t);
      const cases = [
        {},
        { token: raw },
        { password: NEW_PASSWORD },
        { token: { $ne: null }, password: NEW_PASSWORD },
        { token: raw, password: { $ne: null } },
        { token: raw, password: 'short' },
      ];
      for (const body of cases) {
        const res = await call('POST', '/api/auth/reset-password', { body });
        assert.equal(res.status, 400, JSON.stringify(body));
      }
      // none of the rejected attempts consumed the token
      assert.equal((await call('POST', '/api/auth/reset-password', { body: { token: raw, password: NEW_PASSWORD } })).status, 200);
    });

    it('a token only ever resets the account it was issued for', async (t) => {
      const other = await User.create({
        instituteId: institute._id,
        role: 'teacher',
        fullName: 'Tara Teacher',
        email: 'tara@example.test',
        password: OLD_PASSWORD,
      });
      const raw = await requestResetToken(t, 'asha@example.test');

      await call('POST', '/api/auth/reset-password', { body: { token: raw, password: NEW_PASSWORD } });

      assert.ok(await bcrypt.compare(OLD_PASSWORD, (await storedReset(other._id)).password), 'bystander untouched');
    });
  });

  describe('scalability (DoS regression)', () => {
    it('does not bcrypt-compare against other users’ pending reset tokens', async (t) => {
      // 30 other accounts with a live, unexpired reset request each.
      const pending = Array.from({ length: 30 }, (_, i) => ({
        instituteId: institute._id,
        role: 'student',
        fullName: `Pending ${i}`,
        email: `pending${i}@example.test`,
        status: 'active',
        passwordResetToken: sha256(`someone-elses-token-${i}`),
        passwordResetExpires: new Date(Date.now() + 30 * 60 * 1000),
      }));
      await User.collection.insertMany(pending);

      const raw = await requestResetToken(t);
      const compare = t.mock.method(bcrypt, 'compare');

      const res = await call('POST', '/api/auth/reset-password', { body: { token: raw, password: NEW_PASSWORD } });

      assert.equal(res.status, 200);
      assert.equal(compare.mock.callCount(), 0, 'reset-password must not run bcrypt.compare at all');
    });

    it('rejects an unknown token without scanning anyone, even with many pending resets', async (t) => {
      await User.collection.insertMany(
        Array.from({ length: 30 }, (_, i) => ({
          instituteId: institute._id,
          role: 'student',
          fullName: `Pending ${i}`,
          email: `pending${i}@example.test`,
          status: 'active',
          passwordResetToken: sha256(`someone-elses-token-${i}`),
          passwordResetExpires: new Date(Date.now() + 30 * 60 * 1000),
        }))
      );
      const compare = t.mock.method(bcrypt, 'compare');

      const res = await call('POST', '/api/auth/reset-password', { body: { token: 'f'.repeat(64), password: NEW_PASSWORD } });

      assert.equal(res.status, 400);
      assert.equal(compare.mock.callCount(), 0);
    });

    it('declares indexes for the reset-token lookup and the by-email lookup', async () => {
      const indexes = await User.collection.indexes();
      const resetIndex = indexes.find((i) => i.name === 'idx_user_password_reset_token');
      const emailIndex = indexes.find((i) => i.name === 'idx_user_email_lookup');

      assert.ok(resetIndex, 'password reset token index exists');
      assert.equal(resetIndex.sparse, true);
      assert.ok(emailIndex, 'email lookup index exists');
    });

    it('answers the reset-token query from the index, not a collection scan', async () => {
      const plan = await User.collection
        .find({ passwordResetToken: sha256('x'), passwordResetExpires: { $gt: new Date() } })
        .explain('queryPlanner');
      const winning = JSON.stringify(plan.queryPlanner.winningPlan);

      assert.ok(winning.includes('IXSCAN'), `expected an index scan, got ${winning}`);
      assert.ok(!winning.includes('COLLSCAN'));
    });
  });
});
