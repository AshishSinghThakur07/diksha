# Module 06 — Testing

## Running

```bash
npm test                       # from the repo root (delegates to server)
cd server && npm test          # all suites
cd server && npm test -- security      # only test files whose path contains "security"
npm run lint                   # ESLint 9 over server/ and tests/
cd client && npm run build     # production build of the React client
node tests/tools/mutation-check.js     # "do the tests catch deliberate security bugs?" (slow, manual)
```

Tests use Node's built-in runner (`node:test`) — no Jest/Vitest — against a **real MongoDB**:
`server/scripts/run-tests.js` starts one in-memory `mongod` (via `mongodb-memory-server`), then runs every
`tests/**/*.test.js` file, each in its own throw-away database. It uses a locally installed MongoDB when it finds one
(on `PATH`, under `Program Files/MongoDB/Server/*`, or `MONGOMS_SYSTEM_BINARY`); otherwise the library downloads a
binary on first use. Set `TEST_MONGODB_URI` to use an existing server. Node ≥ 22 is required for the test runner.

Why a real database and not mocks: the guarantees under test (unique indexes, immutability, atomic updates, tenant
scoping, races) only exist inside MongoDB.

## Layout (`tests/`)

| Folder | Content |
| --- | --- |
| `helpers/` | `db` (per-file database, explicit index sync), `api` (real Express app on an ephemeral port, real signed JWT cookies), `factories`, `world` (2 institutes + platform, 5 branches, every role) |
| `unit/` | pure logic: role vocabulary, permission matrix, `decide()`, validators, client ⇄ server validation parity |
| `integration/` | data layer: Branch model constraints, `tenantScope` guard, idempotent migration |
| `api/` | HTTP behaviour: CRUD, lifecycle, members, settings, context/switching |
| `security/` | adversarial: exhaustive authorization matrix, forged credentials, injection, races |
| `tools/` | `mutation-check.js` (not part of `npm test`) |

## What is covered

| Area | Where | Highlights |
| --- | --- | --- |
| Schema, constraints | `integration/branch.model` | every validation rule, per-institute uniqueness of code/slug, single head office, `instituteId`/`createdBy` immutability |
| RLS stand-in | `integration/tenantScope`, `security/…attacks` | every query/aggregate op throws without a tenant, hostile tenant values (`{$ne:null}`) refused, client filters cannot widen scope; same guard on `Membership` |
| Migration replay | `integration/branch.migration` | legacy docs → current schema, **second run changes nothing**, obsolete index dropped, dry run writes nothing |
| Authorization core | `unit/authorization` | role→permission matrix, status gates, tampered/stale membership grants nothing, immutable context |
| Validation | `unit/branch.validation` | server rules, normalization (`+91 98765 43210` → `9876543210`), boundary values, **client ⇄ server parity over a shared corpus** |
| CRUD | `api/branch.crud` | auth, scoping, pagination/search, mass assignment (`instituteId`, `status`, `__proto__` …), error hygiene |
| Lifecycle | `api/branch.lifecycle` | every legal/illegal transition, last-active-branch guard, concurrency (racing requests cannot both win) |
| Membership | `api/branch.members` | role derived from the user, cross-tenant user/branch refused, escalation attempts, stale/tampered/inactive memberships |
| Settings | `api/branch.settings` | inheritance resolution, `null` clears, validation (IANA zone, ISO-4217), status gate |
| Switching | `api/branch.context` | cookie is a hint: forged/stale/revoked/foreign ids ignored, non-admins cannot select non-operational branches |
| **Authorization matrix** | `security/branch.authorization-matrix` | **11 endpoints × 10 callers × 4 targets (440 probes)** against an oracle written from the documented rules; denied requests change nothing; no response leaks `createdBy`/`instituteId`/… |
| Attacks | `security/branch.attacks` | `alg:none`, wrong secret, expired, re-pointed payload, claims in tokens ignored, verb/path tampering, NoSQL operators in params/query/body, prototype pollution, urlencoded bypass, oversized/nested payloads, 12-way create race, platform-admin header abuse, CORS, cookie flags |

## Mutation check

Passing tests only matter if they fail when the code is wrong. `tests/tools/mutation-check.js` injects one deliberate
defect at a time (22 of them: dropping the tenant boundary, the scope filter, the status gate, the tenant plugin,
`immutable`, strict body parsing, the cross-institute user check, the cookie validation, the fail-closed `authorize()`,
…), runs the whole suite, and requires it to go red. The result of the last run is recorded in
[VERIFICATION.md](./VERIFICATION.md).

## Manual / browser verification (done against the real app)

The real API + a seeded in-memory MongoDB (`cd server && npm run dev:demo`) and the Vite dev server were driven in a
browser:

* create (client validation → server round-trip), edit, suspend/activate with confirmation, add member, override a
  setting, branch switching as a multi-branch tutor, URL-guessing another branch → "not found";
* **no horizontal overflow** (`scrollWidth ≤ innerWidth`): all six pages at 320 px, plus list @375, edit @390, members @430,
  list @768, settings @1024, create @1280, list @1440; table on ≥ md, cards below;
* **axe-core** (WCAG 2.0/2.1/2.2 A + AA + best-practice) on list, details (overview, settings, members) and create:
  0 violations after fixing what it first reported (low-contrast small labels in the shell and in "Not provided" text,
  and the user-menu button's accessible name not containing its visible initials);
* dialog behaviour: labelled + described, focus moves in, Tab is trapped, Esc closes, focus returns to the trigger.

## Known gaps

* The client has no unit/component test framework yet (the repo has none). Client logic that matters for correctness
  — validation and payload building — lives in pure modules and is covered by the parity tests; component behaviour
  was verified in the browser as above.
* No Playwright/E2E suite and no installed-PWA/offline testing beyond confirming the build still produces the manifest
  and service worker.
* The in-app navigation guard for unsaved changes is not possible with `<BrowserRouter>` (`useBlocker` needs a data
  router); the form guards tab close / reload (`beforeunload`) and its own Cancel button.
