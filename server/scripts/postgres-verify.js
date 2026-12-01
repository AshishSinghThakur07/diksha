const assert = require('node:assert/strict');
const { PGlite } = require('@electric-sql/pglite');
const { migrate } = require('./postgres-migrate');

async function verify() {
  const database = new PGlite();
  try {
    await migrate(database);
    await migrate(database);
    const { rows: [first, second] } = await database.query(`
      INSERT INTO institutes (name, slug)
      VALUES ('Demo Institute A', 'demo-a'), ('Demo Institute B', 'demo-b')
      RETURNING id
    `);
    const insertUser = `
      INSERT INTO users (institute_id, role, full_name, email, parent_id)
      VALUES ($1, $2, 'Demo User', $3, $4)
      RETURNING id
    `;
    const { rows: [parent] } = await database.query(insertUser, [first.id, 'parent', 'demo@example.test', null]);
    await database.query(insertUser, [second.id, 'parent', 'demo@example.test', null]);
    await database.query(insertUser, [first.id, 'student', 'student@example.test', parent.id]);
    await assert.rejects(database.query(insertUser, [first.id, 'parent', 'demo@example.test', null]), { code: '23505' });
    await assert.rejects(database.query(insertUser, [second.id, 'student', 'student@example.test', parent.id]), { code: '23503' });
    const { rows } = await database.query('SELECT name FROM schema_migrations');
    assert.deepEqual(rows, [{ name: '001_identity.sql' }]);
    console.log('PostgreSQL identity migration, seed records, and tenant constraints verified.');
  } finally {
    await database.close();
  }
}

verify().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
