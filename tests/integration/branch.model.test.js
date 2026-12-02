// Module 06 / Sprint 02 — Branch data model: validation, uniqueness, immutability.

const { test, before, after, beforeEach, describe } = require('node:test');
const assert = require('node:assert/strict');
const db = require('../helpers/db');
const { Branch, createInstitute, createUser, createBranch } = require('../helpers/factories');
const { isOperational, BRANCH_STATUS } = require('../helpers/server').src('models/Branch');

let instA;
let instB;

before(async () => {
  await db.connect();
  await db.syncIndexes(Branch);
});
after(db.disconnect);
beforeEach(async () => {
  await db.clear();
  instA = await createInstitute();
  instB = await createInstitute();
});

const valid = (instituteId, extra = {}) => ({
  instituteId,
  name: 'Lucknow Main Branch',
  code: 'LKO01',
  slug: 'lucknow-main',
  ...extra,
});

const rejects = async (data, path) => {
  await assert.rejects(
    () => Branch.create(data),
    (err) => {
      assert.equal(err.name, 'ValidationError');
      assert.ok(err.errors[path], `expected a validation error on "${path}", got: ${Object.keys(err.errors)}`);
      return true;
    }
  );
};

describe('defaults', () => {
  test('a minimal branch gets safe defaults', async () => {
    const b = await Branch.create(valid(instA._id));
    assert.equal(b.status, 'active');
    assert.equal(b.isHeadOffice, false);
    assert.equal(b.address.country, 'India');
    assert.equal(b.description, '');
    assert.deepEqual(
      { ...b.settings.toObject() },
      { language: null, timezone: null, currency: null, dateFormat: null, timeFormat: null }
    );
  });

  test('code is upper-cased, slug lower-cased, text trimmed', async () => {
    const b = await Branch.create(valid(instA._id, { code: ' lko01 ', slug: 'Lucknow-Main', name: '  Lucknow  ' }));
    assert.equal(b.code, 'LKO01');
    assert.equal(b.slug, 'lucknow-main');
    assert.equal(b.name, 'Lucknow');
  });
});

describe('validation', () => {
  test('requires instituteId, name, code, slug', async () => {
    await rejects({ name: 'x1', code: 'A', slug: 'a' }, 'instituteId');
    await rejects(valid(instA._id, { name: undefined }), 'name');
    await rejects(valid(instA._id, { code: undefined }), 'code');
    await rejects(valid(instA._id, { slug: undefined }), 'slug');
  });

  test('rejects empty / too short / too long name', async () => {
    await rejects(valid(instA._id, { name: ' ' }), 'name');
    await rejects(valid(instA._id, { name: 'A' }), 'name');
    await rejects(valid(instA._id, { name: 'A'.repeat(201) }), 'name');
  });

  for (const bad of ['LKO 01', '-AB', 'AB-', 'TOOLONGCODE1', 'a_b', 'लखनऊ', '']) {
    test(`rejects invalid code ${JSON.stringify(bad)}`, async () => {
      await rejects(valid(instA._id, { code: bad }), 'code');
    });
  }

  for (const good of ['A', 'LKO01', 'DEL-NORTH', '123']) {
    test(`accepts valid code ${JSON.stringify(good)}`, async () => {
      const b = await Branch.create(valid(instA._id, { code: good }));
      assert.equal(b.code, good);
    });
  }

  for (const bad of ['Bad Slug!', 'double--dash', '-lead', 'trail-', 'under_score', 'a'.repeat(81)]) {
    test(`rejects invalid slug ${JSON.stringify(bad)}`, async () => {
      await rejects(valid(instA._id, { slug: bad }), 'slug');
    });
  }

  test('rejects malformed phone / email / pincode / contact phone', async () => {
    await rejects(valid(instA._id, { phone: '12345' }), 'phone');
    await rejects(valid(instA._id, { phone: '5876543210' }), 'phone');
    await rejects(valid(instA._id, { email: 'not-an-email' }), 'email');
    await rejects(valid(instA._id, { address: { pincode: '12345' } }), 'address.pincode');
    await rejects(valid(instA._id, { address: { pincode: '12345a' } }), 'address.pincode');
    await rejects(valid(instA._id, { contactPerson: { phone: '1' } }), 'contactPerson.phone');
  });

  test('accepts a fully populated branch', async () => {
    const b = await Branch.create(
      valid(instA._id, {
        description: 'Flagship centre',
        phone: '9876543210',
        email: 'Lko@Example.com',
        contactPerson: { name: 'A. Verma', phone: '9123456780' },
        address: { line1: '12 Hazratganj', line2: 'Opp. GPO', city: 'Lucknow', state: 'Uttar Pradesh', pincode: '226001' },
      })
    );
    assert.equal(b.email, 'lko@example.com');
    assert.equal(b.address.state, 'Uttar Pradesh');
  });

  test('status is limited to active | suspended | archived', async () => {
    for (const ok of Object.values(BRANCH_STATUS)) {
      const b = await Branch.create(valid(instA._id, { code: `S${ok.length}`, slug: `s-${ok}`, status: ok }));
      assert.equal(b.status, ok);
    }
    await rejects(valid(instA._id, { code: 'X1', slug: 'x-1', status: 'inactive' }), 'status');
    await rejects(valid(instA._id, { code: 'X2', slug: 'x-2', status: 'pending' }), 'status');
  });

  test('settings overrides are validated; null means inherit', async () => {
    const ok = await Branch.create(
      valid(instA._id, {
        settings: { language: 'hi', timezone: 'Asia/Kolkata', currency: 'INR', dateFormat: 'YYYY-MM-DD', timeFormat: '24h' },
      })
    );
    assert.equal(ok.settings.timeFormat, '24h');

    await rejects(valid(instA._id, { code: 'Y1', slug: 'y-1', settings: { language: 'fr' } }), 'settings.language');
    await rejects(valid(instA._id, { code: 'Y2', slug: 'y-2', settings: { timezone: 'Mars/Phobos' } }), 'settings.timezone');
    await rejects(valid(instA._id, { code: 'Y3', slug: 'y-3', settings: { timezone: '+05:30' } }), 'settings.timezone');
    await rejects(valid(instA._id, { code: 'Y4', slug: 'y-4', settings: { currency: 'rupee' } }), 'settings.currency');
    await rejects(valid(instA._id, { code: 'Y5', slug: 'y-5', settings: { currency: 'ZZZ' } }), 'settings.currency');
    await rejects(valid(instA._id, { code: 'Y6', slug: 'y-6', settings: { dateFormat: 'D/M/Y' } }), 'settings.dateFormat');
    await rejects(valid(instA._id, { code: 'Y7', slug: 'y-7', settings: { timeFormat: '25h' } }), 'settings.timeFormat');
  });
});

