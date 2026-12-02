const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const db = require('../helpers/db');
const { createInstitute, Institute } = require('../helpers/factories');

before(db.connect);
after(db.disconnect);

test('the fresh schema installs exactly one unique slug index and enforces it', async () => {
  const indexes = await Institute.collection.indexes();
  const slugIndexes = indexes.filter(index => Object.hasOwn(index.key, 'slug'));
  assert.deepEqual(slugIndexes.map(index => [index.name, index.unique]), [['idx_institute_slug_unique', true]]);
  for (const name of ['institutes_pkey','idx_institute_created_desc','idx_institute_status']) {
    assert.ok(indexes.some(index => index.name === name), name);
  }
  await createInstitute({ slug: 'same-slug' });
  await assert.rejects(createInstitute({ slug: 'same-slug' }), { code: 11000 });
});

test('models declare each index key and predicate only once', () => {
  for (const Model of Object.values(db.mongoose.models)) {
    const signatures = Model.schema.indexes().map(([key, opts]) => JSON.stringify([key, opts.partialFilterExpression]));
    assert.equal(new Set(signatures).size, signatures.length, Model.modelName);
  }
});
