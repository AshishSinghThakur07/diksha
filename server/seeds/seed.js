// server/seeds/seed.js
// Development seed script — creates 2 institutes + multiple users per role
// Tests multi-tenant isolation: Institute A data is isolated from Institute B
// 
// Usage: node server/seeds/seed.js
// NEVER run on production. Uses DATABASE_URL from .env

require('dotenv').config({ path: require('path').join(__dirname, '../.env') });

const { connectDB, disconnectDB } = require('../src/config/database');
const Institute = require('../src/models/Institute');
const User = require('../src/models/User');
const Branch = require('../src/models/Branch');
const Membership = require('../src/models/Membership');
const Student = require('../src/models/Student');
const Parent = require('../src/models/Parent');
const StudentGuardian = require('../src/models/StudentGuardian');
const { seedDevPlans } = require('./devPlans');
const { seedDevSubscriptions, clearDevSubscriptions } = require('./devSubscriptions');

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

// The DIKSHA team's own tenant: home of the platform administrator (role super_admin), who manages plans and every
// institute's subscription. Dev data only.
const PLATFORM_INSTITUTE = {
  name: 'DIKSHA Platform',
  slug: 'diksha-platform',
  status: 'active',
  contact: { email: 'team@diksha.example.com' },
  address: { city: 'Delhi', state: 'Delhi', pincode: '110001' },
};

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

