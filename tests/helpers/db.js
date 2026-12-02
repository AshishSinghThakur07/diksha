const crypto = require('node:crypto');
const { serverRequire, src } = require('./server');
const { connectDB, disconnectDB } = src('config/database');
const mongoose = serverRequire('mongoose');

let schema;

async function connect() {
  process.env.JWT_SECRET ||= 'test-only-secret-not-for-production';
  schema = 'diksha_test_' + crypto.randomBytes(12).toString('hex');
  await connectDB(process.env.TEST_DATABASE_URL, schema);
  return mongoose;
}

// Serialise operations that lock every table and index so parallel tests fit the
// default PostgreSQL lock table even on a cluster with many isolated schemas.
async function schemaOperation(work) {
  await mongoose.connection.runTransaction(async (client) => {
    await client.query(
      "SELECT pg_advisory_xact_lock(hashtext('diksha_schema_migrations')::bigint)",
    );
    await work(client);
  });
}

async function disconnect() {
  if (mongoose.connection.readyState !== 1) return;
  await schemaOperation((client) => client.query('DROP SCHEMA "' + schema + '" CASCADE'));
  await disconnectDB();
}

async function clear() {
  await schemaOperation(async (pool) => {
    const { rows } = await pool.query(
      "SELECT tablename FROM pg_tables WHERE schemaname = $1 AND tablename <> 'schema_migrations'",
      [schema],
    );
    if (rows.length)
      await pool.query('TRUNCATE ' + rows.map(({ tablename }) => '"' + tablename + '"').join(', '));
  });
}

// The migration installs indexes before a test can connect. Verify that each requested table exists.
async function syncIndexes(...models) {
  for (const model of models) {
    const { rows } = await mongoose.connection.pool.query('SELECT to_regclass($1) AS relation', [
      model.collection.name,
    ]);
    if (!rows[0].relation) throw new Error('Missing PostgreSQL table ' + model.collection.name);
  }
}

module.exports = { mongoose, connect, disconnect, clear, syncIndexes };
