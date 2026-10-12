# Module 11 — Tutor Management: audit and architecture

> Sprint 01. Everything here is derived from the code as it stands in this worktree (`feature/module-11-tutor-management`, based on `8269816`),
> not from the master prompt's Supabase/TypeScript assumptions. See `PARALLEL_WORKTREE.md` for the worktree, branch and prerequisite-status record.

## 1. How the master prompt maps to this repository

| Prompt says | Here | Consequence |
| --- | --- | --- |
| TypeScript | **plain JavaScript** (Express + Mongoose + React/Vite) — confirmed by `server/package.json` (no `typescript` dependency, no `tsconfig.json`) | no `.ts` file is introduced; "type checking" is reported as not applicable, same as Module 09 |
| Supabase / PostgreSQL / UUID / RLS | MongoDB `ObjectId`; `tenantScope` Mongoose plugin stands in for RLS (`utils/schema/tenantScope.js`) | `Tutor`, `TutorBranchAssignment`, `TutorEvent` all plug `tenantScope`; every query uses `.byTenant(instituteId)` |
| Migrations | idempotent Node scripts under `server/scripts` + `Model.syncIndexes()` (the Module 09 pattern) | `server/scripts/migrate-tutors.js` |
| Supabase Storage | **does not exist** in this repository (no multipart/upload dependency, `storage.max` has no meter) — Module 09 reached the same conclusion | tutor documents are **NOT IMPLEMENTED**; boundary documented in `DOCUMENTS.md` |
| Supabase Auth / account linking | `User` + `Membership`; no existing tutor-record ↔ account link model | a tutor **record** is created with an explicit, authorized, auditable link action — never automatic, never by e-mail match (§6, `AUTHORIZATION.md`) |
| `tutor.*` permissions via RBAC | `authorization/permissions.js` (`resource.action`, deny by default, granted per role) | new `TUTOR` permission group, additive (`AUTHORIZATION.md`) |
| Audit infrastructure | `appendOnly` Mongoose plugin + the `student_events` pattern (Module 09) | one new append-only `tutor_events` collection |
| Subscription entitlements | `subscription/catalog.js` **already reserves** `tutors.max` (meter name `tutors`); `subscription/usage.js` **already says**, in a comment, that the interim meter (counts `User` role=`teacher` accounts) "will be replaced by the tutor module" | this module replaces that meter with a real count of `Tutor` records (§8) — no second entitlement system invented |
| Transactions | the test and dev databases are standalone `mongod` — no multi-document transactions anywhere in the codebase | branch *assignment* is its own small document (no atomicity need beyond one insert); nothing about a tutor record needs a cross-collection transaction |

## 2. What actually exists (audit before writing any tutor code)

| Concern | State | Where |
| --- | --- | --- |
| Tutor code | **none.** Only: the reserved `tutors.max` entitlement + interim `tutors` meter over `User` accounts with `role: 'teacher'`; a `TUTOR` canonical role already defined and mapped from legacy `teacher`; a `BRANCH_ADMIN`-assignable `TUTOR` role in `branchMember.service.js` (branch membership for *login accounts*, unrelated to tutor *records*); a disabled "Teachers" sidebar item (`/dashboard/teachers`) | `subscription/catalog.js`, `subscription/usage.js`, `authorization/roles.js`, `services/branchMember.service.js`, `client/src/constants/navigation.jsx` |
| Authorization | **done**: canonical roles, `resource.action` permissions, `AccessContext`, deny-by-default `decide()` with a branch status gate for write permissions, `loadScopedBranch` | `server/src/authorization/*` |
| Tenant isolation | **done**: `tenantScope` plugin | `utils/schema/tenantScope.js` |
| Branches | **done** (Module 06) | `models/Branch.js`, `services/branch*.js` |
| Subscription | **done** (Module 07): pre-check (`assertCapacity`/`checkLimit`) + post-write verification with rollback (the Module 06/09 pattern); meters registered by name, replaceable with `{ replace: true }` | `subscription/*` |
| Dashboards / navigation | **done** (Module 08): nav ↔ route agreement enforced by `tests/unit/dashboard.client-logic.test.js` | `client/src/constants/{navigation.jsx,implementedRoutes.js}`, `client/src/App.jsx` |
| Validation | **done**: zod, strict body schemas, `parse()` helper, `normalizePhone` | `validators/branch.validator.js`, `validators/student.validator.js` |
| Append-only audit | **pattern exists** | `utils/schema/appendOnly.js` |
| Storage | **none** | — |
| Student domain (Module 09, in progress) | model + service layer exist, used here **only as a read-only convention reference** (field style, DTO allow-lists, policy helpers); no Student file is imported or modified by this module | `models/Student.js`, `services/student.*` |
| Client building blocks | `Input`, `Select`, `SearchInput`, `Textarea`, `Table`, `Modal`/`ConfirmationDialog`, `Badge`/`StatusBadge`, `EmptyState`, `Skeleton`, `Tabs`, branch list/form/lifecycle-action patterns | `client/src/components/*`, `pages/branches/*` |

