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
  {
    name: 'error handler: leak internals of unexpected failures',
    file: 'middleware/error.middleware.js',
    from: "if (isUnexpected && process.env.NODE_ENV !== 'development') {",
    to: 'if (false) {',
  },
];

const filter = process.argv[2];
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
  if (!original.includes(m.from)) {
    results.push({ name: m.name, outcome: 'STALE (pattern not found — update the mutation)' });
    continue;
  }
  originals.set(file, original);
  fs.writeFileSync(file, original.replace(m.from, m.to));

  const run = spawnSync(process.execPath, ['scripts/run-tests.js'], { cwd: SERVER, encoding: 'utf8', timeout: 240000 });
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
