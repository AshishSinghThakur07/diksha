// tests/helpers/factories.js
// Minimal data builders. Users are created WITHOUT a password (no bcrypt cost);
// API tests authenticate with a signed JWT instead of logging in.

const { src } = require('./server');

const Institute = src('models/Institute');
const User = src('models/User');
const Branch = src('models/Branch');
const Membership = src('models/Membership');

let counter = 0;
const next = () => {
  counter += 1;
  return counter;
};

const createInstitute = (overrides = {}) => {
  const n = next();
  return Institute.create({
    name: `Institute ${n}`,
    slug: `institute-${n}`,
    status: 'active',
    ...overrides,
  });
};

const createUser = (instituteId, role, overrides = {}) => {
  const n = next();
  return User.create({
    instituteId,
    role,
    fullName: `${role} ${n}`,
    email: `user${n}@example.test`,
    status: 'active',
    ...overrides,
  });
};

const createBranch = (instituteId, overrides = {}) => {
  const n = next();
  return Branch.create({
    instituteId,
    name: `Branch ${n}`,
    code: `BR${n}`,
    slug: `branch-${n}`,
    ...overrides,
  });
};

const createMembership = (userId, instituteId, role, branchIds = [], overrides = {}) =>
  Membership.create({ userId, instituteId, role, branchIds, status: 'active', ...overrides });

module.exports = { Institute, User, Branch, Membership, createInstitute, createUser, createBranch, createMembership };