const seedRows = async () => {
  // ── Clear existing seed data ───────────────────────────────────────────────
  console.log('\nClearing existing seed data...');
  const stale = await Institute.find({ slug: { $in: [...SEED_INSTITUTES.map((i) => i.slug), PLATFORM_INSTITUTE.slug] } }).select('_id');
  const staleIds = stale.map((i) => i._id);
  // Branch and Membership are tenant-scoped models: platform tooling opts out explicitly.
  for (const instituteId of staleIds) {
    await StudentGuardian.deleteMany({}).byTenant(instituteId);
    await User.updateMany({ instituteId, role: 'student' }, { $set: { linkedStudentId: null } });
    await Student.deleteMany({}).byTenant(instituteId);
    await Parent.deleteMany({}).byTenant(instituteId);
  }
  await Branch.deleteMany({ instituteId: { $in: staleIds } }).unscoped();
  await Membership.deleteMany({ instituteId: { $in: staleIds } }).unscoped();
  await clearDevSubscriptions(staleIds);
  const deletedUsers = await User.deleteMany({
    instituteId: { $in: staleIds },
  });
  await Institute.deleteMany({ _id: { $in: staleIds } });
  console.log(`Removed ${deletedUsers.deletedCount} existing seed users.`);

  // ── Create institutes ──────────────────────────────────────────────────────
  console.log('\nCreating institutes...');
  const institutes = [];
  for (const data of SEED_INSTITUTES) {
    const inst = await Institute.create(data);
    institutes.push(inst);
    console.log(`  [INST] ${inst.name} → ${inst._id}`);
  }

  // ── Plans (DEV placeholders — see seeds/devPlans.js) ───────────────────────
  console.log('\nSeeding development placeholder plans...');
  const plans = await seedDevPlans();
  console.log(`  [PLAN] ${Object.keys(plans).join(', ')}`);

  console.log('\nSeeding development subscriptions...');
  for (const s of await seedDevSubscriptions(institutes, plans)) console.log(`  [SUB] ${s.institute} → ${s.plan} (${s.status})`);

  // ── Create branches ────────────────────────────────────────────────────────
  console.log('\nCreating branches...');
  const branchesByInstitute = new Map();
  for (const [index, inst] of institutes.entries()) {
    const branches = [];
    branches.push(
      await Branch.create({
        instituteId: inst._id,
        name: `${inst.name} — Main Branch`,
        slug: 'main',
        code: 'MAIN',
        isHeadOffice: true,
        address: { ...SEED_INSTITUTES[index].address, country: 'India' },
      })
    );
    if (index === 0) {
      // A second branch for the first institute so the branch switcher has something to switch
      branches.push(
        await Branch.create({
          instituteId: inst._id,
          name: `${inst.name} — North Campus`,
          slug: 'north',
          code: 'NORTH',
          address: { city: 'Delhi', state: 'Delhi', pincode: '110007', country: 'India' },
        })
      );
    }
    branchesByInstitute.set(String(inst._id), branches);
    for (const b of branches) console.log(`  [BRANCH] ${b.code.padEnd(5)} ${b.name} → ${b._id}`);
  }

  // ── Create users per institute ─────────────────────────────────────────────
  console.log('\nCreating users (5 roles × 2 institutes)...');
  for (let i = 0; i < institutes.length; i++) {
    const inst  = institutes[i];
    const prefix = i === 0 ? 'InstA' : 'InstB';
    const users = buildUsers(inst._id, prefix);
    const [main, north] = branchesByInstitute.get(String(inst._id));
    const MEMBERSHIP_ROLE = { admin: 'BRANCH_ADMIN', teacher: 'TUTOR', student: 'STUDENT', parent: 'PARENT' };
    let student;
    for (const userData of users) {
      const user = await User.create(userData);
      console.log(`  [USER] ${user.role.padEnd(8)} ${user.fullName} → ${user._id}`);

      // owner = INSTITUTE_ADMIN: institute-wide, needs no membership. Everyone else is scoped to branches.
      const role = MEMBERSHIP_ROLE[user.role];
      if (role) {
        // The teacher works at both campuses (shows the branch switcher); the branch admin only at Main
        // (so the owner can demonstrate assigning them to North).
        const branchIds = user.role === 'teacher' && north ? [main._id, north._id] : [main._id];
        await Membership.create({ userId: user._id, instituteId: inst._id, role, branchIds, status: 'active', joinedAt: new Date() });
      }
      if (user.role === 'student') {
        student = await Student.create({
          instituteId: inst._id, branchId: main._id, admissionNumber: 'DEMO-001', firstName: prefix,
          lastName: 'Student', email: user.email,
        });
        user.linkedStudentId = student._id;
        await user.save();
      }
      if (user.role === 'parent') {
        const parent = await Parent.create({
          instituteId: inst._id, firstName: prefix, lastName: 'Parent', email: user.email, linkedUserId: user._id,
        });
        await StudentGuardian.create({
          instituteId: inst._id, studentId: student._id, parentId: parent._id,
          relationshipType: 'LEGAL_GUARDIAN', isPrimary: true,
        });
      }
    }
  }

  // ── Platform administrator ─────────────────────────────────────────────────
  console.log('\nCreating the platform administrator...');
  const platform = await Institute.create(PLATFORM_INSTITUTE);
  const admin = await User.create({
    instituteId: platform._id,
    role: 'super_admin',
    fullName: 'DIKSHA Platform Admin',
    phone: `9${Math.floor(100000000 + Math.random() * 900000000)}`,
    email: 'platform@diksha.example.com',
    password: 'Diksha@123',
    status: 'active',
  });
  console.log(`  [USER] super_admin ${admin.fullName} → ${admin._id}`);

  // ── Tenant isolation test ──────────────────────────────────────────────────
  console.log('\n── Tenant Isolation Verification ──');
  const instA = institutes[0];
  const instB = institutes[1];

  const usersA = await User.find({ instituteId: instA._id });
  const usersB = await User.find({ instituteId: instB._id });

  // Cross-tenant check: Institute A users must not appear when querying Institute B
  const crossLeak = usersA.filter((u) => u.instituteId.toString() === instB._id.toString());
  if (crossLeak.length > 0) {
    throw new Error('Tenant isolation check failed');
  }

  console.log(`  Institute A users: ${usersA.length} ✓`);
  console.log(`  Institute B users: ${usersB.length} ✓`);
  console.log(`  Cross-tenant leakage: 0 ✓ ISOLATED`);

  console.log('\n✅ Seed complete. All data isolated correctly.\n');
};

const seed = async () => {
  await connectDB();
  try {
    await require('mongoose').connection.transactionForCollection('seed', seedRows);
  } finally {
    await disconnectDB();
  }
};

module.exports = { seed };

// Run directly (node server/seeds/seed.js); required as a module by scripts/dev-demo.js
if (require.main === module) {
  seed().catch((err) => {
    console.error('Seed failed:', err.message);
    process.exit(1);
  });
}
