# Module 09 — Student Management: audit and architecture

> Sprint 01. Everything here is derived from the code as it is on `main` (`324ea45`, 2026-10-10), not from the brief's assumptions.
> Later sprints add a section "As built" at the end; where it differs from the plan, that section is current.

## 1. How the brief maps to this repository

The brief speaks Supabase / PostgreSQL / UUIDs / RLS / TypeScript. DIKSHA's live stack is **MERN in plain JavaScript** (Express + Mongoose + React/Vite).
Modules 06–08 already established the mechanism for each concept; Module 09 reuses it.

| Brief says | Here | Consequence |
| --- | --- | --- |
| UUID primary keys | MongoDB `ObjectId` (repo convention) | `id` is the 24-hex string in every DTO |
| RLS | `tenantScope` plugin: a query without `.byTenant(instituteId)` throws; `branchScopeFilter(access)` for branch scope | every student query is tenant-scoped; the plugin is the "RLS" tested in Sprint 09 (static allow-list + differential + direct-model tests) |
| Migrations | idempotent Node scripts under `server/scripts` + Mongoose indexes (`syncIndexes`) | `migrate-students.js`, with a replay test |
| Supabase Storage | **does not exist** in this repository (no storage provider, no multipart dependency, `storage.max` has no meter) | documents are **NOT IMPLEMENTED** (§8); the boundary is documented |
| Supabase Auth / account linking | `User` + `Membership`; no student↔account link model | a student record is not an account; no link is created (§6) |
| `student.*` permissions via RBAC | `authorization/permissions.js` (`resource.action`, deny by default) | six new permissions (AUTHORIZATION.md) |
| Audit infrastructure | **only** `subscription_events` (append-only, subscription-specific) | one new append-only `student_events` collection, same pattern |
| `npm run typecheck` | N/A: no TypeScript. JSDoc typedefs for the DTOs, **enforced by a test** (the Module 08 pattern); `npm run lint` is the static check | "Type checking" is reported as *not applicable* |
| Transactions | the test database is a **standalone** `mongod` and nothing in the code uses transactions | the enrollment is **one document write** (§5) |

## 2. What actually exists (audit of Modules 04–08)

| Concern | State | Where |
| --- | --- | --- |
| Student code | **none.** Only: a comment naming `student.create` + `requireCapacity('students.max')` as the intended wiring; an interim `students` usage meter that counts `User` documents with `role: 'student'`; a disabled "Students" sidebar item (`/dashboard/students`); a `student` legacy role mapped to canonical `STUDENT` | `subscription/gating.js`, `subscription/usage.js`, `client/src/constants/navigation.jsx` |
| Authorization | **done**: canonical roles, `resource.action` permissions, `AccessContext` (`instituteId`, `role`, `isInstituteWide`, `branchGrants`), deny-by-default `decide()` with a branch status gate for write permissions, `loadScopedBranch` (404 outside tenant/branch scope) | `server/src/authorization/*`, `services/branch.policy.js` |
| Tenant isolation | **done**: `tenantScope` plugin on every tenant model | `utils/schema/tenantScope.js` |
| Branches | **done** (Module 06): scope, status gate, `Branch.BRANCH_STATUS` | `models/Branch.js`, `services/branch*.js` |
| Subscription | **done** (Module 07): `students.max` entitlement, `assertCapacity` / `checkLimit` (pre-check), post-write verification with rollback (the branch pattern), usage meters registered by name and replaceable with `registerMeter(name, fn, { replace: true })` | `subscription/*` |
| Dashboards | **done** (Module 08): quick-action registry, nav ↔ routes agreement test, service-worker rule | `services/dashboard.*`, `client/src/constants/implementedRoutes.js` |
| Validation | **done**: zod, strict body schemas (unknown keys → 400), `parse()` helper, `normalizePhone` | `validators/branch.validator.js` |
| Append-only audit | **pattern exists** (`appendOnly` plugin) | `utils/schema/appendOnly.js`, `models/SubscriptionEvent.js` |
| Storage | **none** | — |
| Transactions | **none** (standalone test `mongod`) | `server/scripts/run-tests.js` |
| Client building blocks | forms (`Input`, `Select`, `SearchInput`, `Textarea`), `Table`, `Modal`, `Badge`, `EmptyState`, `Skeleton`, `PlanLimitNotice`, `UsageMeter`, branch list / form / lifecycle-dialog patterns | `client/src/components/*`, `pages/branches/*` |
| Legacy parent link | `User.parentId` (a user pointing at a parent user) — **not** a student↔guardian model | `models/User.js` |

