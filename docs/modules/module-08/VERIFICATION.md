# Module 08 — Verification

**Verified 2026-10-10 on branch `migration/mern-javascript`.** Every line below was measured in this session; commands are given so each can be repeated.

## Final status: **PASS**

No area failed. Two things are explicitly **not done** (an axe-core run and a manual screen-reader pass) and a short list of defects in code
*outside* this module is recorded at the end — three of them were fixed in separate sessions and merged.

| Area | Result |
| --- | :-: |
| Architecture audit | PASS |
| Dashboard services | PASS |
| Role-aware routing | PASS |
| Platform admin dashboard | PASS |
| Institute admin dashboard | PASS |
| Branch admin dashboard | PASS |
| Metric accuracy | PASS |
| Setup checklist | PASS |
| Activity feed | PASS (implemented from real sources) |
| Subscription integration | PASS |
| Authorization | PASS |
| Cross-tenant isolation | PASS |
| Cross-branch isolation | PASS |
| Database RLS (tenant guard) | PASS |
| Performance | PASS |
| Responsive UI | PASS |
| Accessibility | PASS (automated audit + keyboard pass; no screen-reader pass) |
| PWA compatibility | PASS |
| Automated tests | PASS — 1140 / 1140 |
| Type checking | NOT APPLICABLE (plain JavaScript; typed DTOs enforced by a test) |
| Linting | PASS |
| Production build | PASS |
| Documentation | PASS |

## Evidence

### Architecture audit — PASS
[ARCHITECTURE.md](./ARCHITECTURE.md) §1–§3 maps the brief (Next.js / Supabase / TypeScript) onto the MERN repository, lists what exists (Modules 04–07) and
what does not, and records the minimum change for each gap: no institute-profile editor (checklist items derived from data but disabled and left out
of the progress denominator), no institute / branch audit log (activity from real sources only), sidebar links to routes that do not exist (now
disabled "Soon" items). **No new collection, no migration, no new dependency** (`git diff ae9cc9a..HEAD` touches no `package.json` or lockfile).

### Dashboard services — PASS
`services/dashboard.service.js` (+ `dashboard.checklist.js`, `dashboard.activity.js`, `dashboard.routes.js`, `dashboard.types.js`). Each entry point
authorizes first, composes the existing Module 06 / 07 services, and returns a fixed DTO built field by field. The DTOs are JSDoc typedefs and
`dashboard.service.test.js` requires each typedef to list exactly the keys of the real response (and every typedef to be used).
`node server/scripts/run-tests.js dashboard.service.test` → 38 / 38.

### Role-aware routing — PASS
`GET /api/dashboard` resolves from the AccessContext; the client entry `/dashboard` navigates only to paths from its own table. Checked in the
browser: owner → `/institute/dashboard`, branch administrator → `/branch/dashboard`, platform administrator → `/platform/dashboard`, teacher stays
on the `/dashboard` placeholder; an owner at `/platform/dashboard` sees "This area is for platform administrators"; no redirect loops (a refused
dashboard is an explanation, never a redirect). `dashboard.routing.test.js` 27 / 27.

### Platform admin dashboard — PASS
Counts only (institutes, branches, subscriptions by status and by plan, institutes without a subscription, trials ending, needs-attention buckets,
alerts only when true). No institute is named: asserted in the service test, the performance test (platform body under 4 KB, no names) and in the
browser (no institute name or e-mail anywhere on the page). Seeded data: 3 institutes, 3 branches, 2 current subscriptions, 1 without.

### Institute admin dashboard — PASS
Branch counts and overview (≤ 5, head office first), institute profile ("Not set" for empty fields), subscription and plan usage from the Module 07
services, setup checklist, activity, shortcuts. Checked for two seeded institutes (active plan; free trial with "14 days left … ends Oct 24, 2026").

### Branch admin dashboard — PASS
Status / team size / type / created, branch details, configuration with the source of each setting, activity, shortcuts, explained empty states.
Checked: a branch administrator sees only their branch; an owner can open a second branch with `?branch=`; another institute's branch id shows only
"We could not find that"; a malformed id reads the same.

### Metric accuracy — PASS
Every figure has one authoritative source ([METRICS.md](./METRICS.md)). Counts are checked against hand-built data (`dashboard.service.test.js`);
the platform buckets are mutually exclusive; a figure that cannot be produced is `null` / `available: false` and shown as "Unavailable", never as 0
(`formatCount` refuses anything that is not a non-negative integer). No fake or estimated metric exists: the only derived number on screen is the share
of a count in its own total, from two real counts.

