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
| branch team size | ✘ | ✔ | ✔ (`branch.read_members`) |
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
| non-`GET` methods | `404` — there is no write endpoint in this module |

## 6. Isolation guarantees (and the tests that prove them)

| Guarantee | Test |
| --- | --- |
| institute A's dashboard never contains institute B's data (names, ids, counts, activity, subscription) | `dashboard.institute.test`, `dashboard.attacks.test` |
| a branch admin never sees a sibling branch's or other tenant's branch | `dashboard.branch.test`, `dashboard.attacks.test` |
| platform data requires platform permission; institute roles get `403` | `dashboard.authorization-matrix.test` |
| every route × every caller, route list read from the router | `dashboard.authorization-matrix.test` |
| the route gate and the service check each refuse on their own | `dashboard.service-authorization.test` |
| `.unscoped()` / aggregate bypass appears only in the platform dashboard path, behind `dashboard.platform` | `dashboard.rls.test` (static inspection) |
| tutors / students / parents get no admin dashboard | `dashboard.authorization-matrix.test` |