### Hooks Module 07 left for this module

* `subscription/usage.js`: *"students / tutors / admins count `User` documents (the only data that exists today). They will be replaced by the student
  / tutor modules with `registerMeter(name, fn, { replace: true })`."* → Module 09 replaces the **`students`** meter with a count of real student
  records (Sprint 04).
* `subscription/catalog.js`: *"Permission ≠ entitlement: `student.create` (who may) and `students.max` (how many the plan allows)."* → both checks run.
* `subscription/gating.js` / `middleware/subscription.middleware.js`: `assertCapacity(access, 'students.max')` and
  `planLimitError`, used exactly as `branch.service.js` uses them.

### Gaps found, and the minimum change for each

| Gap | Decision |
| --- | --- |
| The interim meter counts login accounts, not students | replaced by a meter over `Student` documents; existing student *accounts* are **not** converted into records (they carry no admission data or branch) — documented in ENROLLMENT.md |
| No audit trail for student changes | one append-only `student_events` collection; events only for implemented operations |
| No file storage | documents NOT IMPLEMENTED; no new provider introduced |
| Plan with `students.max = 0` ("student management not included") reads as "limit reached" | the service answers with the dedicated "not included in your plan" message (code `PLAN_LIMIT_REACHED`, `limit: 0`) and the UI says so |
| No guardian model | not built; the boundary is documented (§7) |

## 3. Domain model

```
Institute  (tenant)
   └── Branch  (status: active | suspended | archived)
         └── Student            one document: profile + status + embedded enrollment history
               · admission number  — unique per institute, assigned by the server
               · status            — active | inactive | suspended | completed | withdrawn   (+ archivedAt)
               · enrollments[]     — one open period while the student is enrolled; closed with an end reason
Counter        — per (institute, year) admission sequence
StudentEvent   — append-only audit trail (created / updated / status changed / archived)
```

A **student record is not an authentication account.** It has no password, no `userId`, no login. See §6.

## 4. Student identity and admission numbers

* **Internal id**: ObjectId. It is the only identifier used in URLs and APIs after creation; the admission number is a *label*, never a key.
* **Admission number**: human-readable, e.g. `STU-2026-0001` = `STU-<year of admission>-<sequence>` (sequence zero-padded to at least 4 digits,
  growing beyond 9999). The prefix and layout are a **platform default** in one module (`student/admission.js`); a per-institute prefix is a future
  setting. Numbers already issued are immutable, so changing the policy later never renumbers anyone.
* **Scope: unique per institute, not per branch.** Decision: students may later move between branches and an institute keeps one register;
  per-branch uniqueness would allow two "STU-2026-0001" in one institute and force renumbering on transfer. Enforced by the database: a **unique
  index on `(instituteId, admissionNumber)`**.
* **Generation**: server-side only (the client may not send one — strict schema). The sequence is an atomic `$inc` on a `Counter` document
  (`findOneAndUpdate` + `upsert`) per `(institute, year)`, so concurrent admissions never receive the same number. A failed admission after the
  increment leaves a **gap**; numbers are unique, not gap-free (documented). If a number is ever taken (an imported record), the unique index
  rejects it and the generator retries with the next value.
* Phone numbers and e-mail addresses are never identifiers.

## 5. Enrollment and atomicity

