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
const Student = src('models/Student');
const AcademicSession = src('models/AcademicSession');
const Parent = src('models/Parent');
const StudentGuardian = src('models/StudentGuardian');
const Tutor = src('models/Tutor');
const TutorBranchAssignment = src('models/TutorBranchAssignment');
const { parseEntitlementInput, replacePlanEntitlements } = src('subscription/entitlements');
const clock = src('subscription/clock');
const { addDays } = src('subscription/time');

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
 * A student record written straight to the model (the service is NOT involved), with a unique admission number, name and phone.
 * Pass `{ status: 'withdrawn', enrollments: [...] }` etc. to build other states; an enrolled student gets its opening enrollment from the model.
 */
const createStudent = (instituteId, branchId, overrides = {}) => {
  const n = next();
  return Student.create({
    instituteId,
    branchId,
    admissionNumber: `STU-T-${String(n).padStart(4, '0')}`,
    firstName: `Student${n}`,
    lastName: 'Test',
    phone: `9${String(100000000 + n).slice(-9)}`,
    ...overrides,
  });
};

/**
 * An academic session written straight to the model (the service is NOT involved), with a unique session
 * code. Institute-wide by default (branchId: null); pass { branchId } for a branch-scoped one.
 */
const createAcademicSession = (instituteId, overrides = {}) => {
  const n = next();
  return AcademicSession.create({
    instituteId,
    branchId: null,
    name: `Session ${n}`,
    sessionCode: `SESSION-T-${String(n).padStart(4, '0')}`,
    startDate: new Date('2025-06-01T00:00:00.000Z'),
    endDate: new Date('2026-04-30T00:00:00.000Z'),
    status: 'upcoming',
    ...overrides,
  });
};

/**
 * A tutor record written straight to the model (the service is NOT involved), with a unique tutor code, name and phone.
 * Pass `{ status: 'archived', ... }` etc. to build other states.
 */
const createTutor = (instituteId, overrides = {}) => {
  const n = next();
  return Tutor.create({
    instituteId,
    tutorCode: `TUT-T-${String(n).padStart(4, '0')}`,
    firstName: `Tutor${n}`,
    lastName: 'Test',
    phone: `9${String(200000000 + n).slice(-9)}`,
    ...overrides,
  });
};

/** A tutor ↔ branch assignment row, written straight to the model. */
const createTutorBranchAssignment = (instituteId, tutorId, branchId, overrides = {}) =>
  TutorBranchAssignment.create({ instituteId, tutorId, branchId, ...overrides });

/**
 * Roomy defaults: a plan that does not stand in the way of tests about something else. A missing numeric entitlement means
 * "0 allowed", so a test plan must state every limit it wants the world to fit inside.
 */
const ROOMY_ENTITLEMENTS = Object.freeze({ 'branches.max': 5, 'students.max': 500, 'tutors.max': 50, 'admins.max': 20 });

/**
 * A plan with entitlements, ready to use. Active by default (tests that need drafts pass { status: 'inactive' }).
 * entitlements: wire format, e.g. { 'branches.max': 3, 'ai_assistant.enabled': true, 'students.max': null }
 */
const createPlan = async (overrides = {}, entitlements = ROOMY_ENTITLEMENTS) => {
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

/**
 * Give an institute an effective subscription directly in the database (bypassing the service on purpose: this is test
 * SETUP, not the behaviour under test). Defaults to ACTIVE with a year-long period starting yesterday.
 */
const provisionSubscription = async (instituteId, plan, overrides = {}) => {
  const now = clock.now();
  return Subscription.create({
    instituteId,
    planId: plan._id,
    status: 'active',
    startedAt: addDays(now, -1),
    currentPeriodStart: addDays(now, -1),
    currentPeriodEnd: addDays(now, 364),
    ...overrides,
  });
};

/**
 * A parent record written straight to the model (the service is NOT involved), with a unique name and phone.
 * Pass `{ status: 'archived' }` etc. to build other states.
 */
const createParent = (instituteId, overrides = {}) => {
  const n = next();
  return Parent.create({
    instituteId,
    firstName: `Parent${n}`,
    lastName: 'Test',
    phone: `9${String(200000000 + n).slice(-9)}`,
    ...overrides,
  });
};

/** An ACTIVE guardian relationship written straight to the model (the service is NOT involved). */
const createGuardianLink = (instituteId, studentId, parentId, overrides = {}) =>
  StudentGuardian.create({ instituteId, studentId, parentId, relationshipType: 'OTHER_GUARDIAN', ...overrides });

module.exports = {
  Institute, User, Branch, Membership, Plan, PlanEntitlement, Subscription, Student, AcademicSession, Parent, StudentGuardian, Tutor, TutorBranchAssignment, ROOMY_ENTITLEMENTS,
  createInstitute, createUser, createBranch, createMembership, createStudent, createPlan, provisionSubscription, createAcademicSession,
  createParent, createGuardianLink, createTutor, createTutorBranchAssignment,
};
