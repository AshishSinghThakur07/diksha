// tests/integration/user.indexes.test.js
// The per-institute unique indexes on users were declared with `sparse` + `$ne` in a partial filter,
// which MongoDB rejects, so they were never created and nothing enforced the rule. These tests make
// sure the database itself now enforces it (and that the rest of the User indexes can be built).

const { describe, it, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');

const db = require('../helpers/db');
const { src } = require('../helpers/server');

const User = src('models/User');
const Institute = src('models/Institute');

let instA;
let instB;
let counter = 0;

const makeUser = (instituteId, overrides = {}) => {
  counter += 1;
  return User.create({
    instituteId,
    role: 'student',
    fullName: `Student ${counter}`,
    email: `student${counter}@example.test`,
    ...overrides,
  });
};

const isDuplicateKey = (err) => err && err.code === 11000;

describe('User indexes', () => {
  before(async () => {
    await db.connect();
    await db.syncIndexes(User, Institute); // throws if any declared index is invalid
  });

  after(async () => {
    await db.disconnect();
  });

  beforeEach(async () => {
    await db.clear();
    instA = await Institute.create({ name: 'Alpha Academy', slug: 'alpha-academy' });
    instB = await Institute.create({ name: 'Beta Institute', slug: 'beta-institute' });
  });

  it('builds every declared index', async () => {
    const names = (await User.collection.indexes()).map((i) => i.name);
    for (const expected of [
      'idx_user_institute_phone_unique',
      'idx_user_institute_email_unique',
      'idx_user_institute_role',
      'idx_user_institute_status',
      'idx_user_email_lookup',
      'idx_user_password_reset_token',
    ]) {
      assert.ok(names.includes(expected), `missing index ${expected}`);
    }
  });

  it('rejects a second user with the same email in the same institute', async () => {
    await makeUser(instA._id, { email: 'dup@example.test' });
    await assert.rejects(makeUser(instA._id, { email: 'dup@example.test' }), isDuplicateKey);
  });

  it('allows the same email in a different institute (uniqueness is per institute)', async () => {
    await makeUser(instA._id, { email: 'same@example.test' });
    await makeUser(instB._id, { email: 'same@example.test' });
    assert.equal(await User.countDocuments({ email: 'same@example.test' }), 2);
  });

  it('rejects a second user with the same phone in the same institute, allows it elsewhere', async () => {
    await makeUser(instA._id, { phone: '9876543210' });
    await assert.rejects(makeUser(instA._id, { phone: '9876543210' }), isDuplicateKey);
    await makeUser(instB._id, { phone: '9876543210' });
  });

  it('does not treat the empty default as a duplicate (phone-only and email-only users coexist)', async () => {
    await makeUser(instA._id, { email: '', phone: '9876543210' });
    await makeUser(instA._id, { email: '', phone: '9123456780' });
    await makeUser(instA._id, { email: 'only-email@example.test', phone: '' });
    await makeUser(instA._id, { email: 'only-email-2@example.test', phone: '' });
    assert.equal(await User.countDocuments({ instituteId: instA._id }), 4);
  });
});
