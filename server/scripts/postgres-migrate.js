const { readdir, readFile } = require('node:fs/promises');
const path = require('node:path');

const migrationsDirectory = path.join(__dirname, '../migrations/postgresql');

async function migrate(client) {
  const migrations = (await readdir(migrationsDirectory))
    .filter((name) => /^\d+_[a-z0-9_]+\.sql$/.test(name))
    .sort();
  await client.query('BEGIN');
  try {
    await client.query(
      "SELECT pg_advisory_xact_lock(hashtext('diksha_schema_migrations')::bigint)",
    );
    await client.query(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        name text PRIMARY KEY,
        applied_at timestamptz NOT NULL DEFAULT now()
      )
    `);
    const { rows } = await client.query('SELECT name FROM schema_migrations');
    const applied = new Set(rows.map(({ name }) => name));
    for (const filename of migrations) {
      if (applied.has(filename)) continue;
      await client.exec(await readFile(path.join(migrationsDirectory, filename), 'utf8'));
      await client.query('INSERT INTO schema_migrations (name) VALUES ($1)', [filename]);
    }
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  }
}

if (require.main === module) {
  require('dotenv').config();
  const { Client } = require('pg');

  async function run() {
    if (!process.env.DATABASE_URL) throw new Error('Set DATABASE_URL to the PostgreSQL database.');
    const connection = new Client({ connectionString: process.env.DATABASE_URL });
    try {
      await connection.connect();
      await migrate({
        query: connection.query.bind(connection),
        exec: (sql) => connection.query(sql),
      });
      console.log('PostgreSQL migrations applied.');
    } finally {
      await connection.end();
    }
  }

  run().catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}

module.exports = { migrate };