The brief's flow (validate → capacity → number → student → enrollment → confirm) needs the student and its enrollment record to appear
**together or not at all**. MongoDB multi-document transactions need a replica set, which this project's test and development databases are not, and
the brief forbids faking transactions in application code. So:

> **The enrollment history is embedded in the student document** (`enrollments[]`). Admission is **one insert**; a status change is **one
> `findOneAndUpdate`** that changes `status` and closes / opens an enrollment together. A single-document write is atomic in MongoDB, so there is
> nothing to orphan and no compensating logic for the student ↔ enrollment pair.

This is a deliberate reading of "`student_enrollments`" in the brief as a *concept*, not a mandatory collection ("create only entities justified"):
the history is bounded (a student has a handful of enrollments; capped at 50), is always read with the student, and a future batches module
references an enrollment by its `_id`. If a later module needs enrollments to have an independent lifecycle, they can be moved out then.

What is *not* atomic, and how it is handled:

| Write | Strategy |
| --- | --- |
| counter increment → student insert | a failure leaves a numbering gap; documented |
| student insert → plan-limit verification | **post-write verification with rollback** (the Module 06 `enforceBranchLimitAfterWrite` pattern): every writer counts again after its own insert and removes its own record if the total exceeds the limit. The last writer sees every survivor, so the limit is never exceeded even under a race; simultaneous writers at the boundary may all be refused (a retry succeeds). |
| student change → `student_events` insert | the event is written **after** the change and never fails the request (a failure is logged by code only). The lifecycle facts that matter (who admitted, who ended an enrollment and why) live **inside the document** (`startedBy`, `endedBy`, `endReason`), so they are atomic with the change. |

## 6. Student ≠ authentication account

Creating a student creates **no** `User`, no password and no membership. There is no `userId` on the student: adding one now would invent an
account-linking model the repository does not have. Future student login must connect a *verified* identity to the record through an invitation
workflow owned by a later module; the student's contact e-mail is **never** used to link accounts. Nothing in this module trusts a client-supplied user id.

## 7. Parent / guardian boundary

No guardian fields are stored on the student, and no guardian collection is created: Module 10 owns that model, and designing it here would risk
a conflicting schema. The integration contract Module 10 can rely on:

* a student is referenced by its stable `_id` (and always carries `instituteId` and `branchId`);
* the relationship will live in its own collection (`student_guardians`: `instituteId`, `studentId`, `guardianId`, relationship, flags) so that one
  student can have several guardians and one guardian several students;
* access for a guardian will be decided by that verified relationship plus a permission — the `PARENT` role has **no** student permission today;
* until then the only contact data is the student's own phone / e-mail (at least one is required so a record is never unreachable); Module 10
  may relax that rule once a guardian contact can satisfy it.

## 8. Documents — NOT IMPLEMENTED (documented reason)

The brief makes documents conditional ("if required"). The repository has no storage provider, no multipart / upload dependency and no storage
meter. Implementing uploads would mean **introducing a new storage provider**, which the brief says not to do unnecessarily, and a half-built
metadata model with no way to attach a file would be dead code. Documents are therefore omitted from this module. The requirements for the future
implementation are recorded in PRIVACY.md (private storage only, authorized upload and download, type and size limits, safe object names, no
public URLs, `student.manage_documents`, events `STUDENT_DOCUMENT_UPLOADED` / `_DELETED`). No `student.manage_documents` or `student.export`
permission is created now, because nothing would enforce them.

## 9. Status lifecycle (summary — DATA_MODEL.md has the table)

`active · inactive · suspended · completed · withdrawn`, plus an orthogonal **archived** flag. No hard delete anywhere: withdrawal is a status, and
archiving hides a record that is already `completed` or `withdrawn`. Archived and ended students do not count against the plan.

## 10. API and layering

```
React page → studentService (axios, cookie session; nothing about role / institute / branch is sent as proof)
  → /api/students → protect → resolveAccess → requirePermission(student.*)  [coarse]  → noStore
  → student.controller (thin) → student.service
        authorize (assertAllowed) → load within tenant + branch scope → validate (zod) → entitlement → write → event → DTO
        → models via .byTenant() (never .unscoped())
```

