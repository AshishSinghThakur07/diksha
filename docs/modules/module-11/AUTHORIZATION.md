# Module 11 — Authorization

Authorization is **deny by default** and enforced at five layers: the **route** (`requirePermission`), the **service** (`assertAllowed`, and for
branch-scoped actions, on the loaded branch), the **data layer** (`tenantScope` + branch-scope filters), the **plan** (entitlement and usage
limit) and the **UI** (convenience only — hiding a button is never authorization). It builds on the existing `AccessContext` and `decide()`;
nothing is re-implemented.

## 1. Permissions

Only permissions that are actually enforced exist (the Module 09 rule).

| Permission | Meaning | Write? (branch status gate, when it targets a branch) |
| --- | --- | :-: |
| `tutor.create` | create a tutor record in the institute | |
| `tutor.read` | list and open tutor records (identity, contact, employment, expertise, branches) | |
| `tutor.update` | edit profile / contact / professional / employment fields (never status, never `tutorCode`) | |
| `tutor.manage_status` | change status among `active` / `inactive` / `suspended`, and reinstate from `archived` | |
| `tutor.archive` | archive a tutor (the one action that can set `status: archived`) | |
| `tutor.manage_branches` | assign / remove a tutor's branch associations | ✔ (on the **target branch**) |
| `tutor.view_sensitive_fields` | see date of birth, phone, alternate phone, e-mail, and internal notes | |
| `tutor.manage_account_link` | link / unlink a tutor record to an existing `TUTOR`-role login account | |

Not created, because nothing would enforce them: `tutor.delete` (no deletion exists), `tutor.manage_documents` (documents not implemented —
`DOCUMENTS.md`), `tutor.export` (no export). Permission ≠ entitlement: `tutor.create` says **who** may create a record; the already-reserved
`tutors.max` entitlement says **how many** the plan allows. Both must pass.

## 2. Role matrix

| Permission | `SUPER_ADMIN` | `INSTITUTE_ADMIN` | `BRANCH_ADMIN` | `TUTOR` | `STUDENT` | `PARENT` |
| --- | :-: | :-: | :-: | :-: | :-: | :-: |
| `tutor.create` | ✘ | ✔ | ✔ | ✘ | ✘ | ✘ |
| `tutor.read` | ✘ | ✔ | ✔ scoped to assigned branches | ✘ | ✘ | ✘ |
| `tutor.update` | ✘ | ✔ | ✔ scoped | ✘ | ✘ | ✘ |
| `tutor.manage_status` | ✘ | ✔ | ✔ scoped | ✘ | ✘ | ✘ |
| `tutor.archive` | ✘ | ✔ | ✘ | ✘ | ✘ | ✘ |
| `tutor.manage_branches` | ✘ | ✔ any branch | ✔ **their own granted branches only** | ✘ | ✘ | ✘ |
| `tutor.view_sensitive_fields` | ✘ | ✔ | ✔ | ✘ | ✘ | ✘ |
| `tutor.manage_account_link` | ✘ | ✔ | ✘ | ✘ | ✘ | ✘ |

* **`SUPER_ADMIN` has no tutor permission** — the same reasoning Module 09 applied to students: institute staff records are the institute's own
  data, and the platform view must not be a way to browse them. Platform support goes through the institute's own administrators.
* **A tutor record is "scoped" to a `BRANCH_ADMIN` through its branch *associations*, not a single `branchId`.** Because a tutor may be assigned
  to several branches, a branch administrator may read/update/manage the status of a tutor **if the tutor is assigned to at least one branch the
  administrator is granted** (the server checks this for every operation — see §3). A tutor assigned to *no* branch at all is visible only to
  institute-wide roles (there is no branch grant that could include it).
* **`tutor.manage_branches` is deliberately distinct from `branch.manage_members`.** Assigning a tutor *record* to a branch only tags an existing,
  already-created-and-owned record with a work location; it grants no login access to anything. Granting *login* access to a branch
  (`branch.manage_members`, which only institute-wide roles hold — see Module 06) is a materially more sensitive action. For this reason
  `BRANCH_ADMIN` holds `tutor.manage_branches`, but only **on branches they are themselves granted**: assigning a tutor to a branch outside their
  grant resolves that branch with `loadScopedBranch` and is a `404`, exactly like every other out-of-scope branch lookup. Removing an assignment
  requires the same permission on the branch being removed.
* **`tutor.archive` and `tutor.manage_account_link` stay institute-level.** Archiving is a record-retention decision; linking a staff record to a
  login identity is a security-sensitive action with no per-branch meaning — both stay off the `BRANCH_ADMIN` grant, exactly as `student.archive`
  stayed off it in Module 09.
* **`TUTOR`, `STUDENT`, `PARENT` get nothing automatically.** A future tutor self-service portal would read *only the tutor's own, linked*
  record — that is out of this module's scope (ARCHITECTURE.md §12) and would be its own reviewed change.
* `tutor.view_sensitive_fields` is held by both administrator roles today, mirroring Module 09's reasoning: without it, the sensitive fields are
  **omitted from the response**, not blanked, so a missing key can never be mistaken for "no value."

## 3. Scope rules

Every operation resolves the actor's scope from the **server** (`resolveAccess` → `AccessContext`); no identifier from the browser is authority.

