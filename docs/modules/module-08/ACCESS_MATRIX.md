# Module 08 — Access matrix

Authorization is deny-by-default and enforced at four layers: the **route** (`requirePermission`), the **service** (`assertCan`), the **data layer**
(`tenantScope` / `branchScopeFilter`) and the **UI** (navigation and screens, convenience only). Hiding a navigation item is never authorization.

## 1. Permissions

| Permission | Meaning |
| --- | --- |
| `dashboard.platform` | read the platform dashboard (aggregates) |
| `dashboard.institute` | read the dashboard of **the caller's own** institute |
| `dashboard.branch` | read the dashboard of a branch **inside the caller's scope** |

## 2. Role → dashboard

| Role | Platform | Institute | Branch | Entry (`/dashboard`) resolves to |
| --- | :-: | :-: | :-: | --- |
| `SUPER_ADMIN` | ✔ | ✘ | ✘ | `/platform/dashboard` |
| `INSTITUTE_ADMIN` (`owner`) | ✘ | ✔ own institute | ✔ any branch of own institute | `/institute/dashboard` |
| `BRANCH_ADMIN` (`admin`) | ✘ | ✘ | ✔ only granted branches | `/branch/dashboard` |
| `TUTOR`, `STUDENT`, `PARENT` | ✘ | ✘ | ✘ | role placeholder (no data) |
| anonymous | `401` everywhere | | | sign-in |

`SUPER_ADMIN` has no institute / branch dashboard on purpose: the `X-Institute-Id` support header is not honoured here, so the platform view cannot be used
to read a tenant.

## 3. What each dashboard may contain

| Data | Platform | Institute | Branch |
| --- | :-: | :-: | :-: |
| institute / branch / subscription **counts** across tenants | ✔ | ✘ | ✘ |
| any single institute's identity, contacts, usage | ✘ | own only | ✘ |
| branch list of the institute | ✘ | ✔ (own institute) | ✘ |
| one branch's identity, status, settings | ✘ | any branch of own institute | granted branches |
| branch team size | ✘ | ✔ on a branch's dashboard (`branch.read_members`) | ✔ (`branch.read_members`) |
| subscription plan / status / usage | ✘ | ✔ (`subscription.read`, `entitlement.read`) | ✘ |
| price, currency, billing period, invoice-like data | ✘ | ✘ (on the Subscription page only) | ✘ |
| setup checklist | ✘ | ✔ | ✘ |
| activity | ✘ | subscription events (institute audience) + branch creation | the branch's creation |
| other tenants' data | ✘ | ✘ | ✘ |

## 4. Endpoint matrix

| Endpoint | Anonymous | SUPER_ADMIN | INSTITUTE_ADMIN | BRANCH_ADMIN | TUTOR / STUDENT / PARENT |
| --- | :-: | :-: | :-: | :-: | :-: |
| `GET /api/dashboard` | 401 | ✔ → platform | ✔ → institute | ✔ → branch | ✔ → `dashboard: null` (reason `ROLE_NOT_SUPPORTED`) |
| `GET /api/dashboard/platform` | 401 | ✔ | 403 | 403 | 403 |
| `GET /api/dashboard/institute` | 401 | 403 | ✔ | 403 | 403 |
| `GET /api/dashboard/branch` | 401 | 403 | ✔ | ✔ | 403 |

`GET /api/dashboard/branch?branch=<id>`: `400` if not a 24-hex id; `404` if the branch is outside the caller's tenant **or** branch scope (the same
answer as a branch that does not exist); an INSTITUTE_ADMIN may name any branch of their institute; a BRANCH_ADMIN only a granted one. Without the
parameter the server-validated *active branch* (cookie hint) is used, falling back to the caller's first operational branch.

## 5. Inputs the server ignores or refuses

| Client-supplied | Treatment |
| --- | --- |
| role, institute id, branch id in body / query / header / cookie | never a source of authority. Role and institute come from the authenticated user in the database; `X-Institute-Id` is ignored; the only accepted identifier is the validated `?branch=` / active-branch hint |
| `subscription`, `plan`, `status`, `entitlements`, `limit`, `price` parameters | ignored; the DTO is built from Module 07 services |
| unknown query parameters | ignored (the endpoints are read-only; there is nothing to mass-assign) |
| non-`GET` methods | `404` for a signed-in caller (`401` for an anonymous one — authentication comes first); `HEAD` is judged exactly like `GET` and returns no body |
| `X-HTTP-Method-Override`, `X-Original-URL`, `X-Forwarded-*`, `X-Tenant-Id`, `X-User-Id` | have no effect (a spoofed request returns the same dashboard as a plain one) |
| a `?branch=` that is an operator object, array, JSON text, NUL byte, absurdly long, or another tenant's id | `400` or `404`, never data, never an echo of the input, never a stack |
| a server-supplied link (quick action, checklist action, alert) in the **browser** | used only when it is a plain in-app path (`safePath`): no scheme, host, `//`, backslash or `..` |

## 6. Isolation guarantees (and the tests that prove them)

All paths are under `tests/`.

| Guarantee | Test |
| --- | --- |
| institute A's dashboards never contain institute B's data (names, ids, counts, activity, subscription), and growing B (or adding C) leaves A's responses byte-identical | `integration/dashboard.service.test.js` ("another institute never appears"), `security/dashboard.rls.test.js` (differential, with a control that can fail) |
| a branch admin never sees a sibling branch's or another tenant's branch; both read as "does not exist" | `integration/dashboard.service.test.js`, `security/dashboard.attacks.test.js` (identical 404 bodies), `security/dashboard.rls.test.js` |
| platform data requires `dashboard.platform`; institute roles get `403` | `security/dashboard.authorization-matrix.test.js` |
| every route × every caller; the route list is read from the router, so a new route cannot escape | `security/dashboard.authorization-matrix.test.js` |
| the route gate and the service check each refuse on their own, and a refused service call issues **zero** queries | `security/dashboard.service-authorization.test.js` |
| a missing / partial / forged-looking access context is refused (deny by default), never a crash | `security/dashboard.service-authorization.test.js` |
| `.unscoped()` / `skipTenantScope` appear only inside `getPlatformDashboard`, behind `dashboard.platform`; every tenant id comes from the `AccessContext` | `security/dashboard.rls.test.js` (static inspection) |
| no dashboard file can write; the controller reads only `req.query.branch`, the cookie hint and what `resolveAccess` attached | `security/dashboard.rls.test.js` |
| tutors / students / parents get no admin dashboard | `security/dashboard.authorization-matrix.test.js`, `api/dashboard.routing.test.js` |
| forged, expired, `alg:none` and malformed sessions are refused; a deactivated or deleted user loses the dashboard at once | `security/dashboard.attacks.test.js` |
| no credential, internal field, stack or other user's e-mail in any response of any role | `security/dashboard.attacks.test.js` |
| parallel requests of different tenants never see each other (nothing is cached or shared) | `security/dashboard.attacks.test.js` |
| a dashboard costs the same number of queries however much data exists (no N+1), every read is bounded, responses stay small | `integration/dashboard.performance.test.js` |

Findings in *shared* middleware that these tests surfaced, and that are outside this module, are listed in
[VERIFICATION.md](./VERIFICATION.md#known-follow-ups-outside-this-module).