### Hooks Module 07 and 08 left for this module

* `subscription/usage.js`: *"tutors / admins count `User` documents (the only data that exists for them today). They will be replaced by the
  tutor module with `registerMeter(name, fn, { replace: true })`."* → Sprint 08 does exactly that for `tutors`.
* `subscription/catalog.js` already has a `tutors.max` entry (`meter: 'tutors'`, label "Tutors"). No new entitlement key is invented.
* `client/src/constants/navigation.jsx` already has a `Teachers` item at `/dashboard/teachers` for `owner` and `admin`, flagged `comingSoon`
  until a matching route exists. Sprint 05/06 add that route; Sprint 08 removes the `comingSoon` flag by adding the path to
  `implementedRoutes.js`.

### Gaps found, and the minimum change for each

| Gap | Decision |
| --- | --- |
| The interim `tutors` meter counts login accounts (`User`, role `teacher`), not tutor records | replaced with a meter over real `Tutor` documents (Sprint 08); existing `teacher`-role accounts are **not** converted into tutor records (a tutor record is not an account — §6) |
| No audit trail for tutor changes | one append-only `tutor_events` collection, same shape as `student_events` |
| No file storage | tutor documents **NOT IMPLEMENTED**; boundary documented in `DOCUMENTS.md`, no new storage provider introduced |
| No tutor ↔ login-account link model | an explicit, authorized, auditable link/unlink action (`tutor.manage_account_link`), never automatic (§6) |
| No course/subject catalog exists yet | subject expertise stored as a small, validated, flat string array directly on the tutor record — documented as migratable to a real `Subject` collection once a courses module exists (`DATA_MODEL.md` §6) |
| Tutors can work at more than one branch, unlike a student's single immutable branch | a new, explicit join collection `TutorBranchAssignment` (many-to-many), not a repeat of the single-`branchId` Student shape (§4) |

## 3. Domain model

```
Institute  (tenant)
   └── Tutor                         one record per tutor: identity, contact, employment, expertise, status
         · tutorCode                 — unique per institute, assigned by the server (TUT-<year>-<sequence>)
         · status                    — active | inactive | suspended | archived
         · linkedUserId              — nullable, set only by an explicit, authorized link action — NOT an account
   └── Branch
         └── TutorBranchAssignment   many-to-many join: which tutors are assigned to which branches (a tutor may have 0, 1 or several)
TutorEvent   — append-only audit trail (created / updated / status changed / archived / branch assigned / branch removed / account linked/unlinked)
```

A **tutor record is not an authentication account.** It has no password and, unless and until an institute administrator explicitly links it, no
`linkedUserId`. See §6.

## 4. Branch associations: tutors are multi-branch

**Decision: a tutor MAY be assigned to zero, one, or several branches of the same institute**, unlike a Student (one immutable `branchId`) because
a tutor commonly teaches at more than one location of the same institute, and assigning/removing a branch must never touch the tutor's own profile
fields or create a new tutor record. This needs an explicit many-to-many join, not a `branchId` on the tutor document and not a repeat of the
Student enrollment-array shape (which models a *single*, *sequential* occupancy — exactly wrong for "several branches at once").

