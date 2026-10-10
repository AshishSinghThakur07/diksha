// server/scripts/dev-demo.js
// Runs the API against a throw-away in-memory MongoDB that is seeded with demo data —
// handy for trying the UI without an Atlas cluster or a local MongoDB service.
//
//   npm run dev:demo            (then `cd client && npm run dev`, open http://localhost:5173)
//
// Everything is discarded when the process stops. Never used in production.

const { useLocalMongodIfAvailable } = require('./locate-mongod');

const main = async () => {
  process.env.NODE_ENV = process.env.NODE_ENV || 'development';
  process.env.JWT_SECRET = process.env.JWT_SECRET || 'demo-only-secret-not-for-production';
  process.env.PORT = process.env.PORT || '5000';

  const local = useLocalMongodIfAvailable();
  const { MongoMemoryServer } = require('mongodb-memory-server');
  console.log(`[demo] Starting in-memory MongoDB (${local ? `local binary: ${local}` : 'downloading a binary on first run'})…`);
  const mongod = await MongoMemoryServer.create();
  process.env.MONGODB_URI = mongod.getUri('diksha_demo');

  await require('../seeds/seed').seed();

  console.log('\n[demo] Sign in with password  Diksha@123  as:');
  console.log('         owner@insta.example.com    institute admin (all branches)');
  console.log('         admin@insta.example.com    branch admin    (Main only)');
  console.log('         teacher@insta.example.com  tutor           (Main + North — try the branch switcher)');
  console.log('         student@insta.example.com  student');
  console.log('         owner@instb.example.com    a different institute (tenant isolation; on a free trial)');
  console.log('         platform@diksha.example.com  platform administrator (plans and every subscription)\n');

  const stop = async () => {
    await mongod.stop();
    process.exit(0);
  };
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);

  require('../src/server'); // connects to MONGODB_URI and listens on PORT
};

main().catch((err) => {
  console.error('[demo] failed:', err);
  process.exit(1);
});
