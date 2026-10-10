# Module 06 — Branch Management: Architecture & Audit

> Sprint 01 deliverable. Updated as later sprints land; the final state is confirmed in `VERIFICATION.md`.

## 1. Read this first: how the brief maps to this repository

The Module 06 brief was written against the original Next.js + TypeScript + Supabase design
(PostgreSQL, RLS, `branch_memberships` table, `npm run typecheck`). **The repository on branch
`migration/mern-javascript` is a MERN rebuild in plain JavaScript on MongoDB.** The brief also
assumes Modules 03–05 delivered authentication, RBAC and institute management on this stack. They did not:
in this repo "Module 04" is the MongoDB foundation and "Module 05" is the UI design system.

So Module 06 follows the brief's *intent* and adapts the *mechanism*:

| Brief says | What Module 06 does on MERN | Why |
| --- | --- | --- |
| PostgreSQL RLS | **Tenant-scope Mongoose plugin** (`utils/schema/tenantScope.js`): every query/aggregate on a scoped model must carry a tenant id or it throws. Defence-in-depth beneath the service layer. | MongoDB has no RLS. A model-level guard is the closest equivalent that is not bypassable by forgetting a `where`. |
| `branch_memberships` table | Reuse the existing **`Membership`** model (`userId`, `instituteId`, `role`, `branchIds[]`, `status`). | Avoids a duplicate collection; the model already exists and is the documented place for branch scope. |
| Module 04 RBAC | **Minimal RBAC layer** in `server/src/authorization/` (roles, `resource.action` permissions, access context). | It does not exist yet. It is deliberately small and self-contained so a future full RBAC module can replace its internals without changing call sites. |
| Supabase / SQL migrations | Idempotent Node migration script (`server/scripts/migrate-branches.js`) + Mongoose indexes. | There is no SQL. |
| `npm run typecheck` | N/A (no TypeScript). Replaced by ESLint + `vite build` + tests. | Project is JavaScript. |
| `postal_code` | `pincode` | Repo convention (`Institute.address.pincode`, `User.profile.address.pincode`). |
| UUID primary keys | MongoDB `ObjectId` | Repo convention. |

## 2. Audit of existing code

### Existing (reused, not rebuilt)

- `models/Branch.js` — tenant-owned entity (`instituteId`, `name`, `slug`, `code`, contact, address, `status`, `isHeadOffice`), unique `(instituteId, slug)`.
- `models/Membership.js` — `userId`, `instituteId`, canonical uppercase `role`, `branchIds[]`, `status`.
- `middleware/auth.middleware.js` `protect` — JWT from HTTP-only cookie / bearer → `req.user`.
- `middleware/tenant.middleware.js` `resolveTenant` — loads the institute from `req.user.instituteId`, rejects non-active institutes.
- `middleware/error.middleware.js` — maps Mongoose / duplicate-key / cast / JWT errors.
- `utils/schema/baseSchema.js` — `STATUS`, `auditFields`, `slugValidator`, `phoneValidator`.
- Client: design-system components (`forms/`, `data-display/`, `feedback/`, `ui/`), `DashboardLayout`, `SidebarNav` + `NAVIGATION_CONFIG`, `AuthContext`, axios `api` instance, `vite-plugin-pwa`.
- Seed script with two institutes and one head-office branch each.

### Missing (built in this module)

| Gap | Resolution |
| --- | --- |
| Roles/permissions layer (`authorize()` is a documented no-op) | `authorization/` (Sprint 03) |
| Branch service, validators, controller, routes | Sprints 03–07 |
| Branch lifecycle rules | Sprint 05 |
| Branch membership operations | Sprint 06 |
| Settings inheritance | Sprint 07 |
| Branch UI + switcher + active-branch context | Sprint 08 |
| Tests (`tests/*` hold only `.gitkeep`), no `npm test` | Sprints 02–10 (`node:test` + `mongodb-memory-server`) |
| No ESLint config for the server (`npm run lint` fails: ESLint 9 needs a flat config) | Sprint 02 |

### Incorrect / inconsistent (fixed here where they affect branches)

| # | Finding | Severity | Resolution |
| --- | --- | --- | --- |
| A1 | Two role vocabularies: `User.role` is `owner/admin/teacher/student/parent`; `Membership.role` and all docs use `SUPER_ADMIN…PARENT`. | Medium | One canonical vocabulary (`authorization/roles.js`) plus an explicit legacy→canonical map. `User.role` gains `super_admin`. |
| A2 | `Branch.code` is optional, defaults to `''`, and is **not unique**. | Medium | Required, upper-cased, pattern-checked, unique per institute. |
| A3 | `Branch.status` reuses the shared enum, which allows `inactive`/`pending` — states with no branch meaning. | Low | Restricted to `active | suspended | archived`. |
| A4 | `Branch.address` lacks `line2`/`country`; no contact person; no localization settings. | Low | Added (Sprint 02). |
| A5 | `/auth/login` and `/auth/me` do not return `role`/`instituteId`, but `DashboardLayout` reads `user.role`. | Medium | Both fields added to the response. *(Already done for login, signup, me and account/profile by the auth-onboarding change — `utils/serializers.js`; see [mern-authentication.md](../module-03/mern-authentication.md).)* |
| A6 | Tenant doc says cross-tenant access returns **403**, which confirms the resource exists (ID enumeration). | Medium | Out-of-scope branches return **404**. 403 is used only when the resource *is* visible but the action is not permitted. |

### Unsafe (pre-existing, outside Module 06)

