// server/scripts/run-tests.js
// Test runner: starts ONE in-memory MongoDB for the whole run, then executes every
// tests/**/*.test.js file with Node's built-in test runner (node:test).
//
//   npm test                    run everything
//   npm test -- branch          only test files whose path contains "branch"
//   TEST_MONGODB_URI=mongodb://… npm test     use an existing MongoDB instead of the in-memory one
//
// Each test file connects to its own throw-away database inside that server.

const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const { useLocalMongodIfAvailable } = require('./locate-mongod');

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

  let memory = null;
  let uri = process.env.TEST_MONGODB_URI;
  if (!uri) {
    const local = useLocalMongodIfAvailable();
    const { MongoMemoryServer } = require('mongodb-memory-server');
    console.log(`[tests] Starting in-memory MongoDB (${local ? 'local binary: ' + local : 'downloading a binary on first run'})…`);
    memory = await MongoMemoryServer.create();
    uri = memory.getUri();
  }

  const child = spawn(process.execPath, ['--test', '--test-concurrency=1', ...files], {
    stdio: 'inherit',
    env: {
      ...process.env,
      NODE_ENV: 'test',
      JWT_SECRET: process.env.JWT_SECRET || 'test-only-secret-not-for-production',
      TEST_MONGODB_URI: uri,
    },
  });

  const code = await new Promise((resolve) => child.on('close', resolve));
  if (memory) await memory.stop();
  process.exit(code ?? 1);
};

main().catch((err) => {
  console.error('[tests] runner failed:', err);
  process.exit(1);
});
