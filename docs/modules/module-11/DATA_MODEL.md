# Module 11 — Data model

Three new collections, all tenant-scoped with the `tenantScope` plugin (a query without `.byTenant(instituteId)` throws). Only fields the product
needs are stored (data minimization): no payroll/salary field, no document bytes, no password.

Conventions follow Module 09 exactly: `ObjectId` primary keys, lowercase status values, `timestamps` on every collection, `createdBy` /
`updatedBy` audit fields from `utils/schema/baseSchema.js`.

## 1. `tutors`

| Field | Type | Rules | Why it exists |
| --- | --- | --- | --- |
| `_id` | ObjectId | primary key; the only identifier used in URLs/APIs | internal identity |
| `instituteId` | ObjectId → `institutes` | **required, immutable**; set by the server from the session | tenant ownership |
| `tutorCode` | String | **required, immutable**, server-generated, e.g. `TUT-2026-0001`; **unique per institute** | human-readable identifier |
| `firstName` | String | required, 1–60 | identity |
| `middleName` | String | optional, ≤ 60 | tells apart people with the same name |
| `lastName` | String | optional, ≤ 60 | identity |
| `email` | String | optional, lowercase, valid; **at least one of `phone` / `email` is required** | contact; **sensitive** |
| `phone` | String | optional, normalized 10-digit Indian mobile | primary contact; **sensitive** |
| `alternatePhone` | String | optional, same validation as `phone` | secondary contact; **sensitive** |
| `dateOfBirth` | Date \| null | optional; a date between 1900-01-01 and today | identity; **sensitive** |
| `qualificationSummary` | String | optional, ≤ 300 | "qualifications" the master prompt asks for, without inventing a credentials/verification system |
| `experienceYears` | Number \| null | optional, integer 0–60 | experience |
| `specialization` | String | optional, ≤ 150 | free-text specialization (e.g. "Organic Chemistry") — distinct from `expertiseSubjects` below |
| `bio` | String | optional, ≤ 1000 | professional bio |
| `expertiseSubjects` | [String] (≤ 20, each ≤ 60) | optional, de-duplicated, trimmed | subject-expertise **foundation** (§6) — no course/subject catalog exists yet |
| `employmentType` | enum \| null | `full_time` \| `part_time` \| `contract` \| `visiting` \| `null` | employment/engagement information |
| `joiningDate` | Date \| null | optional; not in the future | employment information |
| `employmentEndDate` | Date \| null | optional; if set, must be ≥ `joiningDate` | employment information (a past or planned engagement end — not a termination workflow) |
| `internalNotes` | String | optional, ≤ 2000; readable/writable **only** with `tutor.view_sensitive_fields` | institute-internal notes; **sensitive**, never shown to a caller without that permission |
| `status` | enum | `active` (default) · `inactive` · `suspended` · `archived` | lifecycle (§3) |
| `archivedAt` / `archivedBy` | Date / ObjectId \| null | set by *archive* only | soft retirement |
| `linkedUserId` | ObjectId → `users` \| null | set **only** by the account-linking action; **unique partial** (at most one tutor per user) | account-linking foundation (ARCHITECTURE.md §6) — **not** an authentication mechanism itself |
| `linkedAt` / `linkedBy` | Date / ObjectId \| null | set with `linkedUserId` | audit of the link |
| `searchTerms` | [String], `select: false` | derived: lowercase name tokens + the tutor code | indexed prefix search; **never serialized** |
| `createdBy` (immutable) / `updatedBy`, `createdAt` / `updatedAt` | | audit fields | |

Deliberately **not** stored: a password or any credential, salary/payroll/bank details, identity-document or government numbers, class/batch
assignments, attendance or performance data, document bytes (no storage — `DOCUMENTS.md`).

### Indexes

| Index | Fields | Kind | Query it serves |
| --- | --- | --- | --- |
| `idx_tutor_institute_code_unique` | `instituteId`, `tutorCode` | **unique** | the database-level tutor-code guarantee |
| `idx_tutor_institute_linked_user_unique` | `instituteId`, `linkedUserId` | **unique, partial** (`linkedUserId` is an ObjectId) | at most one tutor record per user per institute |
| `idx_tutor_institute_list` | `instituteId`, `archivedAt`, `status`, `createdAt` desc | | the default list, status filter, the plan-usage meter |
| `idx_tutor_institute_search` | `instituteId`, `searchTerms` | multikey | prefix search by name tokens / tutor code |

## 2. `tutor_branch_assignments`

