const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const db = require('../helpers/db');
const { migrate } = require('../../server/scripts/postgres-migrate');

before(db.connect);
after(db.disconnect);

test('replaying migrations preserves tenant records, schema versions and physical indexes', async () => {
  const client = await db.mongoose.connection.pool.connect();
  try {
    const {
      rows: [tenant],
    } = await client.query(
      "INSERT INTO institutes (name,slug) VALUES ('School','school') RETURNING id",
    );
    const snapshot = async () =>
      (await client.query('SELECT name, applied_at FROM schema_migrations ORDER BY name')).rows;
    const versions = await snapshot();
    assert.ok(versions.length > 0);
    await migrate({ query: client.query.bind(client), exec: client.query.bind(client) });
    assert.deepEqual(await snapshot(), versions);
    assert.deepEqual((await client.query('SELECT id FROM institutes')).rows, [tenant]);
    assert.ok(
      (await client.query("SELECT to_regclass('idx_subscription_one_effective') AS idx")).rows[0]
        .idx,
    );
    await assert.rejects(
      client.query("INSERT INTO institutes (name,slug) VALUES ('Duplicate','school')"),
      { code: '23505' },
    );
  } finally {
    client.release();
  }
});

test('every persistent model field maps to an installed SQL column', async () => {
  const fs = require('node:fs');
  const path = require('node:path');
  const { serverDir } = require('../helpers/server');
  const modelsDir = path.join(serverDir, 'src/models');
  for (const filename of fs.readdirSync(modelsDir).filter((name) => name.endsWith('.js'))) {
    require(path.join(modelsDir, filename));
  }
  const { rows } = await db.mongoose.connection.pool.query(
    'SELECT table_name, column_name FROM information_schema.columns WHERE table_schema = current_schema()',
  );
  const columns = new Set(rows.map((row) => row.table_name + '.' + row.column_name));
  const missing = [];
  for (const model of Object.values(db.mongoose.models)) {
    for (const field of model.collection.fields.values()) {
      const qualified = model.collection.name + '.' + field.column;
      if (!columns.has(qualified)) missing.push(qualified);
    }
  }
  assert.deepEqual(missing, []);
});
