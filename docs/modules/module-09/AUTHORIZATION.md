# Module 09 — Authorization

Authorization is **deny by default** and enforced at five layers: the **route** (`requirePermission`), the **service** (`assertAllowed` on the
loaded student's branch), the **data layer** (`tenantScope` + `branchScopeFilter`), the **plan** (entitlement and usage limit) and the **UI**
(convenience only — hiding a button is never authorization). It builds on the existing `AccessContext` and `decide()`; nothing is re-implemented.

## 1. Permissions

Only permissions that are actually enforced exist.

| Permission | Meaning | Write? (branch status gate) |
| --- | --- | :-: |
| `student.create` | admit a student into a branch | ✔ |
| `student.read` | list and open students (identity, status, branch, admission data) | |
| `student.update` | edit profile fields (never status, branch, admission number) | ✔ |
| `student.manage_status` | change a student's status (including reinstating) | ✔ |
| `student.archive` | archive a completed / withdrawn student | ✔ |
| `student.view_sensitive_fields` | see date of birth, gender, phone, e-mail and address | |

Not created, because nothing would enforce them: `student.delete` (no deletion exists), `student.manage_documents` (documents not implemented),
`student.export` (no export). Permission ≠ entitlement: `student.create` says **who** may admit; the `students.max` entitlement says **how many** the
plan allows. Both must pass.

## 2. Role matrix

| Permission | `SUPER_ADMIN` | `INSTITUTE_ADMIN` | `BRANCH_ADMIN` | `TUTOR` | `STUDENT` | `PARENT` |
| --- | :-: | :-: | :-: | :-: | :-: | :-: |
| `student.create` | ✘ | ✔ any branch | ✔ granted branches | ✘ | ✘ | ✘ |
| `student.read` | ✘ | ✔ | ✔ granted branches | ✘ | ✘ | ✘ |
| `student.update` | ✘ | ✔ | ✔ granted branches | ✘ | ✘ | ✘ |
| `student.manage_status` | ✘ | ✔ | ✔ granted branches | ✘ | ✘ | ✘ |
| `student.archive` | ✘ | ✔ | ✘ | ✘ | ✘ | ✘ |
| `student.view_sensitive_fields` | ✘ | ✔ | ✔ | ✘ | ✘ | ✘ |

* **`SUPER_ADMIN` has no student permission.** Student records are personal data about minors owned by the institute; the platform view must not be a way to browse
  them (the same reasoning as Module 08, where the platform administrator has no institute or branch dashboard). Platform support goes through the
  institute's own administrators. This is a deliberate, tested decision — widening it is a reviewed change to `permissions.js`.
* **`TUTOR`** gets nothing automatically. Future tutor access must be **assignment-scoped** (only the students of the batches a tutor teaches),
  which needs the batch module. There is no "all students of my branch" shortcut for tutors.
* **`STUDENT`** has no administrative student access; a future self-service portal would read *only their own record* through a verified link.
* **`PARENT`** has none: access will require a verified guardian relationship (Module 10) *and* a permission. Until then a parent can read nothing.
* **`BRANCH_ADMIN` cannot archive**: archiving is a record-retention decision and stays at institute level.
* `student.view_sensitive_fields` is held by both administrator roles today; it exists so a future role (a tutor who needs a roll call, a counsellor) can
  see students **without** contact details or dates of birth. Without it those fields are *omitted from the response*, not blanked.

## 3. Scope rules

Every operation resolves the actor's scope from the **server** (`resolveAccess` → `AccessContext`); no identifier from the browser is authority.

| Rule | Behaviour |
| --- | --- |
| Tenant | every query is `.byTenant(access.instituteId)`; a student of institute A is invisible to institute B (404, never 403) |
| Institute-wide roles (`INSTITUTE_ADMIN`) | all branches of their institute |
| Branch-scoped roles (`BRANCH_ADMIN`) | only students whose `branchId` is in the caller's active-membership grants; a branch administrator with no grant sees an empty list and gets 404 on every id |
| Branch status gate | writes (`create`, `update`, `manage_status`, `archive`) on a student of a **suspended** branch are refused for branch administrators (`BRANCH_SUSPENDED`) and allowed for institute administrators; on an **archived** branch they are refused for everyone (`BRANCH_ARCHIVED`). Reads are unaffected. |
| Client-supplied `branchId` (create, filter) | validated as an id, then resolved with `loadScopedBranch` (tenant **and** branch scope) — outside it is `404 Branch not found`, the same answer as a missing branch |
| Client-supplied student id | validated as an id, then resolved inside tenant and branch scope — outside it is `404 Student not found`, the same answer as a missing student |

## 4. Order of checks

Chosen so nothing is revealed to a caller who may not know it (the Module 06 order):

1. the role holds the permission at all → `403` (decided at the route and again in the service, before any data is read)
2. the target exists **inside the caller's tenant and branch scope** → `404` otherwise (existence is never confirmed)
3. the permission on that specific branch and its status → `403` with a reason code (`BRANCH_SUSPENDED`, `BRANCH_ARCHIVED`)
4. input validation (strict zod) → `400`
5. the plan: entitlement and usage limit → `403 PLAN_LIMIT_REACHED` / subscription code
6. the write, with the status pinned in the filter → `409` on a duplicate or a concurrent change
7. the audit event

## 5. Inputs the server ignores or refuses

| Client-supplied | Treatment |
| --- | --- |
| `instituteId`, `createdBy`, `updatedBy`, `archivedAt`, `enrollments`, `searchTerms`, `dedupeKey`, `admissionNumber` in a body | **`400`** (strict schemas: unknown keys are rejected by name, never silently ignored) |
| `status` in a create or update body | `400` — a status changes only through `POST /:id/status` and the lifecycle table |
| `branchId` in an **update** body | `400` — a student's branch is immutable (a transfer is a later operation) |
| `branchId` in a create body | accepted **only as a claim**, resolved inside the caller's scope |
| `role`, `institute`, `plan`, `limit`, `usage` anywhere | ignored / refused; the plan and usage come from Module 07 on the server |
| `X-Institute-Id` | not honoured by these routes (the platform administrator has no student access to target) |
| unknown query parameters on a list | stripped (they cannot widen scope) |
| non-allow-listed `sort` / `status` / `page` / `limit` values | `400` |

## 6. What each endpoint requires

| Endpoint | Route gate | Service check |
| --- | --- | --- |
| `GET /api/students` | `student.read` | scope filter by branch grants; sensitive fields only with `student.view_sensitive_fields` |
| `POST /api/students` | `student.create` | the target branch resolved in scope; `student.create` on that branch (status gate); entitlement; usage limit |
| `GET /api/students/:id` | `student.read` | student resolved in scope |
| `PATCH /api/students/:id` | `student.update` | resolved in scope; `student.update` on the branch (status gate); sensitive fields editable only with `student.view_sensitive_fields` |
| `POST /api/students/:id/status` | `student.manage_status` | resolved in scope; permission on the branch; legal transition; capacity when reinstating |
| `POST /api/students/:id/archive` | `student.archive` | resolved in scope; permission on the branch; only `completed` / `withdrawn` |
| `GET /api/students/:id/history` | `student.read` | resolved in scope |

Anonymous callers get `401` everywhere; a role without the permission gets `403` before any data is read; every response is `Cache-Control: no-store`.

## 7. Tests that prove it (Sprint 09)

An authorization matrix (every route × every actor, the route list read from the router), service-level authorization (each layer refuses on its own,
a refused call issues **zero** queries), a tenant-isolation static check and a differential test, cross-branch and id-manipulation attacks, a
plan-limit bypass and concurrency suite, sensitive-field leakage tests, and a mutation check of the guards. See TESTING.md.
