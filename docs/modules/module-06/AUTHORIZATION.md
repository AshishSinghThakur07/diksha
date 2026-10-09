# Module 06 — Branch Authorization

Authorization is deny-by-default and enforced in three independent places:

1. **UI** — hides actions the caller cannot perform (convenience only).
2. **Server** — `resolveAccess` + `branch.service` authorize every operation.
3. **Data layer** — the `tenantScope` Mongoose plugin refuses tenant-less queries (the MongoDB stand-in for RLS).

## 1. Roles

Canonical roles (`server/src/authorization/roles.js`): `SUPER_ADMIN`, `INSTITUTE_ADMIN`, `BRANCH_ADMIN`, `TUTOR`, `STUDENT`, `PARENT`.

Legacy `User.role` → canonical role:

| `User.role` | Canonical | Scope |
| --- | --- | --- |
| `super_admin` | `SUPER_ADMIN` | platform-wide |
| `owner` | `INSTITUTE_ADMIN` | every branch of their institute |
| `admin` | `BRANCH_ADMIN` | only branches in their active memberships |
| `teacher` | `TUTOR` | only branches in their active memberships |
| `student` | `STUDENT` | only branches in their active memberships |
| `parent` | `PARENT` | only branches in their active memberships |
| anything else | *(none)* | no access |

## 2. Permissions (`resource.action`)

Only permissions Module 06 uses exist. `branch.delete` is intentionally **not** defined (no hard delete).

| Permission | Meaning |
| --- | --- |
| `branch.create` | create a branch in the caller's institute |
| `branch.read` | list/read branches within scope |
| `branch.update` | edit profile, address, contact |
| `branch.manage_settings` | edit localization overrides |
| `branch.activate` / `branch.suspend` / `branch.archive` | lifecycle transitions |
| `branch.read_members` | list a branch's members |
| `branch.manage_members` | assign / remove branch members |

## 3. Role → permission matrix

| Permission | SUPER_ADMIN | INSTITUTE_ADMIN | BRANCH_ADMIN | TUTOR | STUDENT | PARENT |
| --- | :-: | :-: | :-: | :-: | :-: | :-: |
| `branch.create` | ✔ | ✔ | ✘ | ✘ | ✘ | ✘ |
| `branch.read` | ✔ all | ✔ own institute | ✔ own branches | ✔ own branches | ✔ own branches | ✔ own branches |
| `branch.update` | ✔ | ✔ | ✔ own branches¹ | ✘ | ✘ | ✘ |
| `branch.manage_settings` | ✔ | ✔ | ✔ own branches¹ | ✘ | ✘ | ✘ |
| `branch.activate` | ✔ | ✔ | ✘ | ✘ | ✘ | ✘ |
| `branch.suspend` | ✔ | ✔ | ✘ | ✘ | ✘ | ✘ |
| `branch.archive` | ✔ | ✔ | ✘ | ✘ | ✘ | ✘ |
| `branch.read_members` | ✔ | ✔ | ✔ own branches | ✘ | ✘ | ✘ |
| `branch.manage_members` | ✔ | ✔ | ✘ | ✘ | ✘ | ✘ |

¹ Only while the branch is `active`. For `suspended`/`archived` branches see §4.

Tutors/students/parents get only `branch.read` for branches they belong to, so the shell can show their branch name.
No other branch permission is granted to future roles (least privilege). Branches are serialized through one explicit
allow-list (`services/branch.dto.js`): **no role ever receives** `createdBy`, `updatedBy`, `instituteId` or `__v`, and
member data requires `branch.read_members`. Each branch also carries a `permissions` array — what *this* caller may
do on *this* branch — so the UI can offer only valid actions (a hint; the server re-checks everything).

## 4. Status gates

| Branch status | Writes (`update`, `manage_settings`, `manage_members`) | Lifecycle |
| --- | --- | --- |
| `active` | per matrix | per matrix |
| `suspended` | `INSTITUTE_ADMIN` / `SUPER_ADMIN` only (BRANCH_ADMIN is read-only) | activate / archive |
| `archived` | **nobody** (restore first) | activate (restore) only |

Also: the last `active` branch of an institute cannot be suspended or archived.

## 5. Resolution of the caller's scope

`resolveAccess` (after `protect` + `resolveTenant`) builds an **AccessContext** on the server:

```
{ userId, instituteId, role, isPlatformAdmin, isInstituteWide, branchGrants: Map<branchId, role> }
```

* `instituteId` comes from the authenticated `User`, never from the request.
* `branchGrants` come from `Membership` rows with `status: 'active'`, `instituteId` = the user's institute and
  `role` = the user's own canonical role (a stale or tampered membership with a different role grants nothing).
* A user who is `inactive` / `suspended` fails earlier in `protect`.

`can(access, permission, branch?)` returns true only if the role has the permission **and** the branch (when given)
is within scope **and** the status gate allows it.

## 6. HTTP semantics

| Situation | Response |
| --- | --- |
| Not authenticated | `401` |
| Malformed id | `400` |
| Branch exists but is outside the caller's tenant or branch scope | `404 Branch not found` (never confirms existence) |
| Branch visible but the action is not permitted for the role / status | `403` |
| Duplicate code/slug | `409` |
| Invalid transition / last-active-branch guard | `409` |
| Validation failure | `400` with per-field `errors` |

## 7. Branch selection (switching)

* `GET /api/branches/context` returns the caller's role, permissions, accessible branches and the **validated** active branch.
* `POST /api/branches/active { branchId }` verifies access server-side, then stores the id in an httpOnly cookie.
* The cookie is only a hint. Every read re-validates it against the caller's current grants; an invalid, revoked,
  archived or foreign branch id silently falls back to the default branch.
* Non-admin roles cannot select a non-`active` branch.

## 8. Membership rules

* Only `INSTITUTE_ADMIN` / `SUPER_ADMIN` assign or remove members (`branch.manage_members`).
* The request names **only a user id**. The membership role is derived from that user's own role on the server, so an
  assignment can never grant a role (no escalation through assignment).
* The user must already belong to the caller's institute (404 otherwise — other institutes' users are not revealed).
  Assignable roles: `BRANCH_ADMIN`, `TUTOR`. Institute-wide roles need no membership (409 `ROLE_NOT_ASSIGNABLE`).
* Only `active` memberships whose role matches the user's role count; a stale, tampered or inactive row grants nothing.
* `Membership` is a tenant-scoped model: every query must declare its institute or it throws.

## 9. Platform administrator

`SUPER_ADMIN` acts on **one institute at a time**, named with the `X-Institute-Id` header (validated; unknown → 404).
The header is **ignored for every other role**. Without it a platform admin is bound to their home institute. The
privilege comes from the stored role: deactivating or demoting the user removes it immediately.

## 10. Mass-assignment protection

Request bodies are parsed through whitelisting zod schemas (`.strict()`): unknown keys — including `instituteId`,
`createdBy`, `status`, `isHeadOffice`, `role` — are rejected with `400`. `instituteId` and `createdBy` are additionally
`immutable` in the Mongoose schema.
