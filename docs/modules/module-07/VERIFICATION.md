# Module 07 Verification

> SaaS Subscription Foundation — verified on 2026-10-10 on branch `migration/mern-javascript`.
> Evidence is reproducible: every row names the command or test that proves it. Nothing here is "PASS because it builds".

**Commands run for this report**

| Command | Result |
| --- | --- |
| `npm run lint` (server, seeds, scripts, tests) | clean |
| `npm test` (server + `tests/`, real in-memory MongoDB) | **839 tests in 158 suites, 0 failures** |
| `cd client && npm run build` (production build + PWA service worker) | passes |
| `node tests/tools/mutation-check.js m07` | **28 / 28 Module 07 mutations caught** (first run 20 / 27; the gaps were closed, see *Security*) |
| `node server/scripts/verify-subscription-data.js` (integrity audit; also proven by `tests/integration/saas.database.test.js`) | PASS on a healthy database; all 27 injected corruptions detected |
| `npm audit` | no vulnerability introduced by this module (Module 07 added **no dependency**); see *Build* below |
| secrets scan of tracked files | clean (only the `YOUR_PASSWORD` placeholder in `server/.env.example`) |

`typecheck` does not exist: the project is plain JavaScript (the brief's `npm run typecheck` has no equivalent here); `npm run lint` is the static check.

---

## SaaS Architecture
**PASS** — Plan → Entitlements → Subscription → Usage → Feature access are separate concepts with their own models, services and tests
(ARCHITECTURE.md §2–§4). Plan never holds subscription state; subscription only *references* a plan; usage is never stored; payment and
invoice do not exist. Decisions D1–D12 are recorded with the alternatives rejected. The MERN mapping of the Supabase-flavoured brief
(partial unique index for the DB constraint, `tenantScope` for RLS, audit-or-nothing instead of transactions) is documented.

## Plan Model
**PASS** — `plans`: unique immutable code, integer minor-unit price (`null` = custom), ISO-4217 currency, interval, trial days, status;
price/currency/interval frozen once any subscription references the plan; never deleted. `integration/plan.model`, `unit/money`,
`integration/saas.database` (unique rules, case-insensitive code).

## Plan Management
**PASS** — platform-only create / read / update / entitlements / activate / deactivate / archive; institutes read only active plans; archived
is terminal; duplicate code → 409. `api/plan.management` (29 tests), matrix, attacks, UI screens `/platform/plans*`.

## Entitlements
**PASS** — catalog-driven boolean and numeric entitlements; `null` = unlimited, **missing = none**; corrupt rows resolve to the denying default;
server-side resolution in one aggregation, memoized per request. `unit/entitlements`, `integration/planEntitlement.model`, `integration/gating`,
`api/entitlements.view`. A `__proto__` key in an entitlement body used to wipe a plan's entitlements silently (zod `record`); found by the security
audit, fixed, pinned by a regression test and a mutation.

## Subscription Model
**PASS** — `subscriptions` with invariants (status ⇄ dates), tenant guard, **one effective subscription per institute enforced by a partial unique
index** (verified under 8 concurrent creations), unlimited history. `integration/subscription.model`, `integration/saas.database`.

## Subscription Lifecycle
**PASS** — transition table (TRIALING / ACTIVE / PAST_DUE / PAUSED / CANCELLED / EXPIRED) with every legal and illegal edge tested; effective
status computed from the server clock; lapses persisted by an idempotent reconcile; grace period; cancel-at-period-end; concurrency pinned
(racing actions: one wins, the other gets `409 STALE_*`). `unit/subscription.lifecycle` (32), `api/subscription.lifecycle` (51).

## Trial
**PASS** — once per institute, ever; only on an active plan with a trial; end instant is exclusive (mutation-tested); an ended trial reports
`TRIAL_EXPIRED` without any write. 8 simultaneous trial requests create exactly one trial.

## Usage Limits
**PASS** — meters count real documents per tenant (never stored); unknown usage is *denied*, never treated as zero; under / at / over, unlimited,
batch, off-by-one all tested; plan changes cannot silently leave an institute above a limit (`USAGE_EXCEEDS_NEW_PLAN`, platform `force` keeps data).
`integration/usage.meters`, `integration/gating`, `api/subscription.planChangeUsage`.

## Feature Gating
**PASS** — `assertEntitlement` / `assertCapacity` / `canUseFeature` / `requireEntitlement` / `requireCapacity`; permission **and** entitlement;
deny-by-default for no subscription, paused, cancelled, expired, ended trial, corrupt data; **`branches.max` is enforced** at branch creation and
restore, and 10 simultaneous creates never exceed the limit. Existing data stays viewable and editable when a subscription ends.
`integration/gating`, `integration/subscription.middleware`, `api/gating.branches`.

## Subscription Events
**PASS** — append-only history, one event per action, system events for time-driven lapses, audit-or-nothing (a change whose event cannot be
written is compensated and fails with a generic `AUDIT_FAILED`), audience-specific views (institutes never see platform notes or actor ids).
`api/subscription.events`, `security/subscription.rls`, `security/subscription.attacks`.

## Authorization
**PASS** — `plan.*` / `subscription.*` / `entitlement.read` permissions; role matrix documented (AUTHORIZATION.md §2). Verified at **three
independent layers**: HTTP (every route × every caller, route list read from the Express routers so a new endpoint cannot skip a decision —
`security/subscription.authorization-matrix`), the route gate and every exported service function on their own
(`security/saas.service-authorization`), and the data layer. Institute admins cannot touch plans or platform actions; branch-scoped roles can
see only what the plan allows.

## RLS
**PASS** — `subscriptions` and `subscription_events` are `tenantScope`-guarded: every find / count / distinct / update / delete / aggregate without a
tenant **throws**, filters cannot widen the scope, writes cannot cross tenants, `instituteId` is immutable, events are append-only
(`security/subscription.rls`). Global `plans` / `plan_entitlements` are written only by `plan.service` and the entitlement writer behind
`plan.manage` (static inspection). One defect found and fixed: `plan.service` read `subscriptions` through the raw connection collection, bypassing the
guard; it now uses an explicit `.unscoped()` for platform callers, and a test forbids raw collection access in the application.

## Cross-Tenant Isolation
**PASS** — institute A never sees B's subscription, history, usage, plans-in-use or notes (byte-for-byte checks across every read endpoint); the
`X-Institute-Id` header is a platform privilege (ignored for everyone else, validated for the platform, a ghost institute is `404` and creates
nothing); a suspended institute is refused everywhere; tokens carrying forged role / institute claims are evaluated from the database.
`security/subscription.attacks` › *tenant isolation*, *claims inside a valid token*.

## Security
**PASS** — plan, status, entitlement, price and currency manipulation; permission bypass; IDOR (hidden plans answer exactly like missing ones);
operator and prototype-pollution payloads; malformed / oversized bodies; replay and races; audit integrity; information disclosure — each attack
asserts the refusal **and** that nothing changed (`security/subscription.attacks`, 42 tests). **Mutation testing** (`tests/tools/mutation-check.js m07`): 28 deliberate defects — wrong permission grants, a fail-open route gate, a feature or limit that outlives its subscription, unknown usage allowed, an off-by-one limit, a cross-tenant context, missing limits becoming unlimited, the `__proto__` regression, a trial one instant too long, reactivating an expired subscription, missing permission checks in the services, hidden plans visible to institutes, a repriceable plan in use, smuggling-friendly bodies, platform notes visible to institutes, tenant-less history, missing tenant guards, a mutable history, archived branches counted, a missing limit check and a missing post-write verification. The first run caught 20 of 27; the seven survivors were all faults *masked by a second layer* (the route gate vs the service check, `assertEntitlement` vs `hasEntitlement`), invisible over HTTP. They are now covered by direct tests of each layer, two mutations had silently gone stale after a Git for Windows checkout switched a file to CRLF (the tool is now line-ending-aware and reports a stale pattern loudly instead of skipping it), and the final run caught **28 / 28**.
Open, pre-existing and out of scope: the API has no rate limiting or security-headers middleware, and the institute routes lack authorization
(both tracked as follow-ups).

## UI
**PASS** — institute subscription page (plan, status, usage meters, plans, history, self-service actions, no checkout) and platform screens
(plans list / editor with entitlement editor and lifecycle, subscriptions overview, per-institute management with the forced-change flow).
Loading, empty, error, forbidden and every subscription state are rendered explicitly (UI.md §1). Verified end to end against the demo stack.

## Responsive
**PASS** — verified at 375 px (no horizontal scroll, stacked full-width actions, cards instead of tables), at tablet width and at desktop widths
(plan editor two-column layout moved to `xl` after the audit found the sidebar left too little room at 1024 px).

## PWA
**PASS** — production build produces a standalone manifest (scope `/`, 192 / 512 / maskable icons, all present) and a service worker that precaches
the app shell and new bundles; subscription data is never the source of an enabling decision offline (writes are re-checked by the server and fail
with the offline banner). UI.md §5.

## Accessibility
**PASS (mechanical audit; screen-reader pass and axe run recommended)** — a dependency-free audit (`tests/tools/a11y-audit.browser.js`) run on every
new page and dialog reports 0 findings after fixing what it found: "Not included" text at 2.56:1 contrast, `<h4>` alert titles that broke heading
order, and low-contrast / announced required markers in shared form controls. Dialog keyboard behaviour verified (focus in, Escape closes, focus
returns). Meaning never depends on colour alone. `axe-core` was not run: it is not a repository dependency and was not installed without approval.

## Tests
**PASS** — 839 tests in 158 suites, 0 failures; Module 07 contributes unit, integration, API, security, RLS, database-integrity and client-parity suites (TESTING.md). Time is injected, races
use real concurrency against real unique indexes, oracles are written from the documented rules.

## Build
**PASS** — `npm run lint` clean (now also covers `server/seeds`, which hid a syntax error in the dev seed until this module); production client build
passes; no dependency added. `npm audit`: server production dependencies **0** vulnerabilities (3 high in dev tooling: `nodemon` → `chokidar` →
`braces`); client production dependencies 2 moderate (`react-router` SSR-hydration advisory, not applicable to this SPA) and 12 in build-time
tooling (`vite`, `tailwindcss`, `vite-plugin-pwa` transitive). All are pre-existing and fixing them needs breaking major upgrades
(react-router 7, vite 6+): recorded as a separate follow-up rather than mixed into this module.

## Documentation
**PASS** — README, ARCHITECTURE, DATA_MODEL, LIFECYCLE, ENTITLEMENTS, USAGE_LIMITS, AUTHORIZATION, API, TESTING, VERIFICATION (+ UI) are present and
consistent with the code; project-level docs (README, `AI_PROJECT_CONTEXT`, security / database / multi-tenancy) point to them.

## Payment Boundary
**PASS** — no gateway, checkout, invoice, tax, webhook or payment secret anywhere (verified by search and by the secrets scan). A plan change is a
*request* recorded as an event; everything that would carry money (`assign`, `activate`, `renew`, `change-plan`) is platform-only and merely
**records** an outcome decided elsewhere. The boundary and the shape of the future integration are in ARCHITECTURE.md §5: the payment module will call
the subscription services (it will not write subscription rows) and consume entitlements through `subscription/gating.js`.

## Final Status
**PASS**

### Defects found during Module 07 verification (all fixed)

| Found by | Defect | Fix |
| --- | --- | --- |
| security audit | `PUT /api/plans/:id/entitlements` with `__proto__` returned 200 and emptied the plan's entitlements (zod `record` drops the key) | raw object validated by `parseEntitlementInput`; regression test + mutation |
| security audit | `plan.service` bypassed the tenant guard via the raw connection collection | explicit `.unscoped()` (platform-only) + static test forbidding raw access |
| UI audit | "Not included" feature rows at 2.56:1 contrast | slate-500 (≥ 4.5:1) |
| UI audit (shared) | `Alert` titles were `<h4>`; required asterisks low-contrast and announced | paragraph titles; red-600 + `aria-hidden` + `aria-required` |
| UI check | plan editor two-column layout overflowed at 1024 px | `xl` breakpoint |
| direct-URL check | an institute owner typing `/platform/plans` saw the on-offer plans with a "New plan" button, and `/platform/subscriptions/<id>` showed their *own* subscription under a platform heading (the server ignores the institute header for them; no leak, no write possible) | `PlatformOnly` route guard on every `/platform/*` route |
| seed review | `seed.js` contained a split string literal (invisible: `server/seeds` was not linted) | fixed; `server/seeds` added to `npm run lint` |
| mutation testing | removing a service-level permission check, the route gate, or `ctx.active` from `hasEntitlement` was invisible over HTTP because another layer covered | direct tests of each layer (`saas.service-authorization`, gating helper tests) |
| design review | `branches.max` post-insert verification ranked by ObjectId, which is not insertion order | count-based verification (never exceeds the limit) |

### Pre-existing problems found and handed over (not fixed here — out of scope)

* **Institute model declares its `slug` index twice** (`unique: true` on the field *and* a named schema index) — errors on a fresh database whenever
  Mongoose builds indexes automatically (the tests turn auto-indexing off, so they never saw it). Follow-up task created.
* Institute routes lack authorization; the API has no rate limiting or security-headers middleware.
* `npm audit`: breaking-major upgrades needed for the build tooling and `react-router` (see *Build*).

### Known limitations (documented, not defects)

* No payment, invoice, proration, coupons or per-seat billing (by design).
* Usage meters for students / tutors / administrators count `User` documents (interim); `storage.max` has no meter yet and is therefore reported
  as unmeasured and denied unless the caller states its own usage. Later modules register real meters with `registerMeter`.
* Under heavy contention, simultaneous branch creations may all back out near the limit (the limit is never exceeded; a retry succeeds).
* The data-layer guard protects against application bugs, not against direct database access.
* `axe-core`, a screen-reader pass and real-device PWA install were not part of this verification.