describe('uniqueness is per institute', () => {
  const duplicateKey = (err) => {
    assert.equal(err.code, 11000);
    return true;
  };

  test('same code in two institutes is allowed', async () => {
    await Branch.create(valid(instA._id));
    await Branch.create(valid(instB._id));
    assert.equal(await Branch.countDocuments({ code: 'LKO01' }).unscoped(), 2);
  });

  test('same code twice in one institute is rejected (case-insensitively)', async () => {
    await Branch.create(valid(instA._id));
    await assert.rejects(() => Branch.create(valid(instA._id, { slug: 'other', code: 'lko01' })), duplicateKey);
  });

  test('same slug twice in one institute is rejected, but allowed across institutes', async () => {
    await Branch.create(valid(instA._id));
    await assert.rejects(() => Branch.create(valid(instA._id, { code: 'OTHER' })), duplicateKey);
    await Branch.create(valid(instB._id, { code: 'OTHER' }));
  });

  test('at most one head office per institute', async () => {
    await Branch.create(valid(instA._id, { isHeadOffice: true }));
    await assert.rejects(
      () => Branch.create(valid(instA._id, { code: 'B2', slug: 'b-2', isHeadOffice: true })),
      duplicateKey
    );
    await Branch.create(valid(instA._id, { code: 'B3', slug: 'b-3' })); // non-head: fine
    await Branch.create(valid(instB._id, { isHeadOffice: true })); // other institute: fine
  });

  test('archived branches keep their code (history stays unambiguous)', async () => {
    await Branch.create(valid(instA._id, { status: 'archived' }));
    await assert.rejects(() => Branch.create(valid(instA._id, { slug: 'new-slug' })), duplicateKey);
  });
});

describe('protected ownership fields', () => {
  test('instituteId cannot be reassigned through an update', async () => {
    const b = await createBranch(instA._id);
    await Branch.findOneAndUpdate({ _id: b._id }, { $set: { instituteId: instB._id, name: 'Renamed' } })
      .byTenant(instA._id);
    const reloaded = await Branch.findById(b._id).byTenant(instA._id);
    assert.equal(String(reloaded.instituteId), String(instA._id));
    assert.equal(reloaded.name, 'Renamed'); // legitimate fields still update
    assert.equal(await Branch.findById(b._id).byTenant(instB._id), null);
  });

  test('instituteId cannot be reassigned by modifying a loaded document', async () => {
    const b = await createBranch(instA._id);
    const loaded = await Branch.findById(b._id).byTenant(instA._id);
    loaded.instituteId = instB._id;
    await loaded.save();
    const reloaded = await Branch.findById(b._id).byTenant(instA._id);
    assert.equal(String(reloaded.instituteId), String(instA._id));
  });

  test('createdBy is immutable once set', async () => {
    const { _id: creator } = await createUser(instA._id, 'teacher');
    const { _id: other } = await createUser(instB._id, 'teacher');
    const b = await createBranch(instA._id, { createdBy: creator });
    await Branch.updateOne({ _id: b._id }, { $set: { createdBy: other } }).byTenant(instA._id);
    const reloaded = await Branch.findById(b._id).byTenant(instA._id);
    assert.equal(String(reloaded.createdBy), String(creator));
  });
});

describe('isOperational()', () => {
  test('only active branches are operational', () => {
    assert.equal(isOperational({ status: 'active' }), true);
    assert.equal(isOperational({ status: 'suspended' }), false);
    assert.equal(isOperational({ status: 'archived' }), false);
    assert.equal(isOperational(null), false);
  });
});
