# Module 06 Verification

**Module:** Branch Management  **Branch:** `migration/mern-javascript`  **Verified:** 2026-10-09
**Stack actually verified:** MERN (JavaScript) on MongoDB — see [ARCHITECTURE.md](./ARCHITECTURE.md) §1 for how the brief
(Next.js / Supabase / RLS / TypeScript) was adapted, and the decisions D1–D10.

## Architecture
PASS — Existing models, middleware, error handling, design system and shell were reused. One small RBAC layer was added
because none existed (`server/src/authorization/`), documented as replaceable. No second API paradigm, no new framework
(zod and `mongodb-memory-server` are the only new dependencies). Deviations from the brief are recorded with reasons.

## Database
PASS — `branches`: required + immutable `instituteId`, per-institute unique `code` and `slug`, at most one head office,
status limited to `active | suspended | archived`, structured address, contact person, nullable settings overrides, 5
indexes. Migration script is **idempotent** (second run changes nothing — tested). *Caveat:* MongoDB has no foreign keys;
referential integrity to the institute is guaranteed by the service layer (the institute is resolved from the
authenticated session), not by the database.

## Branch CRUD
PASS — create / list (search, status filter, sort, pagination) / get / update with strict validation and normalization.
`DELETE` deliberately does not exist.

## Branch Lifecycle
PASS — `active ⇄ suspended`, `active|suspended → archived`, `archived → active` (restore); last-active-branch guard;
concurrent requests cannot both win (update pinned to the validated status).

## Branch Membership
PASS — reuses `Membership`; role derived from the user server-side; cross-institute assignment impossible; stale,
tampered or inactive memberships grant nothing; scope validated on every request.

## Settings
PASS — branch override → institute → platform default, per-key source reported, `null` restores inheritance, IANA zone /
ISO-4217 / enum validation. Nothing is copied from the institute.

## Authorization
PASS — deny-by-default `decide()`, role→permission matrix, status gates, coarse route gate + fine service decision.
`authorize()` (a fail-open no-op before) now fails closed.

## RLS
PASS (adapted) — MongoDB has no RLS. The `tenantScope` plugin makes any query/aggregate on `Branch` and `Membership`
without a tenant **throw**; client filters cannot widen scope; `instituteId` is immutable. Verified independently of
HTTP in `tests/integration/tenantScope.test.js` (13 tests) and by 20 mutation checks.

## Cross-Tenant Isolation
PASS — 440-probe authorization matrix + dedicated attack tests: Institute A cannot read, list, modify, suspend,
archive, configure, assign to, or select Institute B's branches by any route, header, cookie or body field.

## Cross-Branch Isolation
PASS — a branch admin / tutor / student / parent reaches only branches in their own active membership; sibling
branches answer 404 for every operation.

## Security
PASS — see the security review below. 0 open CRITICAL/HIGH issues **inside Module 06**; one HIGH pre-existing issue outside
its scope is tracked (I-01).

## Validation
PASS — server (zod, strict bodies) is authoritative; client mirrors it; **parity-tested over a shared corpus** (32 tests).

## UI
PASS — list, create, details (overview / settings / members), edit, switcher, lifecycle dialogs; loading, empty, error,
saving, saved, validation, conflict and network states; confirmations on destructive actions.

## Responsive
PASS — no horizontal overflow, measured in the browser (`scrollWidth ≤ innerWidth`): **all six pages** (list, details overview/settings/members,
create, edit, dashboard) at **320 px**, plus list @375, edit @390, members @430, list @768, settings @1024, create @1280 and list @1440
(every required width is covered by at least one page; layouts are fluid Tailwind grids). Table on ≥ md, cards below; 40 px switcher target.

## PWA
PASS (after fixing a pre-existing gap) — production build emits `manifest.webmanifest`, `sw.js` (valid; precache 13 entries)
and `registerSW.js`. **The manifest referenced icon files that did not exist (installability would have failed); real 192/512
icons, a separate maskable icon and an apple-touch-icon are now generated (`client/scripts/generate-icons.mjs`) and verified
(HTTP 200 `image/png`, decode at the declared size).** Standalone display, theme colour, viewport and safe-area padding are
set. **Not verifiable here:** live service-worker registration — the embedded browser pane rejects `navigator.serviceWorker.register`
for any script ("unknown error fetching the script") although `/sw.js` is served correctly (200, `text/javascript`);
please confirm install + registration once in desktop Chrome. No offline branch synchronization was added (by design).

