// tests/tools/mutation-check.js
// "Do the security tests actually catch security bugs?"
//
// Applies one deliberate defect at a time to the server source, runs the test suite, and requires it to FAIL.
// The original file is always restored (even on Ctrl-C). Run it manually:
//
//     node tests/tools/mutation-check.js            # all mutations
//     node tests/tools/mutation-check.js scope      # only mutations whose name contains "scope"
//
// Not part of `npm test` (it re-runs the suite once per mutation).

const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const SERVER = path.resolve(__dirname, '../../server');
const SRC = path.join(SERVER, 'src');

// Deliberately NOT mutated: "createBranch reads body.instituteId" and "assignBranchMember reads body.role". They are
// equivalent mutants — the strict zod schemas reject those keys with a 400 before the changed line can run (that
// rejection IS the control, and is covered by the mass-assignment / escalation tests).
const MUTATIONS = [
  {
    name: 'decide(): ignore branch scope (branch admins can reach sibling branches)',
    file: 'authorization/accessContext.js',
    from: "if (!access.isInstituteWide && !access.branchGrants.has(String(branch._id))) {",
    to: 'if (false) {',
  },
  {
    name: 'decide(): ignore tenant boundary',
    file: 'authorization/accessContext.js',
    from: 'if (String(branch.instituteId) !== String(access.instituteId)) {',
    to: 'if (false) {',
  },
  {
    name: 'decide(): drop the status gate (suspended/archived branches stay writable)',
    file: 'authorization/accessContext.js',
    from: 'if (WRITE_PERMISSIONS.has(permission)) {',
    to: 'if (false) {',
  },
  {
    name: 'scope filter: list every branch of the institute for everyone',
    file: 'authorization/accessContext.js',
    from: "return { _id: { $in: [...access.branchGrants.keys()] } };",
    to: 'return {};',
  },
  {
    name: 'membership grants: accept a role that differs from the user’s own role',
    file: 'authorization/accessContext.js',
    from: 'if (toCanonicalRole(m.role) !== role) continue;',
    to: '',
  },
  {
    name: 'membership grants: accept inactive memberships',
    file: 'authorization/accessContext.js',
    from: "if (m.status !== 'active') continue;",
    to: '',
  },
  {
    name: 'permissions: BRANCH_ADMIN may archive branches',
    file: 'authorization/permissions.js',
    from: '    PERMISSIONS.BRANCH_READ_MEMBERS,\n  ]),',
    to: '    PERMISSIONS.BRANCH_READ_MEMBERS,\n    PERMISSIONS.BRANCH_ARCHIVE,\n  ]),',
  },
  {
    name: 'permissions: tutors may update branches',
    file: 'authorization/permissions.js',
    from: '[ROLES.TUTOR]:   new Set(READ_ONLY),',
    to: '[ROLES.TUTOR]:   new Set([...READ_ONLY, PERMISSIONS.BRANCH_UPDATE]),',
  },
  {
    name: 'access middleware: honour X-Institute-Id for every role',
    file: 'middleware/access.middleware.js',
    from: 'if (role !== ROLES.SUPER_ADMIN) return own;',
    to: '',
  },
  {
    name: 'tenant guard: Branch model loses the tenantScope plugin',
    file: 'models/Branch.js',
    from: 'branchSchema.plugin(tenantScope);',
    to: '',
  },
  {
    name: 'tenant guard: Membership model loses the tenantScope plugin',
    file: 'models/Membership.js',
    from: 'membershipSchema.plugin(tenantScope);',
    to: '',
  },
  {
    name: 'tenant guard: plugin no longer wraps the filter (client filter can widen scope)',
    file: 'utils/schema/tenantScope.js',
    from: 'this.setQuery({ $and: [{ [field]: tenant }, this.getFilter()] });',
    to: 'this.setQuery({ ...this.getFilter(), [field]: this.getFilter()[field] || tenant });',
  },
  {
    name: 'schema: instituteId is no longer immutable',
    file: 'models/Branch.js',
    from: "      required: [true, 'Institute ID is required'],\n      immutable: true,",
    to: "      required: [true, 'Institute ID is required'],",
  },
  {
    name: 'validator: create body accepts unknown fields (mass assignment)',
    file: 'validators/branch.validator.js',
    from: 'const createBranchSchema = z.strictObject({',
    to: 'const createBranchSchema = z.object({',
  },
  {
    name: 'service: lifecycle skips the "last active branch" guard',
    file: 'services/branch.service.js',
    from: 'if (!anotherActive) {',
    to: 'if (false) {',
  },
  {
    name: 'service: members can be assigned from another institute',
    file: 'services/branchMember.service.js',
    from: 'User.findOne({ _id: userId, instituteId: access.instituteId })',
    to: 'User.findOne({ _id: userId })',
  },
  {
    name: 'context: the cookie hint is trusted without validation',
    file: 'services/branchContext.service.js',
    from: '    if (hinted && canSelect(access, hinted)) return String(hinted._id);',
    to: '    if (hinted) return String(hinted._id);\n    return hint;',
  },
  {
    name: 'policy: out-of-scope branches answer 403 instead of 404',
    file: 'services/branch.policy.js',
    from: "    case REASONS.OUT_OF_SCOPE:\n      throw AppError.notFound('Branch not found.');",
    to: "    case REASONS.OUT_OF_SCOPE:\n      throw AppError.forbidden();",
  },
  {
    name: 'authorize(): fail open again',
    file: 'middleware/auth.middleware.js',
    from: 'if (!role || !roles.includes(role)) {',
    to: 'if (false) {',
  },
  // ── Module 07: SaaS subscription foundation (run with: node tests/tools/mutation-check.js m07) ──
  {
    name: "m07 permissions: INSTITUTE_ADMIN may manage plans",
    file: "authorization/permissions.js",
    from: "    SAAS.SUBSCRIPTION_REQUEST_CHANGE,\n    SAAS.ENTITLEMENT_READ,\n  ]),\n  [ROLES.BRANCH_ADMIN]: new Set([",
    to: "    SAAS.SUBSCRIPTION_REQUEST_CHANGE,\n    SAAS.ENTITLEMENT_READ,\n    SAAS.PLAN_MANAGE,\n  ]),\n  [ROLES.BRANCH_ADMIN]: new Set([",
  },
  {
    name: "m07 permissions: INSTITUTE_ADMIN may run the platform-only subscription actions",
    file: "authorization/permissions.js",
    from: "    SAAS.SUBSCRIPTION_REQUEST_CHANGE,\n    SAAS.ENTITLEMENT_READ,\n  ]),\n  [ROLES.BRANCH_ADMIN]: new Set([",
    to: "    SAAS.SUBSCRIPTION_REQUEST_CHANGE,\n    SAAS.ENTITLEMENT_READ,\n    SAAS.SUBSCRIPTION_MANAGE,\n  ]),\n  [ROLES.BRANCH_ADMIN]: new Set([",
  },
  {
    name: "m07 permissions: BRANCH_ADMIN may read the subscription (billing data)",
    file: "authorization/permissions.js",
    from: "    SAAS.ENTITLEMENT_READ, // may see what the plan allows; never billing",
    to: "    SAAS.ENTITLEMENT_READ, // may see what the plan allows; never billing\n    SAAS.SUBSCRIPTION_READ,",
  },
  {
    name: "m07 access middleware: requirePermission fails open",
    file: "middleware/access.middleware.js",
    from: "if (!roleHasPermission(req.access.role, permission)) {",
    to: "if (false) {",
  },
  {
    name: "m07 gating: a feature stays on after the subscription ended",
    file: "subscription/gating.js",
    from: "!!ctx && ctx.active && isBooleanKey(key)",
    to: "!!ctx && isBooleanKey(key)",
  },
  {
    name: "m07 gating: limits stay available after the subscription ended",
    file: "subscription/gating.js",
    from: "if (!ctx || !ctx.active || !isNumberKey(key)) return 0;",
    to: "if (!ctx || !isNumberKey(key)) return 0;",
  },
  {
    name: "m07 gating: unknown usage allows the action instead of denying it",
    file: "subscription/gating.js",
    from: "{ ...base, limit, allowed: false, reason: 'USAGE_UNKNOWN' }",
    to: "{ ...base, limit, allowed: true, reason: null }",
  },
  {
    name: "m07 gating: off-by-one lets one more than the limit through",
    file: "subscription/gating.js",
    from: "const allowed = used + requested <= limit;",
    to: "const allowed = used + requested <= limit + 1;",
  },
  {
    name: "m07 gating: the subscription context is read across tenants",
    file: "subscription/gating.js",
    from: "]).option({ tenantId: instituteId });",
    to: "]).option({ skipTenantScope: true });",
  },
  {
    name: "m07 entitlements: a limit the plan does not mention becomes unlimited",
    file: "subscription/entitlements.js",
    from: "limit: row && Number.isInteger(row.limit) && row.limit >= 0 ? row.limit : 0",
    to: "limit: row && Number.isInteger(row.limit) && row.limit >= 0 ? row.limit : null",
  },
  {
    name: "m07 entitlements validator: a __proto__ key is dropped silently again (zod record)",
    file: "validators/plan.validator.js",
    from: "entitlements: z.custom((v) => v !== null && typeof v === 'object' && !Array.isArray(v), 'Entitlements must be an object.'),",
    to: "entitlements: z.record(z.string(), z.unknown(), 'Entitlements must be an object.'),",
  },
  {
    name: "m07 state: the trial runs one instant too long",
    file: "subscription/state.js",
    from: "if (trialEnd && now >= trialEnd) {",
    to: "if (trialEnd && now > trialEnd) {",
  },
  {
    name: "m07 lifecycle: an expired subscription may be reactivated",
    file: "subscription/lifecycle.js",
    from: "[S.EXPIRED]:   Object.freeze([]),",
    to: "[S.EXPIRED]:   Object.freeze([S.ACTIVE]),",
  },
  {
    name: "m07 service: assigning a plan needs no permission",
    file: "services/subscription.service.js",
    from: "const assignSubscription = async (access, body) => {\n  assertCan(access, PERMISSIONS.SUBSCRIPTION_MANAGE);",
    to: "const assignSubscription = async (access, body) => {",
  },
  {
    name: "m07 service: cancelling needs no permission",
    file: "services/subscription.service.js",
    from: "const cancelSubscription = async (access, body) => {\n  assertCan(access, PERMISSIONS.SUBSCRIPTION_CANCEL);",
    to: "const cancelSubscription = async (access, body) => {",
  },
  {
    name: "m07 service: the cross-tenant listing needs no permission",
    file: "services/subscription.service.js",
    from: "const listSubscriptions = async (access, query = {}) => {\n  assertCan(access, PERMISSIONS.SUBSCRIPTION_MANAGE);",
    to: "const listSubscriptions = async (access, query = {}) => {",
  },
  {
    name: "m07 service: institutes can start a trial on a hidden (draft / archived) plan",
    file: "services/subscription.service.js",
    from: "if (!plan || (plan.status !== PLAN_STATUS.ACTIVE && !isPlatform(access))) throw AppError.notFound('Plan not found.');",
    to: "if (!plan) throw AppError.notFound('Plan not found.');",
  },
  {
    name: "m07 plan service: a plan in use can be repriced",
    file: "services/plan.service.js",
    from: "if (inUse && touched.length > 0) {",
    to: "if (false) {",
  },
  {
    name: "m07 plan service: institutes see draft and archived plans",
    file: "services/plan.service.js",
    from: "    filter.status = PLAN_STATUS.ACTIVE; // institutes only ever see what is on offer",
    to: "",
  },
  {
    name: "m07 validator: subscription bodies accept unknown fields (plan / status smuggling)",
    file: "validators/subscription.validator.js",
    from: "const planBodySchema = z.strictObject({ planId: objectIdSchema });",
    to: "const planBodySchema = z.object({ planId: objectIdSchema });",
  },
  {
    name: "m07 events service: institutes see the platform's internal notes",
    file: "services/subscriptionEvents.service.js",
    from: "return { ...base, reason: kind === 'institute' ? e.reason || '' : '' };",
    to: "return { ...base, reason: e.reason || '' };",
  },
  {
    name: "m07 events service: the history is read across tenants",
    file: "services/subscriptionEvents.service.js",
    from: "SubscriptionEvent.find({}).byTenant(access.instituteId).sort({ createdAt: -1, _id: -1 })",
    to: "SubscriptionEvent.find({}).unscoped().sort({ createdAt: -1, _id: -1 })",
  },
  {
    name: "m07 tenant guard: Subscription model loses the tenantScope plugin",
    file: "models/Subscription.js",
    from: "subscriptionSchema.plugin(tenantScope);",
    to: "",
  },
  {
    name: "m07 tenant guard: SubscriptionEvent model loses the tenantScope plugin",
    file: "models/SubscriptionEvent.js",
    from: "subscriptionEventSchema.plugin(tenantScope);",
    to: "",
  },
  {
    name: "m07 audit: SubscriptionEvent is no longer append-only",
    file: "models/SubscriptionEvent.js",
    from: "subscriptionEventSchema.plugin(appendOnly);",
    to: "",
  },
  {
    name: "m07 usage: archived branches still count against the plan",
    file: "subscription/usage.js",
    from: "Branch.countDocuments({ status: { $ne: 'archived' } })",
    to: "Branch.countDocuments({})",
  },
  {
    name: "m07 branches: creation ignores the plan limit",
    file: "services/branch.service.js",
    from: "  await assertCapacity(access, 'branches.max', 1); // permission says WHO may create; the plan says whether there is room",
    to: "",
  },
  {
    name: "m07 branches: the post-write verification is gone (a race can exceed the limit)",
    file: "services/branch.service.js",
    from: "  if (count > limit) {\n    await rollback();",
    to: "  if (false) {\n    await rollback();",
  },
  {
    name: 'error handler: leak internals of unexpected failures',
    file: 'middleware/error.middleware.js',
    from: "if (isUnexpected && process.env.NODE_ENV !== 'development') {",
    to: 'if (false) {',
  },
];