`TutorBranchAssignment { instituteId, tutorId, branchId, assignedAt, assignedBy }`, with a **unique compound index** on
`(instituteId, tutorId, branchId)` — the database-level duplicate-assignment guard — and supporting indexes on `(instituteId, tutorId)` (a tutor's
branches) and `(instituteId, branchId)` (a branch's tutors). Every assignment and removal re-validates **institute ownership of the branch inside
the caller's own scope** (`loadScopedBranch`) — a branch id from another institute is a 404, never a 403, exactly like every other scoped lookup in
this codebase. See `DATA_MODEL.md` §5 and `AUTHORIZATION.md` for who may assign/remove.

This reuses the existing *pattern* of `branchMember.service.js` (an explicit join, derived role, institute-scoped) but is a **separate collection**:
`Membership` links **login accounts** to branches by role; `TutorBranchAssignment` links **tutor records** (which are not accounts) to branches.
Conflating them would mean a tutor record could only exist for someone who already has a `User` login, which contradicts "a tutor record is not
an account."

## 5. Tutor identification

* **Internal id**: ObjectId — the only identifier used in URLs/APIs after creation.
* **`tutorCode`**: human-readable, e.g. `TUT-2026-0001` = `TUT-<year of creation>-<sequence>` (zero-padded to at least 4 digits, growing beyond
  9999), generated the same way as the student admission number (`student/admission.js`): an atomic `$inc` on a `Counter` document keyed
  `tutor:<year>`, assigned by the server only (strict validator schema), issued after every refusal that could still happen so a refused request
  consumes no number.
* **Scope: unique per institute, not globally.** Decision, mirroring the student admission number's S1: a tutor who later moves between
  institutes (a different tenant) is a different record entirely in this codebase's data model (no cross-tenant identity exists anywhere), so
  global uniqueness would buy nothing and would force coordinating a single global counter. Enforced by a **unique index on
  `(instituteId, tutorCode)`**.
* Phone, e-mail and `tutorCode` are never used as the lookup key for authorization — only the ObjectId, resolved inside the caller's scope.

## 6. Tutor record ≠ authentication account (account-linking foundation)

Creating a tutor record creates **no** `User` and no membership. A tutor record may *optionally* be connected to an existing login account of role
`TUTOR` later, through an explicit action:

* only an institute administrator (or platform administrator acting on an institute) may link or unlink (`tutor.manage_account_link`);
* the target user must already exist, belong to the **same institute**, and hold the canonical `TUTOR` role — the link **never creates** a user
  and **never changes** a user's role;
* **no automatic linking by e-mail/phone match** — a coincidental match between a tutor record's contact fields and a user's contact fields proves
  nothing about identity;
* a user may be linked to **at most one** tutor record per institute, and a tutor record to **at most one** user (unique partial index on
  `linkedUserId` where set);
* every link / unlink is an audited event (`TUTOR_ACCOUNT_LINKED` / `TUTOR_ACCOUNT_UNLINKED`) carrying ids only, never contact data;
* nothing about the request body is trusted for *whose* account to link beyond the user id itself — the server independently re-verifies
  institute and role membership from the database, never from a client-supplied claim.

This is deliberately **foundation-only**: there is no tutor self-service login flow, no invitation e-mail, and no portal. A later module can build
those on top of `linkedUserId` without changing this model.

## 7. Documents — NOT IMPLEMENTED (documented reason)

Same conclusion as Module 09 §8, for the same reason: this repository has **no storage provider**, no multipart/upload dependency and no storage
usage meter wired to anything. Building an upload endpoint now would mean introducing a new, unreviewed storage integration — exactly what the
master prompt says not to do without justification — for a feature ("private professional documents") that the master prompt itself allows
deferring ("or document the future boundary if storage infra isn't justified yet"). See `DOCUMENTS.md` for the deferred design (what the metadata
model, permissions and events will look like once a storage module exists) and for why no `tutor.manage_documents` permission is created now
(the Module 09 precedent: "only permissions that are actually enforced exist").

## 8. Subscription: the `tutors.max` entitlement already exists

Unlike Module 09 (which had to decide the entitlement shape), Module 07 already shipped `tutors.max` in the catalog with `meter: 'tutors'`, and
`subscription/usage.js` already names this exact module as the one that should replace the interim meter. Sprint 08:

* registers `registerMeter('tutors', (instituteId) => Tutor.countDocuments({ status: { $in: TUTOR_OCCUPYING_STATUSES }, archivedAt: null })
  .byTenant(instituteId), { replace: true })` — counting real, non-archived, occupying-status tutor records;
* adds `tutor/capacity.js` (`assertTutorCapacity` / `enforceTutorLimitAfterWrite`), the exact pre-check + post-write-verification-with-rollback
  pattern `student/capacity.js` and `branch.service.js` already use for the same race (concurrent creations can all pass the pre-check; the last
  writer to persist re-counts and rolls back over-limit survivors);
* leaves `User` accounts with role `teacher` alone — they are a different, pre-existing concept (login identities) and are never counted against
  `tutors.max` after this change, exactly as `students.max` stopped counting `User` accounts with role `student` in Module 09.

## 9. Status lifecycle (summary — `DATA_MODEL.md` has the full transition table)

`active · inactive · suspended · archived`. Unlike Student (whose lifecycle ends in `completed`/`withdrawn`, a terminal pair with its own
semantics), a tutor's engagement has no "completed" concept at this layer — ending an engagement is either a temporary state (`inactive`,
`suspended`) or the terminal, reversible `archived`. No hard delete anywhere. Archived and non-occupying tutors do not count against the plan.

