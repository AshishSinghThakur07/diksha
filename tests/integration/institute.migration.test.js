// migrate-institute-indexes.js: replaces the legacy `slug_1` index (left behind by the old field-level
// `unique: true`) with the schema's `idx_institute_slug_unique`, idempotently and without ever leaving
// the collection without a unique slug index.
//
// autoIndex stays OFF here (tests/helpers/db.js), so every legacy collection is built by hand.

const { test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const db = require('../helpers/db');
const { Institute } = require('../helpers/factories');
const { serverDir } = require('../helpers/server');
const { migrateInstituteIndexes } = require(path.join(serverDir, 'scripts', 'migrate-institute-indexes'));

const EXPECTED_INDEXES = ['_id_', 'idx_institute_created_desc', 'idx_institute_slug_unique', 'idx_institute_status'];

const indexNames = async () => (await Institute.collection.indexes()).map((i) => i.name).sort();

const isDuplicateKey = (err) => {
  assert.equal(err.code, 11000, `expected E11000, got: ${err.name} ${err.code} ${err.message}`);
  return true;
};

before(db.connect);
after(db.disconnect);
beforeEach(async () => {
  await Institute.collection.drop().catch(() => {}); // also drops indexes → empty database
});

// What the old schema left behind: Mongoose's auto-named index from the field-level `unique: true`.
const legacyCollection = async (slugs = ['legacy-coaching', 'second-institute']) => {
  await Institute.collection.createIndex({ slug: 1 }, { unique: true, name: 'slug_1' });
  await Institute.collection.insertMany(slugs.map((slug) => ({ name: `Institute ${slug}`, slug, status: 'active' })));
};

test('replaces slug_1 with the named unique index; the autoIndex build then succeeds and slugs stay unique', async () => {
  await legacyCollection();
  assert.deepEqual(await indexNames(), ['_id_', 'slug_1']);

  const report = await migrateInstituteIndexes();
  assert.deepEqual(report, { legacyIndexFound: true, legacyIndexDropped: true, duplicateSlugs: [], indexesSynced: true });
  assert.deepEqual(await indexNames(), EXPECTED_INDEXES);
  assert.equal(await Institute.countDocuments(), 2, 'existing institutes are untouched');

  // The build Mongoose runs at startup (autoIndex) no longer conflicts…
  await assert.doesNotReject(() => Institute.createIndexes());
  // …and uniqueness is enforced by the named index.
  await assert.rejects(
    () => Institute.create({ name: 'Copy', slug: 'legacy-coaching' }),
    (err) => {
      isDuplicateKey(err);
      assert.match(err.message, /idx_institute_slug_unique/);
      return true;
    }
  );
});

test('is idempotent: a second run changes nothing', async () => {
  await legacyCollection();
  await migrateInstituteIndexes();

  const report = await migrateInstituteIndexes();
  assert.deepEqual(report, { legacyIndexFound: false, legacyIndexDropped: false, duplicateSlugs: [], indexesSynced: true });
  assert.deepEqual(await indexNames(), EXPECTED_INDEXES);
});

test('--dry-run reports the legacy index but changes nothing', async () => {
  await legacyCollection();

  const report = await migrateInstituteIndexes({ dryRun: true });
  assert.deepEqual(report, { legacyIndexFound: true, legacyIndexDropped: false, duplicateSlugs: [], indexesSynced: false });
  assert.deepEqual(await indexNames(), ['_id_', 'slug_1']);
});

test('builds the unique index when the collection has data but no slug index (autoIndex was off)', async () => {
  await Institute.collection.insertMany([{ name: 'A1', slug: 'a-one' }, { name: 'B2', slug: 'b-two' }]);

  const report = await migrateInstituteIndexes();
  assert.deepEqual(report, { legacyIndexFound: false, legacyIndexDropped: false, duplicateSlugs: [], indexesSynced: true });
  assert.deepEqual(await indexNames(), EXPECTED_INDEXES);
  await assert.rejects(() => Institute.create({ name: 'Copy', slug: 'a-one' }), isDuplicateKey);
});

test('works on a database where the institutes collection does not exist yet', async () => {
  const report = await migrateInstituteIndexes();
  assert.deepEqual(report, { legacyIndexFound: false, legacyIndexDropped: false, duplicateSlugs: [], indexesSynced: true });
  assert.deepEqual(await indexNames(), EXPECTED_INDEXES);
});

test('duplicate slugs abort the migration before anything is dropped', async () => {
  // A non-unique slug_1 (e.g. hand-built) next to duplicate data: dropping it and failing to rebuild the
  // unique index would leave the collection with no slug index at all.
  await Institute.collection.createIndex({ slug: 1 }, { name: 'slug_1' });
  await Institute.collection.insertMany([
    { name: 'One', slug: 'twin' },
    { name: 'Two', slug: 'twin' },
    { name: 'Three', slug: 'solo' },
  ]);

  await assert.rejects(() => migrateInstituteIndexes(), /Duplicate institute slugs found \("twin" ×2\).*nothing was changed/);
  assert.deepEqual(await indexNames(), ['_id_', 'slug_1']);

  const dry = await migrateInstituteIndexes({ dryRun: true });
  assert.deepEqual(dry.duplicateSlugs, [{ slug: 'twin', count: 2 }]);
  assert.equal(dry.legacyIndexFound, true);
  assert.deepEqual(await indexNames(), ['_id_', 'slug_1']);
});
