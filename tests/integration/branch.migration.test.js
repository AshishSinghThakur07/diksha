// Module 06 / Sprint 02 — migrate-branches.js: brings legacy documents up to date, idempotently.

const { test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const db = require('../helpers/db');
const { Branch, createInstitute } = require('../helpers/factories');
const { serverDir } = require('../helpers/server');
const { migrateBranches } = require(path.join(serverDir, 'scripts', 'migrate-branches'));

let A;
let B;

before(db.connect);
after(db.disconnect);
beforeEach(async () => {
  await Branch.collection.drop().catch(() => {}); // also drops indexes → legacy state
  await db.clear();
  A = await createInstitute();
  B = await createInstitute();
});

// Legacy shape: pre-Module-06 (no code uniqueness, old status values, no settings/country).
const legacy = (instituteId, extra = {}) => ({
  instituteId,
  name: 'Legacy',
  slug: 'main',
  code: '',
  phone: '',
  email: '',
  address: { line1: '', city: 'Delhi', state: 'Delhi', pincode: '110001' },
  status: 'active',
  isHeadOffice: false,
  createdAt: new Date('2025-01-01'),
  updatedAt: new Date('2025-01-01'),
  ...extra,
});

test('backfills codes uniquely per institute, normalizes status, fixes head office, adds defaults', async () => {
  await Branch.collection.insertMany([
    legacy(A._id, { slug: 'main', isHeadOffice: true, createdAt: new Date('2025-01-01') }),
    legacy(A._id, { slug: 'main-annex', code: 'MAIN', status: 'inactive', isHeadOffice: true, createdAt: new Date('2025-02-01') }),
    legacy(A._id, { slug: 'north', code: 'MAIN', status: 'pending', createdAt: new Date('2025-03-01') }),
    legacy(B._id, { slug: 'main', createdAt: new Date('2025-01-01') }),
  ]);

  const report = await migrateBranches();
  assert.equal(report.scanned, 4);
  assert.equal(report.updated, 4);
  assert.equal(report.indexesSynced, true);

  const inA = await Branch.collection.find({ instituteId: A._id }).sort({ createdAt: 1 }).toArray();
  const codes = inA.map((b) => b.code);
  assert.equal(new Set(codes).size, 3, `codes must be unique per institute: ${codes}`);
  assert.ok(codes.every((c) => /^[A-Z0-9]+$/.test(c)));
  assert.deepEqual(inA.map((b) => b.status), ['active', 'suspended', 'suspended']);
  assert.deepEqual(inA.map((b) => b.isHeadOffice), [true, false, false]); // earliest head office kept
  assert.equal(inA[0].address.country, 'India');
  assert.deepEqual(inA[0].settings, { language: null, timezone: null, currency: null, dateFormat: null, timeFormat: null });

  // the other institute is independent: same slug "main" → same derived code is fine
  const inB = await Branch.collection.find({ instituteId: B._id }).toArray();
  assert.equal(inB[0].code, 'MAIN');
  assert.equal(inB[0].isHeadOffice, true); // sole branch becomes head office

  // legacy docs now satisfy the real model
  for (const doc of await Branch.find({}).unscoped()) await doc.validate();
});

test('is idempotent: a second run changes nothing', async () => {
  await Branch.collection.insertMany([legacy(A._id), legacy(B._id, { slug: 'other' })]);
  const first = await migrateBranches();
  assert.equal(first.updated, 2);
  const second = await migrateBranches();
  assert.equal(second.updated, 0);
  assert.equal(second.codesBackfilled, 0);
  assert.equal(second.statusNormalized, 0);
  assert.equal(second.headOfficesFixed, 0);
});

test('creates the unique indexes and drops the obsolete one', async () => {
  await Branch.collection.createIndex({ instituteId: 1 }, { name: 'idx_branch_institute' });
  await Branch.collection.insertOne(legacy(A._id));
  await migrateBranches();
  const names = (await Branch.collection.indexes()).map((i) => i.name);
  for (const expected of [
    'idx_branch_institute_slug_unique',
    'idx_branch_institute_code_unique',
    'idx_branch_institute_headoffice_unique',
    'idx_branch_institute_status',
    'idx_branch_institute_name',
  ]) {
    assert.ok(names.includes(expected), `missing index ${expected}`);
  }
  assert.ok(!names.includes('idx_branch_institute'), 'obsolete index must be dropped');
});

test('dry run reports but does not write', async () => {
  await Branch.collection.insertOne(legacy(A._id));
  const report = await migrateBranches({ dryRun: true });
  assert.equal(report.updated, 1);
  assert.equal(report.indexesSynced, false);
  const doc = await Branch.collection.findOne({});
  assert.equal(doc.code, '');
});

test('empty collection is a no-op', async () => {
  const report = await migrateBranches();
  assert.equal(report.scanned, 0);
  assert.equal(report.updated, 0);
});