## Accessibility
PASS — axe-core (WCAG 2.0/2.1/2.2 A + AA + best-practice) reports **0 violations** on list, details (overview, settings,
members) and create. Dialogs are labelled/described, trap focus, close on Esc and restore focus; toasts are live regions; tabs
follow the WAI-ARIA tabs pattern; forms announce errors via `role="alert"` and focus the first invalid field.
*Not covered:* manual screen-reader pass.

## Tests
PASS — **280 / 280** (54 suites) against a real MongoDB; 0 skipped.

| Folder | Tests |
| --- | ---: |
| `unit/` (authorization, validation + client parity, policy, client logic) | 71 |
| `integration/` (model, tenant guard, migration) | 52 |
| `api/` (CRUD, lifecycle, members, settings, context) | 118 |
| `security/` (authorization matrix, attacks) | 39 |

**Mutation check:** 20 deliberate security defects (drop tenant boundary / scope filter / status gate / tenant plugin /
`immutable` / strict body parsing / cross-institute user check / cookie validation / `authorize()` fail-closed / error
masking …) — **20 / 20 caught**. (Two further candidates are *equivalent mutants* — the strict schema rejects those inputs
before the mutated line runs — and are excluded with an explanation in the tool.) Its first run found 2 real test gaps
(`assertAllowed` out-of-scope branch, `authorize()` untested); both were closed.

## Build
PASS — `npm run lint` clean (server + tests); `vite build` succeeds (160 modules). `npm run typecheck`: **N/A** (no TypeScript
in this stack). `npm audit`: server production deps **0 vulnerabilities**; see I-07/I-08 for dev/transitive findings that predate
this module.

## Documentation
PASS — `docs/modules/module-06/` (README, ARCHITECTURE, DATA_MODEL, AUTHORIZATION, API, TESTING, VERIFICATION) plus updates to
`docs/architecture`, `docs/security`, `docs/database`, `docs/prompts/AI_PROJECT_CONTEXT.md` and the root README.

## Final Status

**PASS**

---

# Security review

| Control | Result |
| --- | --- |
| Authentication on every endpoint | ✔ anonymous → 401 on all 15 routes (matrix for 11, dedicated tests for the rest) |
| Forged credentials | ✔ `alg:none`, wrong secret, expired, re-pointed payload, ghost user all → 401; role/institute claims in a token are ignored |
| IDOR | ✔ out-of-scope ids → 404, indistinguishable from nonexistent (same body); malformed ids → 400 |
| Privilege escalation | ✔ branch admin → institute actions: 403 on create / suspend / archive / activate / assign / remove; membership role never client-supplied |
| Mass assignment | ✔ strict bodies reject `instituteId`, `createdBy`, `status`, `isHeadOffice`, `role`, `__proto__`, `constructor` (by name, values never echoed) |
| Injection | ✔ NoSQL operators in params/query/body → 400; search is a literal string; prototype pollution inert |
| Tenant guard | ✔ queries without a tenant throw; filter wrapped in `$and`; `instituteId` immutable |
| Branch selection | ✔ httpOnly + SameSite=Lax (+ Secure in production) cookie, re-validated on every read, no other endpoint reads it |
| Error hygiene | ✔ no stack/DB internals; unexpected failures generic; no `X-Powered-By` |
| Response hygiene | ✔ no `createdBy` / `updatedBy` / `instituteId` / `__v` / `password*` in any response for any role |
| Secrets | ✔ none committed; `.env*` not tracked; demo credentials exist only in the pre-existing seed |
| Platform admin | ✔ `X-Institute-Id` honoured only for `SUPER_ADMIN`, validated, drops immediately on deactivation/demotion |

# Issues

Severity: CRITICAL / HIGH / MEDIUM / LOW / INFORMATIONAL.

### Fixed in this module

