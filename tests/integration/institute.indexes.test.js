// Institute index definitions: exactly one slug index, buildable by Mongoose's autoIndex path.
//
// Regression test for a field-level `unique: true` on `slug` combined with the named schema-level
// `index({ slug: 1 }, { unique: true, name: 'idx_institute_slug_unique' })`. Mongoose built two
// indexes on the same key and Institute.init() / syncIndexes() failed on an empty database with
// IndexOptionsConflict (code 85): "Index already exists with a different name: slug_1".
//
// tests/helpers/db.js turns autoIndex OFF so tests are deterministic. This file turns it back ON
// before any model is compiled, so Institute.init() performs the same build the application runs at
// startup. (Model.init() is memoized per model, so the switch must happen before the models load.)

const { test, before, after, beforeEach, describe } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const db = require('../helpers/db');

db.mongoose.set('autoIndex', true);

const { src, serverDir } = require('../helpers/server');
const Institute = src('models/Institute');

const MODELS_DIR = path.join(serverDir, 'src', 'models');
const modelFiles = fs.readdirSync(MODELS_DIR).filter((f) => f.endsWith('.js'));
for (const file of modelFiles) require(path.join(MODELS_DIR, file));

const EXPECTED_INDEXES = ['_id_', 'idx_institute_created_desc', 'idx_institute_slug_unique', 'idx_institute_status'];

const indexNames = async () => (await Institute.collection.indexes()).map((i) => i.name).sort();
const dropCollection = () =>
  Institute.collection.drop().catch((err) => {
    if (err.codeName !== 'NamespaceNotFound') throw err;
  });

const newInstitute = (slug) => Institute.create({ name: `Institute ${slug}`, slug });

const isDuplicateKey = (err) => {
  assert.equal(err.code, 11000, `expected E11000, got: ${err.name} ${err.code} ${err.message}`);
  return true;
};

// One throw-away database per file (see helpers/db.js), so the first tests start from an empty database.
before(db.connect);
after(db.disconnect);

describe('autoIndex on an empty database', () => {
  test('autoIndex is enabled for this file', () => {
    assert.equal(db.mongoose.get('autoIndex'), true);
  });

  test('Institute.init() succeeds twice in a row and builds exactly the declared indexes', async () => {
    await assert.doesNotReject(() => Institute.init(), 'first init()');
    // Nothing else has touched the collection yet: these indexes can only come from init() itself.
    assert.deepEqual(await indexNames(), EXPECTED_INDEXES);
    await assert.doesNotReject(() => Institute.init(), 'second init()');
    assert.deepEqual(await indexNames(), EXPECTED_INDEXES);
  });

  test('Institute.syncIndexes() succeeds twice in a row on an empty collection', async () => {
    await dropCollection();
    for (const run of ['first', 'second']) {
      await assert.doesNotReject(() => Institute.syncIndexes(), `${run} syncIndexes()`);
      assert.deepEqual(await indexNames(), EXPECTED_INDEXES, `indexes after ${run} syncIndexes()`);
    }
  });

  test('Institute.createIndexes() (the build init() performs) succeeds twice in a row on an empty collection', async () => {
    await dropCollection();
    for (const run of ['first', 'second']) {
      await assert.doesNotReject(() => Institute.createIndexes(), `${run} createIndexes()`);
      assert.deepEqual(await indexNames(), EXPECTED_INDEXES, `indexes after ${run} createIndexes()`);
    }
  });
});

describe('slug uniqueness', () => {
  before(async () => {
    await dropCollection();
    await Institute.syncIndexes();
  });
  beforeEach(db.clear);

  test('a duplicate slug is rejected with E11000 by the named index', async () => {
    await newInstitute('same-slug');
    await assert.rejects(
      () => newInstitute('same-slug'),
      (err) => {
        isDuplicateKey(err);
        assert.deepEqual(Object.keys(err.keyPattern), ['slug']);
        assert.match(err.message, /idx_institute_slug_unique/);
        return true;
      }
    );
    assert.equal(await Institute.countDocuments({ slug: 'same-slug' }), 1);
  });

  test('different slugs are accepted', async () => {
    await newInstitute('slug-a');
    await assert.doesNotReject(() => newInstitute('slug-b'));
    assert.equal(await Institute.countDocuments(), 2);
  });
});

describe('schema hygiene', () => {
  test('no model declares two indexes with the same key pattern and partial filter', () => {
    for (const name of db.mongoose.modelNames()) {
      const seen = new Map();
      for (const [key, options] of db.mongoose.model(name).schema.indexes()) {
        const signature = JSON.stringify([key, options.partialFilterExpression || null]);
        assert.ok(
          !seen.has(signature),
          `${name} declares ${JSON.stringify(key)} twice (${seen.get(signature)} and ${options.name || 'auto-named'}): ` +
            'keep one definition, e.g. drop the field-level `unique: true` / `index: true`'
        );
        seen.set(signature, options.name || 'auto-named');
      }
    }
  });
});
