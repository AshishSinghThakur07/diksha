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
