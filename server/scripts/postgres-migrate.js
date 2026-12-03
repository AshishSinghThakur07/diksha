const { readdir, readFile } = require('node:fs/promises');
const path = require('node:path');
const { databaseOptions } = require('../src/config/runtime');

const migrationsDirectory = path.join(__dirname, '../migrations/postgresql');
async function migrationNames() {
  return (await readdir(migrationsDirectory)).filter((name) => /^\d+_[a-z0-9_]+\.sql$/.test(name)).sort();
}

async function migrate(client) {
  const migrations = await migrationNames();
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

async function verifyApplied(client) {
  const migrations = await migrationNames();
  const { rows } = await client.query('SELECT name FROM schema_migrations');
  const applied = new Set(rows.map(({ name }) => name));
  if (migrations.some((name) => !applied.has(name))) {
    throw new Error('Pending PostgreSQL migrations. Run the release migration before starting the application.');
  }
}

if (require.main === module) {
  require('dotenv').config();
  const { Client } = require('pg');

  async function run() {
    const target = process.env.DIRECT_DATABASE_URL || process.env.DATABASE_URL;
    const options = databaseOptions(target);
    const connection = new Client({ ...options, statement_timeout: 0, lock_timeout: 30000 });
    try {
      await connection.connect();
      const operation = process.argv.includes('--check') ? verifyApplied : migrate;
      await operation({
        query: connection.query.bind(connection),
        exec: (sql) => connection.query(sql),
      });
      console.log('PostgreSQL schema is current.');
    } finally {
      await connection.end();
    }
  }

  run().catch((error) => {
    console.error(error.code ? `PostgreSQL migration failed (${error.code}).` : error.message);
    process.exitCode = 1;
  });
}

module.exports = { migrate, verifyApplied };
