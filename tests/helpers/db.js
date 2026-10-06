// tests/helpers/db.js
// Per-file throw-away database on the MongoDB started by server/scripts/run-tests.js
// (or on TEST_MONGODB_URI). Falls back to its own in-memory server when run standalone:
//   node --test tests/integration/branch.model.test.js

const path = require('path');
const { serverRequire, serverDir } = require('./server');
const { useLocalMongodIfAvailable } = require(path.join(serverDir, 'scripts', 'locate-mongod'));

const mongoose = serverRequire('mongoose');

// Deterministic indexes: nothing is built behind the test's back. Tests that depend on unique
// constraints call syncIndexes() explicitly; the migration test starts from a truly legacy collection.
mongoose.set('autoIndex', false);

let memory = null;

const connect = async () => {
  process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-only-secret-not-for-production';
  process.env.NODE_ENV = process.env.NODE_ENV || 'test';

  let uri = process.env.TEST_MONGODB_URI;
  if (!uri) {
    useLocalMongodIfAvailable();
    const { MongoMemoryServer } = serverRequire('mongodb-memory-server');
    memory = await MongoMemoryServer.create();
    uri = memory.getUri();
  }
  const dbName = `diksha_test_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  await mongoose.connect(uri, { dbName });
  return mongoose;
};

const disconnect = async () => {
  if (mongoose.connection.readyState === 1) {
    await mongoose.connection.dropDatabase();
  }
  await mongoose.disconnect();
  if (memory) {
    await memory.stop();
    memory = null;
  }
};

/** Empty every collection (keeps indexes). */
const clear = async () => {
  const collections = await mongoose.connection.db.collections();
  await Promise.all(collections.map((c) => c.deleteMany({})));
};

/** Make sure every model's declared indexes exist before asserting on unique constraints. */
const syncIndexes = async (...models) => {
  for (const model of models) await model.syncIndexes();
};

module.exports = { mongoose, connect, disconnect, clear, syncIndexes };
