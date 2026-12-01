const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');


const TESTS_DIR = path.resolve(__dirname, '../../tests');
const SKIP_DIRS = new Set(['e2e', 'fixtures', 'helpers', 'node_modules']);

const collectTests = (dir, found = []) => {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (!SKIP_DIRS.has(entry.name)) collectTests(full, found);
    } else if (entry.name.endsWith('.test.js')) {
      found.push(full);
    }
  }
  return found;
};

const main = async () => {
  const filters = process.argv.slice(2);
  const files = collectTests(TESTS_DIR)
    .filter((f) => filters.length === 0 || filters.some((s) => f.includes(s)))
    .sort();

  if (files.length === 0) {
    console.error('No test files matched.');
    process.exit(1);
  }

  if (!process.env.TEST_DATABASE_URL) throw new Error('Set TEST_DATABASE_URL to a PostgreSQL test database.');

  const child = spawn(process.execPath, ['--test', '--test-concurrency=' + (process.env.TEST_CONCURRENCY || 2), ...files], {
    stdio: 'inherit',
    env: {
      ...process.env,
      NODE_ENV: 'test',
      JWT_SECRET: process.env.JWT_SECRET || 'test-only-secret-not-for-production',
    },
  });

  const code = await new Promise((resolve) => child.on('close', resolve));
  process.exit(code ?? 1);
};

main().catch((err) => {
  console.error('[tests] runner failed:', err);
  process.exit(1);
});
