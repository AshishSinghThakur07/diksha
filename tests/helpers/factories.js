// tests/helpers/factories.js
// Minimal data builders. Users are created WITHOUT a password (no bcrypt cost);
// API tests authenticate with a signed JWT instead of logging in.

const { src } = require('./server');

const Institute = src('models/Institute');
const User = src('models/User');
const Branch = src('models/Branch');
const Membership = src('models/Membership');
const Plan = src('models/Plan');
const PlanEntitlement = src('models/PlanEntitlement');
const Subscription = src('models/Subscription');
const { parseEntitlementInput, replacePlanEntitlements } = src('subscription/entitlements');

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

/**
 * A plan with entitlements, ready to use. Active by default (tests that need drafts pass { status: 'inactive' }).
 * entitlements: wire format, e.g. { 'branches.max': 3, 'ai_assistant.enabled': true, 'students.max': null }
 */
const createPlan = async (overrides = {}, entitlements = { 'branches.max': 5 }) => {
  const n = next();
  const plan = await Plan.create({
    name: `Plan ${n}`,
    code: `PLAN_${n}`,
    currency: 'INR',
    priceMinor: 99900,
    status: 'active',
    ...overrides,
  });
  if (entitlements && Object.keys(entitlements).length > 0) {
    await replacePlanEntitlements(plan._id, parseEntitlementInput(entitlements));
  }
  return plan;
};

module.exports = {
  Institute, User, Branch, Membership, Plan, PlanEntitlement, Subscription,
  createInstitute, createUser, createBranch, createMembership, createPlan,
};