// The Module 07 mutations only need the test files that can plausibly notice them (the run-tests.js path filters), which keeps
// a run to about a minute per mutation instead of the whole suite (~3 min). The subsets are deliberately generous: a mutation
// that none of them notices is reported as SURVIVED and the subset is widened. Pass --full to run everything for every mutation.
const FULL = process.argv.includes('--full');
const M07_SUBSETS = [
  [/^m07 (permissions|access middleware)/, ['subscription.authorization-matrix', 'saas.service-authorization', 'subscription.attacks', 'authorization.test', 'entitlements.view']],
  [/^m07 gating/, ['gating', 'usage', 'rls']],
  [/^m07 entitlements:/, ['entitlements', 'gating', 'plan.management', 'planEntitlement']],
  [/^m07 entitlements validator/, ['subscription.attacks', 'plan.management']],
  [/^m07 (state|lifecycle)/, ['subscription.lifecycle', 'gating', 'subscription.events']],
  [/^m07 service: .*(permission|trial)/, ['saas.service-authorization', 'subscription.authorization-matrix', 'subscription.attacks', 'subscription.lifecycle']],
  [/^m07 plan service/, ['plan.management', 'subscription.attacks', 'authorization-matrix', 'saas.service-authorization']],
  [/^m07 validator/, ['subscription.attacks', 'subscription.lifecycle', 'subscription.events']],
  [/^m07 events service/, ['subscription.events', 'subscription.attacks', 'rls']],
  [/^m07 (tenant guard|audit)/, ['subscription.rls', 'subscription.model', 'subscription.events', 'subscription.attacks']],
  [/^m07 usage/, ['usage', 'gating.branches']],
  [/^m07 branches/, ['gating.branches', 'branch.crud', 'branch.attacks', 'subscription.rls']],
];
const M07_DEFAULT = ['subscription', 'plan', 'gating', 'entitlement', 'usage'];
for (const m of MUTATIONS) {
  if (!m.name.startsWith('m07') || FULL) continue;
  const subset = M07_SUBSETS.find(([re]) => re.test(m.name));
  m.tests = subset ? subset[1] : M07_DEFAULT;
}