| Rule | Behaviour |
| --- | --- |
| Tenant | every query is `.byTenant(access.instituteId)`; a tutor of institute A is invisible to institute B (`404`, never `403`) |
| Institute-wide roles (`INSTITUTE_ADMIN`) | every tutor of their institute, regardless of branch assignment |
| Branch-scoped roles (`BRANCH_ADMIN`) | only tutors that have **at least one** `TutorBranchAssignment` row whose `branchId` is in the caller's active-membership grants; a branch administrator with no grant, or whose granted branches hold no tutors, sees an empty list and gets `404` on every id |
| Branch status gate (on `tutor.manage_branches` only) | assigning/removing a branch on a **suspended** branch is refused for branch administrators (`BRANCH_SUSPENDED`) and allowed for institute administrators; on an **archived** branch it is refused for everyone (`BRANCH_ARCHIVED`). This mirrors how writes to a branch's data are gated elsewhere; it does not apply to the tutor record's own fields, which have no single "branch" to gate on. |
| Client-supplied `branchId` (assign, filter) | validated as an id, then resolved with `loadScopedBranch` (tenant **and** branch scope) — outside it is `404 Branch not found` |
| Client-supplied tutor id | validated as an id, then resolved inside tenant (and, for `BRANCH_ADMIN`, assignment) scope — outside it is `404 Tutor not found`, the same answer as a missing tutor |

## 4. Order of checks

Chosen so nothing is revealed to a caller who may not know it (the Module 06/09 order):

1. the role holds the permission at all → `403` (decided at the route and again in the service, before any data is read)
2. the target exists **inside the caller's tenant (and, for branch-scoped roles, assignment) scope** → `404` otherwise (existence is never confirmed)
3. for `tutor.manage_branches`: the permission on the **target branch** and its status → `403` with a reason code
4. the record is not archived (for actions other than reinstating it) → `409`
5. input validation (strict zod) → `400`
6. the plan: entitlement and usage limit (create, reinstate) → `403 PLAN_LIMIT_REACHED` / subscription code
7. the write, with the status pinned in the filter → `409` on a duplicate or a concurrent change
8. the audit event

## 5. Inputs the server ignores or refuses

| Client-supplied | Treatment |
| --- | --- |
| `instituteId`, `createdBy`, `updatedBy`, `archivedAt`, `archivedBy`, `searchTerms`, `tutorCode`, `status`, `linkedUserId`, `linkedAt`, `linkedBy` in a create/update body | **`400`** (strict schemas: unknown keys are rejected by name, never silently ignored) |
| `status` in a create or update body | `400` — a status changes only through `POST /:id/status` and `POST /:id/archive` |
| `branchId`(s) in a create/update body for the **tutor record itself** | `400` — a tutor's branches are managed only through `POST/DELETE /:id/branches…`, never as part of the profile |
| `userId` ownership/role claims on a link request | ignored — the server independently loads the user and re-verifies institute + canonical role; only the id itself is taken from the request |
| `role`, `institute`, `plan`, `limit`, `usage` anywhere | ignored/refused; the plan and usage come from Module 07 on the server |
| `X-Institute-Id` | not honoured by these routes (the platform administrator has no tutor access to target) |
| unknown query parameters on a list | stripped (they cannot widen scope) |
| non-allow-listed `sort` / `status` / `branch` / `page` / `limit` values | `400` |

## 6. What each endpoint requires

| Endpoint | Route gate | Service check |
| --- | --- | --- |
| `GET /api/tutors` | `tutor.read` | scope filter by branch-assignment grants; sensitive fields only with `tutor.view_sensitive_fields` |
| `POST /api/tutors` | `tutor.create` | entitlement; usage limit; no branch targeting at creation (assignment is a separate step) |
| `GET /api/tutors/:id` | `tutor.read` | tutor resolved in scope |
| `PATCH /api/tutors/:id` | `tutor.update` | resolved in scope; not archived; sensitive fields editable only with `tutor.view_sensitive_fields` |
| `PATCH /api/tutors/:id/expertise` | `tutor.update` | resolved in scope; not archived |
| `POST /api/tutors/:id/status` | `tutor.manage_status` | resolved in scope; legal transition (never a direct target of `archived`); capacity when reinstating |
| `POST /api/tutors/:id/archive` | `tutor.archive` | resolved in scope; institute-wide only |
| `GET /api/tutors/:id/branches` | `tutor.read` | resolved in scope |
| `POST /api/tutors/:id/branches` | `tutor.manage_branches` | tutor resolved in scope; **target branch** resolved in the caller's own scope + status gate; duplicate prevented |
| `DELETE /api/tutors/:id/branches/:branchId` | `tutor.manage_branches` | same as above |
| `POST /api/tutors/:id/link-account` | `tutor.manage_account_link` | institute-wide only; target user re-verified (same institute, canonical `TUTOR` role, not already linked) |
| `POST /api/tutors/:id/unlink-account` | `tutor.manage_account_link` | institute-wide only |

Anonymous callers get `401` everywhere; a role without the permission gets `403` before any data is read; every response is `Cache-Control:
no-store`.

## 7. Tests that prove it (Sprint 09)

An authorization matrix (every route × every actor, the route list read from the router), service-level authorization (each layer refuses on its
own), a tenant-isolation and cross-branch test, id-manipulation attacks, an unauthorized-account-linking test, a plan-limit bypass and
concurrency suite, sensitive-field leakage tests. See `TESTING.md`.