| # | Finding | Severity | Decision |
| --- | --- | --- | --- |
| U1 | `routes/institute.routes.js`: any authenticated user can create, list, read, update (including `status`/`subscriptionPlan`) and archive **any** institute. The file says authorization "will be added in Module 05". | **High** | **Out of scope** (Institute Management) for Module 06. *Mitigated by the auth-onboarding change* (it made signup work, which turned this from latent into exploitable): `middleware/instituteAccess.middleware.js` limits create/list to platform admins, read to the caller's own institute (others: 404), update/archive to its owner, and status/plan/limits to platform admins — see [mern-authentication.md](../module-03/mern-authentication.md). Full RBAC for institutes is still a follow-up. Branch isolation does not depend on it: branch queries are tenant-scoped from the authenticated user, never from the institute routes. |
| U2 | `auth.controller.signup` creates a `User` without the schema-required `instituteId`/`role`, and writes `preferredLanguage`/`avatarUrl` fields that are not in the schema, so self-signup cannot succeed. | Medium | **Resolved outside Module 06** by the auth-onboarding change: signup is now institute onboarding (new institute + `owner`, rollback on failure; `role`/`instituteId` never taken from the client) — [ADR-002](../../decisions/ADR-002-mern-institute-onboarding.md). No branch is created at onboarding; an institute starts with none. |

## 3. Layered design

```
Browser
  └─ React UI  (permission-gated rendering — UX only, never a boundary)
       └─ axios /api/branches/*
            ├─ protect                  authentication (JWT cookie)
            ├─ resolveTenant            institute from the *authenticated user*, must be active
            ├─ resolveAccess            AccessContext = canonical role + branch grants from Membership
            ├─ controller               parse → call service → shape response (thin)
            ├─ branch.service           authorization + validation + lifecycle + business rules
            │     ├─ authorization/     can(access, permission, branch?)  — deny by default
            │     ├─ validators/        zod schemas, whitelisted fields only
            │     └─ models/Branch      tenantScope plugin — query without tenant ⇒ throws
            └─ error middleware         safe, typed, no internals
```

Rules that follow from this:

1. **Identity and scope are resolved on the server.** `instituteId`, `role`, `userId`, `branchIds` in a request body/query are ignored or rejected. The only client-supplied identifier honoured is the `:branchId` route param, and it is treated as an *untrusted lookup key*: it is always combined with the caller's tenant and branch scope.
2. **The service layer is the authority**, not the controller. Every exported service function takes the `AccessContext` as its first argument and authorizes before touching data. Controllers cannot "forget" a check.
3. **Deny by default.** No grant ⇒ no access. Unknown role ⇒ no permissions.
4. **Defence in depth.** If a service query were written without a tenant filter, the Mongoose plugin throws instead of leaking data.
5. **Branch selection is not a boundary.** The selected branch is an httpOnly cookie that is re-validated against the caller's grants on every request that reads it.

## 4. Decisions

| ID | Decision | Alternatives rejected |
| --- | --- | --- |
| D1 | Roles are canonical uppercase (`SUPER_ADMIN`…`PARENT`). Legacy `User.role` maps: `owner→INSTITUTE_ADMIN`, `admin→BRANCH_ADMIN`, `teacher→TUTOR`, `student→STUDENT`, `parent→PARENT`, `super_admin→SUPER_ADMIN`. | Migrating `User.role` values (touches auth, nav, seed, docs; not needed to deliver branches). |
| D2 | `admin → BRANCH_ADMIN` (least privilege). A legacy `admin` has **no** branch access until an institute admin assigns a branch. | Mapping `admin` to `INSTITUTE_ADMIN` (would silently over-grant). |
| D3 | A membership's role is **derived from the user's own role** on the server; the client never chooses it. Assignable roles: `BRANCH_ADMIN`, `TUTOR` (per `docs/security/authorization.md` role-assignment rules). | Client-supplied role (privilege escalation); allowing students/parents now (belongs to Student/Parent modules). |
| D4 | Institute admins and super admins are never given branch memberships; their access is institute-wide / platform-wide by role. | Per-branch rows for admins (stale-grant risk). |
| D5 | Branch settings are nullable overrides; `null` means *inherit*. Effective value = branch override → institute setting → platform default. | Copying institute settings into every branch (drift). |
| D6 | No hard delete. `DELETE` is not exposed. Lifecycle is `active ⇄ suspended`, `active|suspended → archived`, `archived → active` (restore). | Hard delete (future modules will hold `branchId` references). |
| D7 | The last `active` branch of an institute cannot be suspended or archived. | Allowing an institute with zero operational branches. |
| D8 | Out-of-scope branch ⇒ **404**; visible-but-forbidden action ⇒ **403**; malformed id ⇒ **400**. | 403 for everything (existence oracle). |
| D9 | `institute.settings.maxBranches` (default 1) is **not** enforced. | Enforcing it would block normal multi-branch use until a subscription module can raise it. Documented as a known limitation. |
| D10 | Tests use Node's built-in `node:test` against a real MongoDB (`mongodb-memory-server`), in the repo's root `tests/` folder. | Vitest/Jest (extra dependency; `docs/testing` targets the legacy TypeScript stack); mocking Mongoose (cannot prove isolation). |

## 5. Out of scope (not implemented)

Students, parents, tutors (as managed entities), batches, courses, subjects, attendance, fees, payments, exams,
assignments, timetable, notifications, AI, analytics, reports, communication. The branch dashboard shows
"Coming soon" placeholders only.