const filter = process.argv.slice(2).find((a) => !a.startsWith('--'));
const selected = filter ? MUTATIONS.filter((m) => m.name.toLowerCase().includes(filter.toLowerCase())) : MUTATIONS;

const originals = new Map();
const restore = () => {
  for (const [file, content] of originals) fs.writeFileSync(file, content);
  originals.clear();
};
process.on('SIGINT', () => { restore(); process.exit(130); });
process.on('exit', restore);

const results = [];
for (const m of selected) {
  const file = path.join(SRC, m.file);
  const original = fs.readFileSync(file, 'utf8');
  // Git for Windows may check files out with CRLF: match multi-line patterns in the file's own line ending
  const eol = original.includes('\r\n') ? '\r\n' : '\n';
  const from = m.from.replace(/\r?\n/g, eol);
  const to = m.to.replace(/\r?\n/g, eol);
  if (!original.includes(from)) {
    const stale = { name: m.name, outcome: 'STALE (pattern not found — update the mutation)' };
    results.push(stale);
    console.log(`${stale.outcome.padEnd(34)} ${m.name}`); // never silent: a stale mutation tests nothing
    continue;
  }
  originals.set(file, original);
  fs.writeFileSync(file, original.replace(from, () => to));

  const run = spawnSync(process.execPath, ['scripts/run-tests.js', ...(m.tests || [])], { cwd: SERVER, encoding: 'utf8', timeout: 240000 });
  restore();

  const out = `${run.stdout}\n${run.stderr}`;
  const failMatch = out.match(/ℹ fail (\d+)/);
  const failed = failMatch ? Number(failMatch[1]) : null;
  results.push({
    name: m.name,
    outcome: run.status !== 0 ? `CAUGHT (${failed === null ? 'suite crashed' : `${failed} failing tests`})` : 'SURVIVED  <-- the tests did not notice',
  });
  console.log(`${results[results.length - 1].outcome.padEnd(34)} ${m.name}`);
}

const survived = results.filter((r) => r.outcome.startsWith('SURVIVED') || r.outcome.startsWith('STALE'));
console.log(`\n${results.length - survived.length}/${results.length} mutations caught.`);
if (survived.length) {
  console.log('Problems:');
  survived.forEach((r) => console.log(`  - ${r.name}: ${r.outcome}`));
  process.exit(1);
}