### Setup checklist — PASS
Pure function of persisted data (`dashboard.logic.test.js`); progress = complete ÷ (complete + incomplete *available* items); steps nobody can act
on yet are excluded from the denominator (mutation-checked); every item carries its evidence; it never requires multiple branches; localization is
deliberately not an item. In the browser: "3 of 4 steps complete", status readable without colour, a progress bar with value text.

### Activity feed — **PASS (implemented)**
Built only from real sources: `subscription_events` (institute audience) and branch creation timestamps. There is no institute / branch audit log, so
nothing else is claimed. A missing timestamp can never become 1 January 1970 (a bug the tests caught, and a mutation now guards). Unavailable and
empty states are distinct and labelled.

### Subscription integration — PASS
`getCurrentSubscription` / `getEntitlementsView` / `getSubscriptionEvents` are reused, not reimplemented. The DTO carries no price and no payment
data (asserted for the branch dashboard; absent from the institute DTO by construction). Reuses the subscription page's `UsageMeter`. No payment is
built or offered.

### Authorization — PASS
Four layers: route gate, service check, tenant/branch scope, UI (convenience only). `dashboard.authorization-matrix.test.js` 13 / 13 (every route read
from the router × every actor × GET / HEAD / other methods); `dashboard.service-authorization.test.js` 23 / 23 (each layer refuses alone; refused
calls issue zero queries; deny by default for malformed contexts). Mutation check: removing any gate, any grant change, or the support-header
removal is caught (26 / 26).

### Cross-tenant isolation — PASS
`dashboard.rls.test.js` differential: growing institute B (branches, members, a suspended branch) and adding institute C leaves institute A's three
dashboards byte-identical, while changing A's own data does change them. Attacks test: a foreign branch id and a missing one return the identical
404 body.

### Cross-branch isolation — PASS
A branch administrator never receives a sibling branch (service test, attacks test: sibling and missing branch have identical 404 bodies; the
active-branch cookie is a hint that is re-validated against real grants).

### Database RLS — PASS
MongoDB has no row-level security; the equivalent is the `tenantScope` plugin (a query that does not name its tenant throws). Static checks: the
bypass (`.unscoped()`, `skipTenantScope`) appears only inside `getPlatformDashboard`, after `assertCan(dashboard.platform)`; every `byTenant(…)` /
aggregate tenant option receives `access.instituteId`; no dashboard file contains a write; the controller reads only `req.query.branch`, the cookie
hint and what `resolveAccess` attached. `dashboard.rls.test.js` 17 / 17.

