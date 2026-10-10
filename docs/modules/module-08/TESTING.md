# Module 08 — Testing

All commands run from the repository root. Tests use `node:test` against a **real in-memory MongoDB** (no mocked database), an injectable
clock and the shared multi-tenant "world" (`tests/helpers/world.js`: institutes A, B and a platform institute; owners, branch administrators,
a tutor, a student, a parent and a platform administrator).

```bash
npm test                                          # everything (1140 tests, ~3 minutes)
node server/scripts/run-tests.js dashboard        # only the Module 08 tests (path-substring filter)
node server/scripts/run-tests.js dashboard.rls    # one file
npm run lint                                      # the static check (there is no TypeScript, so no type check — see below)
npm --prefix client run build                     # production build + service worker
node tests/tools/mutation-check.js m08            # the Module 08 mutation check (~50 minutes; not part of `npm test`)
```

## Inventory

Every Module 08 test file, by layer. Counts are from the final run.

| Layer | File | Tests | What it proves |
| --- | --- | ---: | --- |
| unit | `tests/unit/dashboard.logic.test.js` | 21 | pure rules: the setup checklist (every item, the progress denominator), the activity merge (order, cap, no invented timestamps), the registry of client destinations |
| unit | `tests/unit/dashboard.client-logic.test.js` | 37 | client logic with no browser: dashboard paths = what the server resolves; every link a dashboard can emit is a route `App.jsx` defines; the sidebar never links to a route that does not exist; presentation helpers never invent (`safePath`, `branchPath`, shares, "not set"); static accessibility invariants; the service-worker rule |
| integration | `tests/integration/dashboard.service.test.js` | 38 | the service layer against real data: every metric P1–P8 / I1–I7 / B1–B5, isolation, degraded sections, authorization per entry point, and **the JSDoc typedefs are exactly the DTOs** |
| integration | `tests/integration/dashboard.performance.test.js` | 14 | no N+1 (same operations for 3 and 253 branches, 3 and 63 institutes), query budgets, bounded reads, small responses |
| api | `tests/api/dashboard.routing.test.js` | 27 | role-aware routing over HTTP, per-endpoint permission, nothing the browser sends changes whose dashboard it is, suspended / deleted / deactivated cases |
| security | `tests/security/dashboard.authorization-matrix.test.js` | 13 | every route (read from the router) × every actor; HEAD; every other method; structural gate check |
| security | `tests/security/dashboard.service-authorization.test.js` | 23 | route gate and service check each refuse alone; refused calls issue zero queries; malformed / forged contexts |
| security | `tests/security/dashboard.rls.test.js` | 17 | tenant isolation: static bypass allow-list + differential |
| security | `tests/security/dashboard.attacks.test.js` | 19 | injection, pollution, forged sessions, enumeration, response hygiene, concurrency, spoofed headers |
| security (shared code) | `tests/security/cors.origin.test.js` | 6 | a foreign origin is a 403 (added with the CORS follow-up) |
| helpers | `tests/helpers/queryLog.js` | — | records Mongoose operations for the zero-query and N+1 tests |

**209** Module 08 tests (+ 6 CORS). The repository baseline before the module was 925 tests; the final full run is **1140 tests, 0 failing, 0 todo**.

Also updated: `tests/unit/authorization.test.js` (the new permissions), `tests/api/branch.context.test.js` (`dashboard.branch` in the permission
hint), `tests/security/subscription.rls.test.js` (the platform dashboard is an allow-listed user of the tenant-guard bypass).

## How the tests avoid proving nothing

* **Real database, real HTTP.** The API tests start the actual Express app and send signed-JWT cookies — routing, cookies, middleware and the error
  handler are all exercised.
* **Controls that can fail.** The "zero queries" assertions are paired with a test that a served call *does* record queries; the differential
  isolation test is paired with one showing that changing the tenant's own data *does* change its dashboards.
* **Read from the code, not written beside it.** The route list of the matrix test comes from the router's stack; the typedef test parses
  `dashboard.types.js`; the client-route tests parse `client/src/App.jsx`; the service-worker test evaluates the rule in `vite.config.js`.
* **A table that must stay complete.** Each of those tests also asserts it covered everything (all routes, every exported dashboard service, every
  typedef, every nav item), so adding something without testing it fails.
* **Mutation check.** `tests/tools/mutation-check.js` applies one deliberate defect at a time to the server source and requires the tests to fail.
  26 Module 08 mutations: permission grants (4), the route gate (2), the support header, the `no-store` header, each service's own permission check
  (3), routing, two tenant-guard bypasses, a trusted supplied institute, an unchecked `?branch=`, the team-size guard, "operational", two quick
  actions, alerts at zero, the trial window, head-office ordering, the epoch timestamp, the activity cap, and the checklist denominator.
  **First run: 23 caught, 3 survived** — and each survivor was a real gap in the tests (nothing asserted a suspended branch is not operational; an
  ended trial counted as "ending soon" unnoticed; the team-size guard was unreachable through the real role table). They now have tests; **all 26
  are caught**. The tool no longer counts a timed-out run as "caught".

## Type checking

**Not applicable: the project is plain JavaScript and has no `tsc`.** The typed contract is `server/src/services/dashboard.types.js` (JSDoc
typedefs for every DTO), made binding by a test that requires each typedef to list *exactly* the keys of the real response and every typedef to be
used. `npm run lint` is the static check.

## Browser verification (procedure)

These are not in `npm test` (they need a browser); the results are in [VERIFICATION.md](./VERIFICATION.md).

1. Start the demo API (`server/scripts/dev-demo.js`, seeded with `owner@insta…`, `admin@insta…`, `teacher@insta…`, `owner@instb…`,
   `platform@diksha…`; dev-only password in the seed file) and the client (`vite`, or `vite preview` for the production build).
2. Sign in as each role; open `/dashboard` and check where it lands; open the other dashboards' URLs and check the "not for your role" state.
3. **Accessibility:** paste `tests/tools/a11y-audit.browser.js` (a dependency-free audit: accessible names, headings, landmarks, ids, labelled
   references, contrast computed from rendered colours) on every dashboard and every non-happy state. Then a keyboard pass: focus every control and
   check a visible focus indicator and a logical order; test the skip link.
4. **Responsive:** 320, 375, 390, 430, 768, 1024, 1280 and 1440 px (+1920): no horizontal overflow, one `h1`, content rendered.
5. **PWA:** production build under `vite preview`: the service worker is active and controls the page; after real dashboard requests Cache Storage
   holds only the precached static assets.

Not done, and said so: an axe-core run and a manual screen-reader pass (no dependency was added for this module).
