# Module 08 — Admin Dashboard: audit and architecture

> Sprint 01. Sections 1–8 are derived from the code as it was on `main` (2026-10-10), not from the brief's assumptions. [§9](#9-as-built)
> records what the later sprints built and what testing changed — where the two differ, §9 is current.

## 1. How the brief maps to this repository

The brief speaks Next.js / Supabase / TypeScript. DIKSHA's live stack is **MERN in plain JavaScript** (Express + Mongoose + React/Vite).

| Brief says | Here | Consequence |
| --- | --- | --- |
| RLS | `tenantScope` Mongoose plugin (a query that does not name its tenant throws), `branchScopeFilter` for branch scope | all tenant data is read with `.byTenant(instituteId)`; platform-level aggregates use an **explicit, allow-listed** bypass |
| typed DTOs / `tsc` | JSDoc `@typedef` DTOs, one serializer per dashboard, contract tests that assert the exact keys; there is **no typecheck script** | "Type checking" is reported as *not applicable (plain JavaScript)*; `npm run lint` is the static check |
| Supabase services | Mongoose models + services under `server/src/services` | the dashboard service composes the existing services |
| `/dashboard`, `/platform/dashboard` … "examples" | React Router routes in `client/src/App.jsx` | see §4 |

## 2. What actually exists (audit of Modules 00–07)

The brief's module list is the legacy numbering; the MERN repo differs (see project notes).

| Concern | State | Where |
| --- | --- | --- |
| Authentication / session | **done** — signup creates an institute + owner, login, `GET /api/auth/me` returns `{ id, fullName, role, instituteId, … }` | `controllers/auth.controller.js`, `services/onboarding.service.js`, `middleware/auth.middleware.js` |
| Roles / permissions | **done** — canonical roles, `resource.action` permissions, `AccessContext` (`instituteId`, `role`, `isPlatformAdmin`, `isInstituteWide`, `branchGrants`), deny-by-default `decide()` | `server/src/authorization/*`, `middleware/access.middleware.js` |
| Institute | model + `/api/institutes` (platform: list/create; owner: read/update own) — **no institute UI** | `models/Institute.js`, `routes/institute.routes.js` |
| Branches | **done** (Module 06): CRUD, lifecycle, members, settings inheritance, branch switcher, `GET /api/branches/context` | `services/branch*.js` |
| Subscription | **done** (Module 07): plans, entitlements, lifecycle, usage meters, history, gating | `services/subscription*.js`, `services/entitlementView.service.js` |
| Activity / audit log | **only** `subscription_events` (append-only, tenant-scoped, audience-specific view). **No** institute / branch audit log | `models/SubscriptionEvent.js`, `services/subscriptionEvents.service.js` |
| Design system, shell, PWA | **done** (Module 05): `DashboardLayout`, `SidebarNav`, `BranchSwitcher`, PWA manifest + service worker | `client/src/layouts`, `components/*` |
| Test infrastructure | **done**: `node:test` against a real in-memory MongoDB, injectable clock, world factory | `tests/`, `server/scripts/run-tests.js` |

### The dashboard that exists today

`client/src/pages/DashboardPage.jsx` (`/dashboard`) is a *foundation*: a greeting, the current-branch card and six "Coming soon" slots. It is shown
to **every** role identically. There is no server-side dashboard endpoint.

### Gaps found, and the minimum change for each