| Field | Type | Notes |
| --- | --- | --- |
| `_id` | ObjectId | |
| `instituteId` | ObjectId → `institutes` | **required, immutable**; tenant ownership |
| `tutorId` | ObjectId → `tutors` | **required, immutable** |
| `branchId` | ObjectId → `branches` | **required, immutable**; must be a branch of the **same institute** (checked on create) |
| `assignedAt` | Date | server clock |
| `assignedBy` | ObjectId → `users` \| null | the administrator who made the assignment |
| `createdAt` / `updatedAt` | | `timestamps: true` (the record is never updated in place — see §5) |

### Indexes

| Index | Fields | Kind | Query it serves |
| --- | --- | --- | --- |
| `idx_tutor_branch_assignment_unique` | `instituteId`, `tutorId`, `branchId` | **unique** | the database-level duplicate-assignment guard |
| `idx_tutor_branch_assignment_tutor` | `instituteId`, `tutorId` | | "which branches is this tutor assigned to" |
| `idx_tutor_branch_assignment_branch` | `instituteId`, `branchId` | | "which tutors are assigned to this branch" |

## 3. Status lifecycle

| Status | Meaning | Counts against the plan |
| --- | --- | :-: |
| `active` | currently engaged, normal institute workflows | yes |
| `inactive` | temporarily inactive (e.g. a break); still engaged | yes |
| `suspended` | engagement restricted per institute policy; still engaged | yes |
| `archived` | engagement ended; record retained, read-only | no |

Allowed transitions (anything else is `409 INVALID_TRANSITION`; the table lives in `tutor/lifecycle.js`, the only place that defines it):

| From → To | `active` | `inactive` | `suspended` | `archived` |
| --- | :-: | :-: | :-: | :-: |
| **active** | — | ✔ | ✔ | ✔ |
| **inactive** | ✔ | — | ✔ | ✔ |
| **suspended** | ✔ | ✔ | — | ✔ |
| **archived** | ✔ *(reinstate)* | ✔ *(reinstate)* | ✔ *(reinstate)* | — |