## 10. API and layering

```
React page → tutorService (axios, cookie session; nothing about role / institute / branch is sent as proof)
  → /api/tutors → protect → resolveAccess → requirePermission(tutor.*)  [coarse]  → noStore
  → tutor.controller (thin) → tutor.service
        authorize (assertAllowed) → load within tenant scope → validate (zod) → entitlement → write → event → DTO
        → models via .byTenant() (never .unscoped())
```

`GET/POST /api/tutors`, `GET/PATCH /api/tutors/:id`, `POST /api/tutors/:id/status`, `POST /api/tutors/:id/archive`,
`GET /api/tutors/:id/branches`, `POST /api/tutors/:id/branches`, `DELETE /api/tutors/:id/branches/:branchId`,
`PATCH /api/tutors/:id/expertise`, `POST /api/tutors/:id/link-account`, `POST /api/tutors/:id/unlink-account`.
Every response is `Cache-Control: no-store`; every body schema is strict; a tutor id from the URL is a *claim*, resolved inside the caller's
tenant scope (404 otherwise — existence is never confirmed to someone outside scope).

## 11. Decisions

| ID | Decision | Rejected alternative |
| --- | --- | --- |
| T1 | `tutorCode` unique **per institute**, generated by an atomic per-`(institute, year)` counter — the exact student-admission-number pattern | per-branch codes (a tutor spanning branches would need several); `max + 1` (races) |
| T2 | Branch association is an explicit **many-to-many join collection**, not a `branchId` field | a single immutable `branchId` (wrong model — tutors are multi-branch); reusing `Membership` (conflates tutor *records* with login *accounts*) |
| T3 | Subscription: replace the existing interim `tutors` meter with a real `Tutor`-record count, keep the existing `tutors.max` entitlement key | inventing a second entitlement key; leaving the interim meter (would undercount true usage and could allow unlimited real tutor records) |
| T4 | Account linking is an explicit, institute-admin-only, audited action over an existing `TUTOR`-role user — never automatic | linking by e-mail/phone match (false positives; also leaks whether an e-mail exists on the platform) |
| T5 | `SUPER_ADMIN` holds **no** tutor permission, same as Module 09's decision for students | giving the platform view direct browse access to institute staff records |
| T6 | `BRANCH_ADMIN`: create / read / update / manage status / manage branch associations within granted branches; **archive and account-linking stay institute-level** | letting every branch administrator archive or link accounts |
| T7 | Subject expertise: a small validated `string[]` on the tutor record (no new collection) | a full `Subject`/course catalog (no courses module exists yet — would be speculative) |
| T8 | Documents: **not implemented**, boundary documented | introducing a new storage provider for one module |
| T9 | Status lifecycle: `active ⇄ inactive ⇄ suspended`, any of those → `archived`, and `archived → active` as an explicit reinstatement (not a free transition into every other status) | copying the student 5-status/enrollment lifecycle (tutors have no "completed"/"withdrawn" distinction at this layer) |

## 12. Out of scope (not implemented — per the master prompt's own boundary)

Batch/course/timetable assignment, attendance, exams, fees, payroll/salary/compensation, a full tutor self-service portal, tutor login, AI
assistant features, analytics/reporting, notifications, document upload, data export, and any UI or data that is not backed by a real,
implemented field (no fabricated class lists, schedules, attendance or performance statistics anywhere in the tutor UI).

## 13. Sprint plan

| Sprint | Theme | Commit prefix |
| --- | --- | --- |
| 01 | Domain audit and architecture (these four documents) | `docs(tutors):` |
| 02 | Database foundation: `Tutor`, `TutorBranchAssignment`, `TutorEvent`, `Counter` reuse, indexes, `migrate-tutors.js` | `feat(tutors):` |
| 03 | Service layer: permissions, validators, DTOs, create/get/list/update/status/archive, controller, routes | `feat(tutors):` |
| 04 | Branch associations and expertise foundation | `feat(tutors):` |
| 05 | List/search UI | `feat(tutors):` |
| 06 | Profile and editing UI | `feat(tutors):` |
| 07 | Document and account-linking foundation | `feat(tutors):` |
| 08 | Subscription and application integration | `feat(tutors):` |
| 09 | Security and independent verification | `test(tutors):` |
| 10 | Final verification and merge readiness (BLOCKED on Module 09/10) | `docs(tutors):` |