| Gap | Decision |
| --- | --- |
| No institute-profile / contact editing UI (Module 05 in the brief's numbering was never built for MERN) | **Not built here.** Checklist items about the institute profile are derived from data, but their action is a *disabled, labelled placeholder*; they are excluded from the progress denominator while incomplete and unavailable (METRICS.md §checklist) |
| No institute- or branch-level audit log | Activity feed is built **only** from real sources: `subscription_events` and branch creation timestamps. No fabricated events; no change-detail claims |
| The sidebar links to routes that do not exist (Batches, Students, Teachers, Attendance, Assessments, Fees, Analytics, Settings…); they fall through to the catch-all redirect | Navigation items are flagged **coming soon** and rendered as disabled, non-link items; a test ties the nav to the routes that really exist |
| Metrics that need future modules (students, attendance, fees…) | **Omitted.** One honest note states that more insights arrive with their modules. Plan *usage* of student / tutor / admin accounts is shown only as a subscription limit (METRICS.md) |
| Signup creates an institute with no subscription, and branch creation needs one (Module 07) | The setup checklist orders **subscription → first branch** and explains the dependency |
| Institute-wide roles reach all branches; branch-scoped roles only their grants | reused unchanged (`branchScopeFilter`) |

No new collection, no migration, no new dependency.

## 3. Dashboard types

| Dashboard | Who | Purpose |
| --- | --- | --- |
| **Platform** | `SUPER_ADMIN` | platform-level aggregates only (institute, branch and subscription counts, attention items). **No institute-private data** |
| **Institute** | `INSTITUTE_ADMIN` | the caller's own institute: identity, branches, subscription + usage, setup checklist, activity, quick actions |
| **Branch** | `BRANCH_ADMIN` (own branches) and `INSTITUTE_ADMIN` (any branch of their institute) | one branch: identity, status, configuration, team size, activity, quick actions. No institute-wide data |
| *(none)* | `TUTOR`, `STUDENT`, `PARENT` | no administrator dashboard; the existing role placeholder is kept |

A platform administrator deliberately gets **no** institute or branch dashboard: the `X-Institute-Id` header (used by the subscription
screens for support) is **not** honoured by the dashboard endpoints, so the platform view cannot be used to browse a tenant.

## 4. Routing

```
GET /api/dashboard            resolve  →  { dashboard: 'platform'|'institute'|'branch'|null, path, reason? }
GET /api/dashboard/platform   platform dashboard DTO     (dashboard.platform)
GET /api/dashboard/institute  institute dashboard DTO    (dashboard.institute)
GET /api/dashboard/branch     branch dashboard DTO       (dashboard.branch)   ?branch=<id> optional, validated

/dashboard                    entry: asks the server which dashboard applies, then <Navigate replace>s there
/platform/dashboard           PlatformDashboardPage    (PlatformOnly + server permission)
/institute/dashboard          InstituteDashboardPage   (server permission)
/branch/dashboard             BranchDashboardPage      (server permission)
```

* The **server** decides the dashboard from the authenticated user (`resolveDashboard(access)`); the browser's idea of its role is never used.
* Each dashboard endpoint independently requires its permission, so typing another dashboard's URL gets `403`, never data.
* **No redirect loops**: only the entry route redirects, and it never redirects to itself; a dashboard that is refused shows a "not for you" state
  with a link back to `/dashboard`, it does not auto-redirect.
* The sidebar's *Overview* item points straight at the caller's dashboard path.
* Missing / invalid context: an institute that is inactive is refused by `resolveAccess` (403, existing); a branch admin with no active
  membership gets `200` with `branch: null, reason: 'NO_BRANCH_ASSIGNED'` (an empty state, not an error); an invalid `?branch=` is `400`; a branch
  outside the caller's scope is `404` (existence is never confirmed).
* The active branch is the **server-validated** cookie hint (`resolveActiveBranch`), exactly as the branch context API does; the client's
  choice is a hint, never a credential.

## 5. Layering

```
Dashboard page  (React)
      │  GET /api/dashboard/…        (cookie session; nothing about role / institute / branch is sent as proof)
      ▼
Route → protect → resolveAccess → requirePermission(dashboard.*)        coarse gate, before any read
      ▼
dashboard.controller   (thin)
      ▼
dashboard.service      authorize again (assertCan) → compose → serialize to a fixed DTO
      ├─ branch.service / branchContext.service      (branch data, scoped)
      ├─ subscription.service / entitlementView      (Module 07: plan, state, usage — never recomputed in the UI)
      ├─ subscriptionEvents.service                  (activity, audience-safe)
      ├─ dashboard.checklist  (pure: persisted facts → checklist)
      └─ models via .byTenant()  — or, platform only, the explicit allow-listed aggregate bypass
```

The UI never queries sensitive data on its own: it renders the DTO and nothing else.

## 6. Decisions

| ID | Decision | Rejected alternative |
| --- | --- | --- |
| D1 | New permissions `dashboard.platform`, `dashboard.institute`, `dashboard.branch`, held exactly as in ACCESS_MATRIX.md; kept out of the branch and subscription permission sets so existing hints stay stable | reuse `branch.read` / `subscription.read` as the gate (blurs who may see which dashboard) |
| D2 | One endpoint per dashboard + a tiny resolver; a refused dashboard is `403` | a single `/api/dashboard` returning everything the role could ever see (over-fetching, one mistake leaks) |
| D3 | Platform dashboard = **aggregates only** (counts, group-bys). Institutes are never listed with private fields | listing institutes with their details |
| D4 | Subscription state comes from Module 07 services; the dashboard never computes status from raw fields in the browser. Price is not part of the dashboard DTO (the Subscription page has it) | duplicating pricing logic |
| D5 | Checklist and progress are **pure functions of persisted data** (`dashboard.checklist.js`), evaluated on every request — nothing stored, nothing in local UI state | a "completed steps" collection (can drift from reality) |
| D6 | Activity = merge of `subscription_events` (audience-safe DTO) and branch **creation** timestamps; sorted by a reliable timestamp, limited to 10; no "who did what" for institutes beyond what the subscription audience view already allows | pretending `updatedAt` is an event log |
| D7 | No caching. Every request is computed for the authenticated caller; there is no shared cache that could leak between tenants | memoizing per institute |
| D8 | Counts by `aggregate`/`countDocuments`; fixed number of queries per request regardless of the number of branches (tested) | loading all branches to count them |
| D9 | Navigation: unimplemented destinations are *disabled*, not links; a test enforces the nav ↔ routes agreement | leaving dead links |

## 7. Out of scope (not implemented)

Student / parent / tutor / batch management, attendance, fees, exams, analytics, notifications, AI, reports, platform monitoring, charts, offline
dashboard sync, and an institute-profile editor. Placeholders are labelled; no figure is invented.

## 8. Future-module dependencies

| Future module | What the dashboard will gain |
| --- | --- |
| Institute management (profile / settings UI) | the disabled checklist actions become links |
| Students / tutors | real counts replace the "accounts counted against your plan" usage lines |
| An audit-log service | the activity feed switches its source; the feed contract (`{ type, at, title, source }`) stays |
| Attendance, fees, exams | new cards through the same DTO + permission pattern |

## 9. As built

### Server (`server/src`)

| File | Role |
| --- | --- |
| `routes/dashboard.routes.js` · `controllers/dashboard.controller.js` | the four `GET` routes; the router drops `X-Institute-Id`, then `protect → resolveAccess`; the controller passes only `req.query.branch`, the cookie hint and `req.institute`, and sets `Cache-Control: no-store` |
| `services/dashboard.service.js` | `resolveDashboard` (pure), `getPlatformDashboard`, `getInstituteDashboard`, `getBranchDashboard`; each authorizes first; non-critical sections go through `section()` and degrade to `available: false` |
| `services/dashboard.routes.js` | frozen registry of client destinations (every entry is checked against `client/src/App.jsx` by a test) |
| `services/dashboard.checklist.js` · `dashboard.activity.js` | pure functions: persisted facts → checklist; subscription events + branch creations → feed |
| `authorization/permissions.js` | `dashboard.platform` / `dashboard.institute` / `dashboard.branch`, kept out of the branch and subscription permission sets |

Measured cost per request (Mongoose operations, from `dashboard.performance.test.js`): **platform 11, institute 14, branch 3** — identical for 3 and for
250 branches, and for 3 and 63 institutes. Every document read carries a limit (the lists the page shows are read with 5 and 10).

### Client (`client/src`)

```
App.jsx                    /dashboard (entry) · /platform/dashboard (PlatformOnly) · /institute/dashboard · /branch/dashboard
pages/dashboard/           DashboardEntryPage · PlatformDashboardPage · InstituteDashboardPage · BranchDashboardPage
hooks/useDashboard.js      loading → ready | refreshing | forbidden | notFound | error; a late response for a page the user left is ignored
services/dashboardService  the four GETs
constants/dashboardPaths   the ONLY map from a dashboard type to a client path (the entry never navigates to a string from a response)
constants/implementedRoutes + navigation   sidebar items whose route does not exist are disabled "Soon" items, not links
utils/dashboardPresentation   pure formatting (no imports): counts, shares, addresses, statuses, activity, safePath — unit-tested in Node
components/dashboard/      DashboardFrame · DashboardHeader · DashboardSection · MetricGrid/MetricCard · QuickActions · SetupChecklist ·
                           ActivityFeed · DashboardSkeletons · BranchOverview · SubscriptionSummary · InstituteProfile · BranchProfile ·
                           BranchConfiguration · DistributionList · PlatformAlerts · RefreshButton · RolePlaceholder
```

States every page shares (`DashboardFrame`): a skeleton shaped like the page (no layout shift) · `forbidden` and `notFound` as plain explanations with a
link to `/dashboard` (never an automatic redirect, so routing cannot loop) · `error` with a retry · content that stays visible but dimmed and
`aria-busy` while it refreshes. A section that could not be loaded says so ("unavailable") instead of showing zero.

### What testing changed (found by the accessibility audit, the keyboard pass, and the security suite)

| Finding | Change |
| --- | --- |
| a non-platform user at `/platform/dashboard` got a page with no `h1`; "not found" / "not for your role" jumped from `h1` to `h3` | `EmptyState` takes `headingLevel` (default 3 — every other screen unchanged): 1 where the state *is* the page, 2 under a dashboard title |
| no way past the sidebar and header for keyboard users (WCAG 2.4.1) | skip link in `DashboardLayout` (visible on focus, moves focus to `<main>` without touching the URL); sidebar `<nav>` labelled |
| a malformed `?branch=` showed "Validation failed. Please check the highlighted fields." with a useless retry | `useDashboard` treats a `400` as `notFound` (the link is not valid) |
| an explicit `?branch=` re-fetched whenever the header's active branch changed | the fetcher depends on the active branch only when no explicit branch is given |
| standalone text links were 16–20 px high; branch names were truncated, which clipped the keyboard focus ring | 44 px hit areas by padding with an equal negative margin; names wrap |
| nothing refreshed the (deliberately uncached) data | `RefreshButton` on every dashboard: stays focusable while it works (`aria-disabled`, not `disabled`) and announces "Refreshing the dashboard" / "Dashboard updated" |
| counts and shares read as one number ("150%") to a screen reader | explicit space and brackets: `1 (50%)` |
| a quick-action path could in principle be any string | `safePath` guard on every server-supplied link; a branch link is built only by `branchPath` from a 24-hex id |