| ID | Issue | Sev | Area | Root cause | Resolution | Verification | Status |
| --- | --- | --- | --- | --- | --- | --- | --- |
| F-01 | `authorize()` was a pass-through no-op | HIGH | auth middleware | placeholder "done in controllers" | fails closed (401/403) | `unit/branch.policy`, mutation #20 | Fixed |
| F-02 | Branch `code` optional and not unique | MEDIUM | data model | schema only had slug uniqueness | required, validated, unique per institute | model + migration tests | Fixed |
| F-03 | Two role vocabularies | MEDIUM | authorization | `User.role` vs `Membership.role`/docs | single canonical vocabulary + explicit map; `admin → BRANCH_ADMIN` | `unit/authorization` | Fixed |
| F-04 | Cross-tenant access answered 403 (existence oracle) | MEDIUM | API | existing convention | 404 for out-of-scope, 403 only when visible | matrix, IDOR tests | Fixed |
| F-05 | `/auth/login` and `/auth/me` omitted `role`/`instituteId` | MEDIUM | auth API | response shape | fields added | login in demo; UI | Fixed |
| F-06 | Error handler returned raw messages for 500s outside dev | MEDIUM | error middleware | no masking | generic message; operational errors keep theirs | `crud` + mutation | Fixed |
| F-07 | `X-Powered-By: Express` | LOW | app | default | disabled | `attacks` | Fixed |
| F-08 | CORS rejected the `X-Institute-Id` header | LOW | app | allow-list | header allowed | `attacks` | Fixed |
| F-09 | No ESLint config (`npm run lint` failed) + 5 lint errors | LOW | tooling | ESLint 9 needs flat config | config added, errors fixed | `npm run lint` | Fixed |
| F-10 | Contrast, accessible-name mismatch; Modal had no focus management; toasts not announced | LOW | UI | design-system gaps | fixed | axe 0 violations; dialog test | Fixed |
| F-11 | PWA icons referenced but missing (installability) | MEDIUM | PWA | never created | generated + wired | HTTP 200 `image/png`, decode check | Fixed |
| F-12 | List page errored on bad URL params | LOW | UI | params trusted | fall back to defaults | browser check | Fixed |

### Open (outside Module 06's scope, tracked)

| ID | Issue | Sev | Impact | Status |
| --- | --- | --- | --- | --- |
| I-01 | `/api/institutes` routes: any authenticated user can create/read/update/archive **any** institute | **HIGH** | cross-tenant institute tampering. Does **not** affect branch isolation (branch queries never use these routes) | Follow-up task started in a separate session |
| I-02 | `signup` cannot create a user (schema requires `instituteId`/`role`) | MEDIUM | no self-registration; users come from seed/admin tooling | Follow-up task started in a separate session |
| I-03 | `institute.settings.maxBranches` (default 1) is not enforced | LOW | unlimited branches until a subscription module exists (ARCHITECTURE D9) | Documented |
| I-04 | "Last active branch" guard is check-then-update | LOW | two admins suspending *two different* last-but-one branches in the same instant could leave none active; single-branch races are safe | Documented |
| I-05 | No in-app unsaved-changes guard | LOW | only tab close/reload/Cancel are guarded (`<BrowserRouter>` has no `useBlocker`) | Documented |
| I-06 | No rate limiting / security-header middleware (helmet) | LOW | platform-wide hardening, not branch-specific | Documented |
| I-07 | `npm audit`: 3 high in `nodemon → chokidar → braces` | INFORMATIONAL | dev tooling only; server production deps: 0 | Pre-existing |
| I-08 | `npm audit`: 2 moderate in `react-router` (SSR hydration `deserializeErrors`) | INFORMATIONAL | the app is client-rendered only; fix needs a breaking major upgrade | Pre-existing |
| I-09 | No client test framework / E2E; live SW registration unverifiable in the embedded browser | INFORMATIONAL | covered by parity tests + browser verification; confirm SW once in desktop Chrome | Documented |

# Final architecture check

* **Tenant** — Institute owns branches (`branches.instituteId`, immutable, indexed). ✔
* **Authentication** — JWT cookie → authenticated user; no authority in the token. ✔
* **Authorization** — identity → (user role ∪ active memberships) → role → permission → status gate. ✔
* **Institute/branch access** — permission + tenant + branch scope + model-level tenant guard → resource. ✔
* **Future-module compatibility** — `isOperational(branch)`, `resolveActiveBranch()`, `tenantScope` plugin and `branch.permissions`
  are the integration points; future modules reference `branchId` + `instituteId` and never create another organization model. ✔

Module 06 is complete. **Not started:** Module 07.