* `active` / `inactive` / `suspended` transitions use `tutor.manage_status` and are handled by `updateTutorStatus`.
* `* → archived` uses the separate `tutor.archive` permission and `archiveTutor` — archiving is a deliberately distinct, heavier action from an
  ordinary status change (mirrors Student's "archive is institute-level, status is not" split), even though both ultimately set the `status`
  field. `updateTutorStatus` refuses a target of `archived` (`409`, "use archive instead") so there is exactly one code path that archives.
* `archived → *` (reinstatement) **consumes a plan seat again** (capacity-checked and verified after the write, exactly like a creation) and is
  requested through `updateTutorStatus` with `tutor.manage_status` — reinstatement is not a second archive-permission action, since it is giving
  someone back their ordinary working status, not retiring them.
* A change is applied with the *current* status in the filter: a concurrent change makes it match nothing (`409 STALE_TUTOR`) instead of
  overwriting.
* **No hard delete.** There is no `DELETE /api/tutors/:id`, no `tutor.delete` permission. The only code path that removes a tutor document is the
  roll-back of a creation that exceeded the plan limit a moment earlier (the record never became visible to the caller).

## 4. Derived values

* `tutorCode`: `TUT-<year of creation>-<sequence>` — see ARCHITECTURE.md §5.
* `searchTerms`: lowercase, accent-stripped (NFKD) words of `firstName`, `middleName`, `lastName`, plus the lowercase tutor code (whole and its
  dash-separated parts); at most 12 — the same algorithm as `student/derive.js`, applied to tutor fields (`tutor/derive.js`).

No `dedupeKey` / duplicate-prevention index is implemented for tutors in this module: staff records are added individually and in low volume by an
administrator who already knows their own staff, unlike bulk/self-reported student admission. If duplicate tutor records become an observed
problem, a derived key can be added the same way Module 09 added `dedupeKey` for students, without a breaking schema change.

## 5. Branch assignment semantics

A `TutorBranchAssignment` row's *existence* is the fact: "this tutor is assigned to this branch." There is no `status` field on the assignment
itself — removing a tutor from a branch **deletes** the join row (not a soft-delete), because the row carries no history worth retaining on its
own; the *fact* that an assignment happened and was removed is what `tutor_events` records (`TUTOR_BRANCH_ASSIGNED` / `TUTOR_BRANCH_REMOVED`,
ids and timestamps only). This mirrors `branchMember.service.js`'s `$addToSet` / `$pull` semantics but as rows in their own collection rather than
an array on `Membership`, because a tutor record has no `Membership` row of its own (it is not an account).

Assigning re-validates, on **every** call: the branch belongs to the caller's institute and is inside the caller's own branch scope
(`loadScopedBranch` — out-of-scope is a 404, not a 403), the tutor belongs to the caller's institute, and the pair is not already assigned
(mapped from the unique-index violation to a safe `409`, never leaking the index name). Assigning or removing a branch never touches the tutor's
own profile document.

## 6. Subject expertise (foundation)

`expertiseSubjects` is a flat array of trimmed strings (≤ 20 entries, ≤ 60 characters each, de-duplicated case-insensitively), stored directly on
the tutor document. This is explicitly a **foundation**, not a catalog: there is no `Subject` collection, no linkage to a course or curriculum, and
no validation against a controlled vocabulary, because no courses/subjects module exists yet in this codebase (the master prompt's own scope
boundary excludes building one here). The field is **migratable**: a later module that introduces a real `Subject` collection can read the
existing strings as seed data and replace the field with references without touching any other part of the tutor record.

## 7. Account-linking foundation

| Field | Notes |
| --- | --- |
| `linkedUserId` | null until explicitly linked; sets a tutor record's associated login identity |
| `linkedAt` / `linkedBy` | when and by whom the link was made |

See ARCHITECTURE.md §6 for the authorization rules. The unique partial index on `(instituteId, linkedUserId)` is the database-level guarantee
that one user account cannot be linked to two tutor records in the same institute.

## 8. `tutor_events` (append-only audit trail)

Same pattern as `student_events`: the model refuses updates and deletes (`appendOnly` plugin) and there is no endpoint that creates an event
directly.

| Field | Notes |
| --- | --- |
| `instituteId`, `tutorId` | scope and target (ids only) |
| `branchId` | set only for `TUTOR_BRANCH_ASSIGNED` / `TUTOR_BRANCH_REMOVED` events |
| `type` | `TUTOR_CREATED` · `TUTOR_UPDATED` · `TUTOR_STATUS_CHANGED` · `TUTOR_ARCHIVED` · `TUTOR_BRANCH_ASSIGNED` · `TUTOR_BRANCH_REMOVED` · `TUTOR_ACCOUNT_LINKED` · `TUTOR_ACCOUNT_UNLINKED` |
| `actorId`, `actorRole` | the authenticated administrator and their canonical role at the time |
| `fromStatus`, `toStatus` | only for status changes |
| `fields` | for `TUTOR_UPDATED`: the **names** of the changed fields, never their values |
| `reason` | optional note (≤ 200 characters) |
| `createdAt` | server clock |

Indexes: `(instituteId, tutorId, createdAt desc)`; `(instituteId, createdAt desc)`. There are no `TUTOR_DOCUMENT_*` events because documents are
not implemented (`DOCUMENTS.md`).

## 9. Foreign keys and integrity

MongoDB has no foreign keys. What replaces them:

| Relationship | Enforcement |
| --- | --- |
| tutor → institute | `instituteId` required + immutable, set from the session; every query tenant-scoped |
| assignment → tutor, assignment → branch | both ids must resolve **inside the caller's own tenant and branch scope** before the insert; the model refuses an assignment whose branch is not in the same institute as the tutor (`pre('validate')`, the same pattern `Student` uses for its own branch) |
| event → tutor | written by the service in the same request; ids only |
| tutor → user (`linkedUserId`) | re-verified at link time (same institute, canonical `TUTOR` role) — never trusted from the request afterward |
| uniqueness | unique indexes (`tutorCode`, assignment pair, linked user), mapped to safe `409`s without leaking index names or values |

## 10. Retention and deletion

* **Default retention:** a tutor record is retained for the life of the institute's account; archiving never deletes data.
* **Institute-owned data:** the institute is the data controller of its staff records.
* **Erasure on request:** not implemented, same accepted limitation as Module 09 — would require a guarded platform procedure.
* **Audit trail:** retained with the institute; ids, field names and statuses only — no personal values.

## 11. Migration

`server/scripts/migrate-tutors.js` (idempotent, `--dry-run`): creates the three collections' indexes with `syncIndexes()`. Tutor records are a
**new domain** — there is nothing to convert, and `User` accounts with role `teacher` are **not** converted into tutor records (they carry no
tutor-domain data and are a different concept — a login identity, not a staff profile). Re-running changes nothing — the replay test runs it
twice, and from an empty database, and compares the resulting indexes.
