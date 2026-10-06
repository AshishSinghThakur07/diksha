// Module 06 / Sprint 02 — tenantScope plugin: the data-layer isolation guard (RLS stand-in).

const { test, before, after, beforeEach, describe } = require('node:test');
const assert = require('node:assert/strict');
const db = require('../helpers/db');
const { Branch, createInstitute, createBranch } = require('../helpers/factories');
const { TenantScopeError } = require('../helpers/server').src('utils/schema/tenantScope');

let A;
let B;
let a1;
let a2;
let b1;

before(async () => {
  await db.connect();
  await db.syncIndexes(Branch);
});
after(db.disconnect);
beforeEach(async () => {
  await db.clear();
  A = await createInstitute();
  B = await createInstitute();
  a1 = await createBranch(A._id);
  a2 = await createBranch(A._id);
  b1 = await createBranch(B._id);
});

const throwsScope = (err) => {
  assert.ok(err instanceof TenantScopeError, `expected TenantScopeError, got ${err && err.name}: ${err && err.message}`);
  return true;
};

describe('deny by default — no tenant, no query', () => {
  test('every filterable operation throws without a tenant', async () => {
    const attempts = {
      find: () => Branch.find({}),
      findOne: () => Branch.findOne({ slug: a1.slug }),
      findById: () => Branch.findById(b1._id),
      findOneAndUpdate: () => Branch.findOneAndUpdate({ _id: b1._id }, { name: 'pwned' }),
      findOneAndDelete: () => Branch.findOneAndDelete({ _id: b1._id }),
      updateOne: () => Branch.updateOne({ _id: b1._id }, { name: 'pwned' }),
      updateMany: () => Branch.updateMany({}, { name: 'pwned' }),
      deleteOne: () => Branch.deleteOne({ _id: b1._id }),
      deleteMany: () => Branch.deleteMany({}),
      countDocuments: () => Branch.countDocuments({}),
      distinct: () => Branch.distinct('code'),
      estimatedDocumentCount: () => Branch.estimatedDocumentCount(),
    };
    for (const [name, run] of Object.entries(attempts)) {
      await assert.rejects(async () => run(), throwsScope, `${name} must refuse to run without a tenant`);
    }
    // …and nothing was modified or deleted by the refused calls
    assert.equal(await Branch.countDocuments({}).unscoped(), 3);
    assert.equal((await Branch.findById(b1._id).byTenant(B._id)).name, b1.name);
  });

  test('aggregate throws without a tenant', async () => {
    await assert.rejects(() => Branch.aggregate([{ $match: {} }]), throwsScope);
  });

  test('malformed or hostile tenant values are refused, not interpreted', async () => {
    const hostile = [undefined, null, '', 'not-an-id', 123, { $ne: null }, { $gt: '' }, [A._id], String(A._id).slice(1)];
    for (const bad of hostile) {
      await assert.rejects(async () => Branch.find({}).byTenant(bad), throwsScope, `tenant ${JSON.stringify(bad)}`);
    }
  });

  test('a well-formed but unknown tenant yields an empty result, not an error', async () => {
    const ghost = '64b64b64b64b64b64b64b64b';
    assert.deepEqual(await Branch.find({}).byTenant(ghost), []);
  });
});

describe('scoped queries', () => {
  test('find returns only the tenant’s documents (string or ObjectId tenant)', async () => {
    const forA = await Branch.find({}).byTenant(A._id);
    assert.deepEqual(forA.map((b) => String(b._id)).sort(), [String(a1._id), String(a2._id)].sort());
    const forB = await Branch.find({}).byTenant(String(B._id));
    assert.deepEqual(forB.map((b) => String(b._id)), [String(b1._id)]);
  });

  test('looking up another tenant’s id by _id finds nothing (IDOR)', async () => {
    assert.equal(await Branch.findById(b1._id).byTenant(A._id), null);
    assert.equal(await Branch.findOne({ _id: b1._id }).byTenant(A._id), null);
  });

  test('a client-supplied filter can never widen the scope', async () => {
    assert.deepEqual(await Branch.find({ instituteId: B._id }).byTenant(A._id), []);
    assert.deepEqual(await Branch.find({ instituteId: { $ne: A._id } }).byTenant(A._id), []);
    const viaOr = await Branch.find({ $or: [{ instituteId: B._id }, { _id: a1._id }] }).byTenant(A._id);
    assert.deepEqual(viaOr.map((b) => String(b._id)), [String(a1._id)]);
    assert.equal(await Branch.countDocuments({ instituteId: { $exists: true } }).byTenant(A._id), 2);
  });

  test('updates and deletes only touch the tenant’s documents', async () => {
    const r = await Branch.updateMany({}, { $set: { description: 'edited' } }).byTenant(A._id);
    assert.equal(r.modifiedCount, 2);
    assert.equal((await Branch.findById(b1._id).byTenant(B._id)).description, '');

    const cross = await Branch.updateOne({ _id: b1._id }, { $set: { description: 'pwned' } }).byTenant(A._id);
    assert.equal(cross.matchedCount, 0);

    const del = await Branch.deleteMany({}).byTenant(A._id);
    assert.equal(del.deletedCount, 2);
    assert.equal(await Branch.countDocuments({}).byTenant(B._id), 1);
  });

  test('findOneAndUpdate on another tenant’s id returns null and changes nothing', async () => {
    const res = await Branch.findOneAndUpdate({ _id: b1._id }, { $set: { name: 'pwned' } }, { new: true }).byTenant(A._id);
    assert.equal(res, null);
    assert.equal((await Branch.findById(b1._id).byTenant(B._id)).name, b1.name);
  });

  test('distinct is scoped', async () => {
    const codes = await Branch.distinct('code').byTenant(A._id);
    assert.deepEqual(codes.sort(), [a1.code, a2.code].sort());
  });

  test('aggregate with a tenant is scoped by a prepended $match', async () => {
    const out = await Branch.aggregate([{ $group: { _id: null, n: { $sum: 1 } } }]).option({ tenantId: A._id });
    assert.equal(out[0].n, 2);
    // a hostile $match inside the pipeline cannot escape the tenant
    const hostile = await Branch.aggregate([{ $match: { instituteId: B._id } }]).option({ tenantId: A._id });
    assert.deepEqual(hostile, []);
  });
});

describe('explicit bypass', () => {
  test('unscoped() is the only way to read across tenants', async () => {
    assert.equal(await Branch.countDocuments({}).unscoped(), 3);
    assert.equal((await Branch.find({}).unscoped()).length, 3);
    assert.equal(await Branch.estimatedDocumentCount().setOptions({ skipTenantScope: true }), 3);
  });

  test('aggregate can be explicitly unscoped', async () => {
    const out = await Branch.aggregate([{ $count: 'n' }]).option({ skipTenantScope: true });
    assert.equal(out[0].n, 3);
  });
});