`GET/POST /api/students`, `GET/PATCH /api/students/:id`, `POST /api/students/:id/status`, `POST /api/students/:id/archive`,
`GET /api/students/:id/history`. Every response is `Cache-Control: no-store`; every body schema is strict; a student id from the URL is a
*claim*, resolved inside the caller's tenant and branch scope (404 otherwise — existence is never confirmed).

## 11. Decisions

| ID | Decision | Rejected alternative |
| --- | --- | --- |
| S1 | Admission number unique **per institute**, enforced by a unique index; generated by an atomic per-(institute, year) counter | per-branch numbers (collide across branches, renumber on transfer); `max + 1` (races) |
| S2 | Enrollment history **embedded**; admission and status change are single-document writes | a separate collection + application-level rollback (a fake transaction) |
| S3 | Plan limit: pre-check + post-write verification with rollback, on a **meter that counts real student records** | trusting the pre-check alone (races); keeping the interim meter (counts accounts, not students) |
| S4 | `SUPER_ADMIN` holds **no** student permission | giving the platform administrator every student permission (minors' personal data would be browsable from the platform view) |
| S5 | `BRANCH_ADMIN`: create / read / update / manage status / sensitive fields in granted branches; **archive is institute-level** | letting every administrator hide records |
| S6 | Branch is **immutable** after admission (a transfer is a later, enrollment-aware operation) | a free `branchId` update (would rewrite history and bypass the branch status gate) |
| S7 | A duplicate (same normalized name + date of birth, or name + phone / e-mail when there is no date of birth) is a `409` enforced by a **unique partial index** on a derived key | a check-then-insert (races); no protection (double submits create two students) |
| S8 | Search = case-insensitive **prefix** match on indexed name tokens and the admission number; never contact data; never an unanchored regex | `$regex` over every field (full scans; leaks through search) |
| S9 | Data minimization: only identity, status, optional contact / DOB / gender / address / grade / school; **no** identity documents, government ids or medical data | collecting everything the brief lists |
| S10 | Audit: `student_events`, written after the change, minimal summary (field **names**, never values) | logging the whole record; an audit write that can fail a committed change |
| S11 | Documents and export: **not implemented** (no storage provider; nothing would enforce the permissions) | adding a storage provider |

## 12. Out of scope (not implemented)

Parent portal and guardian records, tutor and batch management, courses and subjects, attendance, assignments, materials, exams, fees, notifications,
AI, analytics, ranks, a student self-service portal, student login, document upload, export, branch transfer, restoring an archived student,
erasure on request (a guarded platform procedure — see PRIVACY.md), and offline synchronization of student records (the PWA must never cache them).

## 13. Sprint plan

| Sprint | Theme | Commit |
| --- | --- | --- |
| 01 | Domain audit and architecture (these three documents) | `docs(students): …` |
| 02 | Database foundation: `Student`, `Counter`, `StudentEvent`, indexes, `migrate-students.js`, replay test | `feat(students): add student data model` |
| 03 | Service layer: permissions, validators, DTOs, get / list / update / status / archive / create, API | `feat(students): add student service layer` |
| 04 | Enrollment workflow: admission numbers, plan limit (meter, pre-check, post-write verification), duplicates, events, concurrency tests | `feat(students): implement enrollment workflow` |
| 05 | List, search, filters, pagination, sorting + the list UI | `feat(students): add student search and filters` |
| 06 | Profile page, editing, status changes with confirmation | `feat(students): add student profile UI` |
| 07 | Enrollment history + activity, the document and guardian boundaries | `feat(students): add enrollment history` |
| 08 | Subscription, authorization and UI integration (dashboard quick actions, navigation, plan-limit UX) | `feat(students): enforce subscription limits` |
| 09 | Security, privacy and performance verification; defects fixed | `test(students): add authorization and isolation tests` |
| 10 | Full verification, documentation, project progress | `docs(students): document module 09` |
