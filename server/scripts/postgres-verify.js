const assert = require('node:assert/strict');
const { PGlite } = require('@electric-sql/pglite');
const { migrate } = require('./postgres-migrate');

async function verify(database) {
  await migrate(database);
  await migrate(database);
  const {
    rows: [first, second],
  } = await database.query(`
    INSERT INTO institutes (name, slug)
    VALUES ('Demo Institute A', 'demo-a'), ('Demo Institute B', 'demo-b')
    RETURNING id
  `);
  assert.match(first.id, /^[0-9a-f]{24}$/);
  const insertUser = `
    INSERT INTO users (institute_id, role, full_name, email, parent_id)
    VALUES ($1, $2, 'Demo User', $3, $4)
    RETURNING id
  `;
  const {
    rows: [parent],
  } = await database.query(insertUser, [first.id, 'parent', 'demo@example.test', null]);
  await database.query(insertUser, [second.id, 'parent', 'demo@example.test', null]);
  await database.query(insertUser, [first.id, 'student', 'student@example.test', parent.id]);
  await assert.rejects(
    database.query(insertUser, [first.id, 'parent', 'demo@example.test', null]),
    { code: '23505' },
  );
  await assert.rejects(
    database.query(insertUser, [second.id, 'student', 'student@example.test', parent.id]),
    { code: '23503' },
  );
  const { rows } = await database.query('SELECT name FROM schema_migrations ORDER BY name');
  assert.deepEqual(rows, [
    { name: '001_identity.sql' },
    { name: '002_domains.sql' },
    { name: '003_search.sql' },
    { name: '004_billing.sql' },
    { name: '005_platform.sql' },
    { name: '006_platform_controls.sql' },
    { name: '007_release_hardening.sql' },
  ]);
  const addBranch = `
    INSERT INTO branches (institute_id, name, code, slug, is_head_office)
    VALUES ($1, 'Main Campus', $2, $3, true)
  `;
  await database.query(addBranch, [first.id, 'HQ', 'headquarters']);
  await database.query(addBranch, [second.id, 'HQ', 'headquarters']);
  await assert.rejects(database.query(addBranch, [first.id, 'HQ2', 'second-office']), {
    code: '23505',
  });
  const addMembership = 'INSERT INTO memberships (institute_id, user_id, role) VALUES ($1, $2, $3)';
  await database.query(addMembership, [first.id, parent.id, 'PARENT']);
  await assert.rejects(database.query(addMembership, [second.id, parent.id, 'PARENT']), {
    code: '23503',
  });
  const { rows: tables } = await database.query(
    "SELECT table_name FROM information_schema.tables WHERE table_schema = current_schema() AND table_type = 'BASE TABLE'",
  );
  assert.equal(tables.length, 85); // 84 application tables plus the migration ledger.
  const names = new Set(tables.map(({ table_name }) => table_name));
  for (const name of ['saas_invoices', 'saas_invoice_sequences', 'gateway_checkouts', 'gateway_captures']) {
    assert.ok(names.has(name), `Missing billing table ${name}`);
  }
  for (const name of ['platform_events', 'institute_brand_profiles', 'institute_domains']) {
    assert.ok(names.has(name), `Missing platform table ${name}`);
  }
  console.log(
    'Verified domain tables, API ID format, tenant constraints, and seeded identity and branch records.',
  );
}

async function main() {
  const database = new PGlite();
  try {
    await verify(database);
  } finally {
    await database.close();
  }
}

module.exports = { verify };

if (require.main === module) {
  main().catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
}