### Performance — PASS
Measured Mongoose operations per request: **platform 11, institute 14, branch 3** — identical for 3 and 253 branches and for 3 and 63 institutes (no
N+1); every document read carries a limit (the page's own lists: 5 and 10); the institute body with 250 branches is under 12 KB; a large institute is
answered in under 3 s (loose bound). `dashboard.performance.test.js` 14 / 14. Nothing is cached server-side; every response is `Cache-Control: no-store`.

### Responsive UI — PASS
Each dashboard checked in the browser at **320, 375, 390, 430, 768, 1024, 1280, 1440 px** (institute also 1920): no horizontal overflow, exactly one
`h1`, content rendered, touch targets ≥ 32 px (quick actions 46 px; stretched card links cover their card).

### Accessibility — PASS (with the limits stated)
`tests/tools/a11y-audit.browser.js` (accessible names, headings, landmarks, ids, labelled references, contrast from rendered colours): **0 findings**
on the platform, institute and branch dashboards, the not-for-your-role state, the not-found state, and the tutor placeholder. The audit **found two
real defects**, fixed and covered by static tests: a page with no `h1`, and an `h1 → h3` heading jump. A keyboard pass: all 17 focusable controls on
the institute dashboard show a focus indicator in a logical order; a skip link (added; visible on focus, moves focus to `<main>`, URL unchanged);
the refresh button keeps focus while it works and announces "Refreshing the dashboard" / "Dashboard updated". Loading states are `aria-busy`
skeletons; progress bars are named with value text; status is never colour alone. **Not done:** axe-core, a manual screen-reader pass.

### PWA compatibility — PASS
Production build under `vite preview`: the service worker is active and controls the page, the manifest is valid (standalone, 3 icons), the dashboard
renders under it, and after real dashboard requests Cache Storage holds only the 9 precached static assets — **no `/api/` entry, no dashboard**.
An explicit `NetworkOnly` rule for `/api/dashboard` was added (Workbox ignores `Cache-Control: no-store`, and the generic `https://api.` rule would
otherwise store personal data if the API ever lived on such a host); a test evaluates the real rule.

### Automated tests — PASS
`npm test` → **1140 tests, 1140 pass, 0 fail, 0 todo** (baseline before the module: 925). 209 are Module 08 tests, 6 are the CORS follow-up. Mutation
check: **26 / 26 Module 08 mutations caught** (23 on the first run; the 3 survivors exposed real test gaps, now closed). See [TESTING.md](./TESTING.md).

### Type checking — NOT APPLICABLE
There is no TypeScript and no `tsc` in this repository. The typed contract is `dashboard.types.js` (JSDoc), enforced by a test.

### Linting — PASS
`npm run lint` (eslint over `server/src`, `server/scripts`, `server/seeds`, `tests`) → no errors, no warnings. The client's own `npm --prefix client run
lint` cannot run (`eslint` is not installed in `client/` — pre-existing, listed below).

### Production build — PASS
`npm --prefix client run build` → built; PWA `generateSW`, 13 precached entries.

### Dependencies and secrets — PASS (pre-existing findings noted)
`npm --prefix server audit --omit=dev` → 0 vulnerabilities. `npm --prefix client audit --omit=dev` → 2 moderate (react-router / react-router-dom
6.x; fix is a breaking upgrade to 7.x) — **pre-existing, lockfile unchanged by this module**; the dashboards' `safePath` guard rejects backslashes,
the vector of the "open redirect via backslash in `<Link>`" advisory. The repository root has no lockfile, so there is nothing to audit there.
A scan of everything this module added found no secret-like value; no `.env`, key, dump or temporary file is tracked (only the two pre-existing
`.env.example` templates). The temporary copy of the audit script used in the browser was removed before every commit.

### Documentation — PASS
README, ARCHITECTURE (+ §9 as built), METRICS, ACCESS_MATRIX, API, TESTING and this file; `docs/prompts/AI_PROJECT_CONTEXT.md` updated (v1.5).

## What changed in shared code (and why)

| Change | Why |
| --- | --- |
| `permissions.js`: three `dashboard.*` permissions | the new gates (kept out of the branch / subscription permission sets) |
| `navigation.jsx`, `SidebarNav.jsx`, `implementedRoutes.js` | sidebar items whose route does not exist are disabled "Soon" items; each role's Overview points at its dashboard |
| `FeedbackDisplay.jsx` (`EmptyState`): optional `headingLevel` (default 3) | found by the audit: no `h1` / `h1 → h3`; every other screen is unchanged |
| `DashboardLayout.jsx`: skip link, `id` on `<main>`; `SidebarNav`: labelled `<nav>` | keyboard users could not bypass the sidebar (WCAG 2.4.1) |
| `PlatformOnly.jsx`: the state is the page's `h1` | audit |
| `vite.config.js`: network-only rule for `/api/dashboard` | personal data must never be stored by the service worker |
| old `pages/DashboardPage.jsx` → `RolePlaceholder` | tutors / students / parents keep exactly the placeholder they had |

## Known follow-ups (outside this module)

Found while verifying; **fixed** in separate sessions and merged after this module's tests were written:

| Finding | Where | Status |
| --- | --- | --- |
| a validly signed token with a future `nbf` returned **500** instead of 401 | `middleware/error.middleware.js` | **fixed** (`810be64`) |
| a token whose `id` claim is an operator object (`{ "$ne": null }`) authenticated as the first user (needs the signing secret, so defence in depth) | `middleware/auth.middleware.js` | **fixed** (`810be64`) |
| a request from a disallowed CORS origin returned **500** instead of 403 | `app.js` | **fixed** (`a131ae3`, with `cors.origin.test.js`) |

**Still open** (pre-existing, not part of Module 08):

* No institute-profile / contact editor and no institutes list screen — the matching checklist items and the platform "View institutes" shortcut
  are disabled and say so.
* `client/` has no working lint (`eslint` is not installed there).
* `npm audit` on the client: react-router 6.x (breaking upgrade needed).
* The generic service-worker rule `https://api.*` → `NetworkFirst` (24 h) would store *every other* personal API response if the API ever moved to
  such a host; the client currently calls the relative `/api`, so it never matches. Recommended: make all of `/api/` network-only.
* With `NODE_ENV=development` the error handler includes stack traces in 5xx bodies (never in production).
* No rate limiting or security-headers middleware yet.
* axe-core and a manual screen-reader pass.
