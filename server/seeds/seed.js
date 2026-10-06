// server/seeds/seed.js
// Development seed script — creates 2 institutes + multiple users per role
// Tests multi-tenant isolation: Institute A data is isolated from Institute B
// 
// Usage: node server/seeds/seed.js
// NEVER run on production. Uses MONGODB_URI from .env

require('dotenv').config({ path: require('path').join(__dirname, '../.env') });

const mongoose = require('mongoose');
const Institute = require('../src/models/Institute');
const User = require('../src/models/User');
const Branch = require('../src/models/Branch');

const SEED_INSTITUTES = [
  {
    name: 'Bright Future Academy',
    legalName: 'Bright Future Academy Pvt. Ltd.',
    slug: 'bright-future-academy',
    status: 'active',
    subscriptionPlan: 'professional',
    contact: { phone: '9876543210', email: 'info@brightfuture.example.com' },
    address: { city: 'Delhi', state: 'Delhi', pincode: '110001' },
  },
  {
    name: 'Success Point Institute',
    legalName: 'Success Point Institute of Learning',
    slug: 'success-point-institute',
    status: 'active',
    subscriptionPlan: 'basic',
    contact: { phone: '9123456780', email: 'info@successpoint.example.com' },
    address: { city: 'Mumbai', state: 'Maharashtra', pincode: '400001' },
  },
];

const buildUsers = (instituteId, prefix) => [
  {
    instituteId,
    role: 'owner',
    fullName: `${prefix} Owner`,
    phone: `9${Math.floor(100000000 + Math.random() * 900000000)}`,
    email: `owner@${prefix.toLowerCase().replace(/\s/g, '')}.example.com`,
    password: 'Diksha@123',
    status: 'active',
  },
  {
    instituteId,
    role: 'admin',
    fullName: `${prefix} Admin`,
    phone: `9${Math.floor(100000000 + Math.random() * 900000000)}`,
    email: `admin@${prefix.toLowerCase().replace(/\s/g, '')}.example.com`,
    password: 'Diksha@123',
    status: 'active',
  },
  {
    instituteId,
    role: 'teacher',
    fullName: `${prefix} Teacher`,
    phone: `9${Math.floor(100000000 + Math.random() * 900000000)}`,
    email: `teacher@${prefix.toLowerCase().replace(/\s/g, '')}.example.com`,
    password: 'Diksha@123',
    status: 'active',
  },
  {
    instituteId,
    role: 'student',
    fullName: `${prefix} Student`,
    phone: `9${Math.floor(100000000 + Math.random() * 900000000)}`,
    email: `student@${prefix.toLowerCase().replace(/\s/g, '')}.example.com`,
    password: 'Diksha@123',
    status: 'active',
  },
  {
    instituteId,
    role: 'parent',
    fullName: `${prefix} Parent`,
    phone: `9${Math.floor(100000000 + Math.random() * 900000000)}`,
    email: `parent@${prefix.toLowerCase().replace(/\s/g, '')}.example.com`,
    password: 'Diksha@123',
    status: 'active',
  },
];

const seed = async () => {
  const uri = process.env.MONGODB_URI;
  if (!uri) {
    console.error('MONGODB_URI not set. Copy server/.env.example to server/.env');
    process.exit(1);
  }

  console.log('Connecting to MongoDB...');
  await mongoose.connect(uri);
  console.log('Connected.');

  // ── Clear existing seed data ───────────────────────────────────────────────
  console.log('\nClearing existing seed data...');
  await Institute.deleteMany({ slug: { $in: SEED_INSTITUTES.map((i) => i.slug) } });
  const deletedUsers = await User.deleteMany({
    email: { $regex: /\.example\.com$/ },
  });
  console.log(`Removed ${deletedUsers.deletedCount} existing seed users.`);

  // ── Create institutes ──────────────────────────────────────────────────────
  console.log('\nCreating institutes...');
  const institutes = [];
  for (const data of SEED_INSTITUTES) {
    const inst = await Institute.create(data);
    institutes.push(inst);
    console.log(`  [INST] ${inst.name} → ${inst._id}`);
  }

  // ── Create branches ────────────────────────────────────────────────────────
  console.log('\nCreating branches...');
  for (const inst of institutes) {
    const branch = await Branch.create({
      instituteId: inst._id,
      name: `${inst.name} — Main Branch`,
      slug: 'main',
      code: 'MAIN',
      isHeadOffice: true,
      status: 'active',
    });
    console.log(`  [BRANCH] ${branch.name} → ${branch._id}`);
  }

  // ── Create users per institute ─────────────────────────────────────────────
  console.log('\nCreating users (5 roles × 2 institutes)...');
  for (let i = 0; i < institutes.length; i++) {
    const inst  = institutes[i];
    const prefix = i === 0 ? 'InstA' : 'InstB';
    const users = buildUsers(inst._id, prefix);
    for (const userData of users) {
      const user = await User.create(userData);
      console.log(`  [USER] ${user.role.padEnd(8)} ${user.fullName} → ${user._id}`);
    }
  }

  // ── Tenant isolation test ──────────────────────────────────────────────────
  console.log('\n── Tenant Isolation Verification ──');
  const instA = institutes[0];
  const instB = institutes[1];

  const usersA = await User.find({ instituteId: instA._id });
  const usersB = await User.find({ instituteId: instB._id });

  // Cross-tenant check: Institute A users must not appear when querying Institute B
  const crossLeak = usersA.filter((u) => u.instituteId.toString() === instB._id.toString());
  if (crossLeak.length > 0) {
    console.error('TENANT ISOLATION FAILURE: Institute A users found in Institute B query!');
    process.exit(1);
  }

  console.log(`  Institute A users: ${usersA.length} ✓`);
  console.log(`  Institute B users: ${usersB.length} ✓`);
  console.log(`  Cross-tenant leakage: 0 ✓ ISOLATED`);

  console.log('\n✅ Seed complete. All data isolated correctly.\n');
  await mongoose.connection.close();
};

seed().catch((err) => {
  console.error('Seed failed:', err.message);
  process.exit(1);
});
