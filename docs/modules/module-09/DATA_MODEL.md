# Module 09 — Data model

Three new collections, all tenant-scoped with the `tenantScope` plugin (a query without `.byTenant(instituteId)` throws). Only fields the product
needs are stored (data minimization); nothing is duplicated from `User` or `Branch`.

Conventions: `ObjectId` primary keys (the brief's UUIDs map to this), lowercase status values (repo convention), `timestamps` on every collection,
`createdBy` / `updatedBy` audit fields from `utils/schema/baseSchema.js`, `pincode` instead of `postal_code` (repo convention).

## 1. `students`

| Field | Type | Rules | Why it exists |
| --- | --- | --- | --- |
| `_id` | ObjectId | primary key; the only identifier used in URLs and APIs | internal identity |
| `instituteId` | ObjectId → `institutes` | **required, immutable**; set by the server from the session | tenant ownership |
| `branchId` | ObjectId → `branches` | **required, immutable**; must be a branch **of the same institute** (checked when the record is created) | branch association; the unit of branch-scoped access |
| `admissionNumber` | String | **required, immutable**, server-generated, e.g. `STU-2026-0001`; **unique per institute** (unique index) | the human-readable identifier |
| `firstName` | String | required, 1–60 | identity |
| `middleName` | String | optional, ≤ 60 | tells apart people with the same name |
| `lastName` | String | optional, ≤ 60 (single-name students exist) | identity |
| `dateOfBirth` | Date \| null | optional; a date between 1900-01-01 and today | needed for age-based policy later; **sensitive** |
| `gender` | `male` \| `female` \| `other` \| `null` | optional (`null` = not stated) | optional; **sensitive** |
| `email` | String | optional, lowercase, valid; **at least one of `phone` / `email` is required** | the student's own contact; **sensitive** |
| `phone` | String | optional, normalized 10-digit Indian mobile (`+91`, spaces, `0` prefix stripped) | contact; **sensitive** |
| `address` | `{ line1, line2, city, state, pincode, country }` | optional; `pincode` = 6 digits; `country` defaults to `India` | contact / locality; **sensitive** |
| `grade` | String | optional, ≤ 50 (e.g. "Class 11") | the "academic information" the brief asks for, without inventing courses or batches |
| `schoolName` | String | optional, ≤ 150 | academic information |
| `status` | enum | `active` (default) · `inactive` · `suspended` · `completed` · `withdrawn` | lifecycle (§3) |
| `admissionDate` | Date | required; a date, not in the future; defaults to today | the date of admission; picks the admission-number year |
| `enrollments` | array (≤ 50) | embedded history (§2) | enrollment history, atomic with the student |
| `archivedAt` / `archivedBy` | Date / ObjectId \| null | set by *archive* only | soft retirement of an ended record |
| `searchTerms` | [String], `select: false` | derived: lowercase name tokens + the admission number | indexed prefix search; **never serialized** |
| `dedupeKey` | String \| null, `select: false` | derived duplicate key (§4); unset when archived | duplicate prevention; **never serialized** |
| `createdBy` (immutable) / `updatedBy`, `createdAt` / `updatedAt` | | audit fields | |

Deliberately **not** stored: a password or any credential, a `userId` (the record is not an account), identity-document or government numbers,
medical information, guardian details (Module 10), photographs or documents (no storage), fee / attendance / exam data (later modules).

### Indexes (declared on the schema; `migrate-students.js` syncs them)

| Index | Fields | Kind | Query it serves |
| --- | --- | --- | --- |
| `idx_student_institute_admission_unique` | `instituteId`, `admissionNumber` | **unique** | the database-level guarantee of admission-number uniqueness |
| `idx_student_institute_dedupe_unique` | `instituteId`, `dedupeKey` | **unique, partial** (`dedupeKey` is a string) | duplicate prevention under concurrency |
| `idx_student_institute_list` | `instituteId`, `archivedAt`, `status`, `admissionDate` desc | | the default list, status filter, the plan-usage meter |
| `idx_student_branch_list` | `instituteId`, `branchId`, `archivedAt`, `status`, `admissionDate` desc | | branch-scoped list and branch filter |
| `idx_student_institute_search` | `instituteId`, `searchTerms` | multikey | prefix search by name tokens / admission number |

Query plans are checked in Sprint 09 (`explain` shows index use, no collection scan, for the real list / search / meter queries).

## 2. Embedded enrollment history (`students.enrollments[]`)

| Field | Type | Notes |
| --- | --- | --- |
| `_id` | ObjectId | stable reference for future modules (batches, attendance) |
| `branchId` | ObjectId | the branch of the enrollment (equals the student's branch while branch is immutable) |
| `startedAt` | Date | admission or re-admission time (server clock) |
| `startedBy` | ObjectId \| null | the administrator who admitted / re-admitted |
| `endedAt` | Date \| null | null while open |
| `endedBy` | ObjectId \| null | |
| `endReason` | `completed` \| `withdrawn` \| null | |
| `note` | String ≤ 200 | optional reason supplied with the status change (not personal data by design — see PRIVACY.md) |

**Invariant:** a student whose status is `active`, `inactive` or `suspended` has **exactly one open** enrollment; a `completed` or `withdrawn`
student has **none**. The model enforces it on every document save (and gives a newly created enrolled student its opening enrollment itself, so
no creation path — service, seed, test factory — can produce an enrolled student without one). A status change between `active` / `inactive` / `suspended` does not end an enrollment (the student is still enrolled, just not
participating); `completed` / `withdrawn` close it; reinstating opens a new one. Both halves of a change are written by one `findOneAndUpdate`.

## 3. Status lifecycle

| Status | Meaning | Counts against the plan |
| --- | --- | :-: |
| `active` | currently enrolled and eligible for normal institute workflows | yes |
| `inactive` | temporarily inactive (e.g. a break); still enrolled | yes |
| `suspended` | participation restricted according to institute policy; still enrolled | yes |
| `completed` | academic engagement completed; enrollment closed | no |
| `withdrawn` | enrollment ended before completion; enrollment closed | no |

Allowed transitions (anything else is `409 INVALID_TRANSITION`; the table lives in `student/lifecycle.js`, the only place that defines it):

| From → To | `active` | `inactive` | `suspended` | `completed` | `withdrawn` |
| --- | :-: | :-: | :-: | :-: | :-: |
| **active** | — | ✔ | ✔ | ✔ | ✔ |
| **inactive** | ✔ | — | ✔ | ✘ | ✔ |
| **suspended** | ✔ | ✔ | — | ✘ | ✔ |
| **completed** | ✔ *(reinstate)* | ✘ | ✘ | — | ✘ |
| **withdrawn** | ✔ *(reinstate)* | ✘ | ✘ | ✘ | — |

* Reinstating a `completed` / `withdrawn` student to `active` **consumes a plan seat again**, so it is capacity-checked and verified after the write
  exactly like an admission, and it opens a new enrollment.
* A change is applied with the *current* status in the filter: a concurrent change makes it match nothing (`409 STALE_STUDENT`) instead of
  overwriting.
* **Archive** is not a status. Only a `completed` or `withdrawn` student can be archived (policy: an enrolled student must first have an ended
  enrollment, so "hidden" never means "still attending"). Archived students are read-only, hidden from the default list, never counted against the
  plan, and release their duplicate key. There is no restore operation in this module.
* **No hard delete.** There is no `DELETE` endpoint, no `student.delete` permission, and the only code path that removes a student document is the
  roll-back of an admission that exceeded the plan limit a moment earlier (the record never became visible to the caller).

## 4. Derived values

* `admissionNumber`: `STU-<admission year>-<sequence>` — see ARCHITECTURE.md §4 and ENROLLMENT.md.
* `searchTerms`: lowercase, accent-stripped (NFKD) words of `firstName`, `middleName`, `lastName`, plus the lowercase admission number; at most 12.
* `dedupeKey` (SHA-256 hex of a normalized string, so no personal value is stored in the index):
  `name | dateOfBirth` when a date of birth is present; otherwise `name | phone` when a phone is present; otherwise `name | email`; otherwise none.
  `name` = the three name parts, lowercased, accent-stripped, whitespace collapsed. Two students with the same key in one institute cannot both exist
  (archiving releases the key). A genuine namesake with the same date of birth is told apart by a middle name.

## 5. `counters`

| Field | Type | Notes |
| --- | --- | --- |
| `instituteId` | ObjectId | tenant |
| `key` | String | `admission:<year>` |
| `seq` | Number | last number issued |

Unique `(instituteId, key)`. Incremented with an atomic `findOneAndUpdate({ $inc: { seq: 1 } }, { upsert: true, new: true })`; two simultaneous *first*
upserts can collide on the unique index, which the generator retries once. A counter holds no personal data.

## 6. `student_events` (append-only audit trail)

Same pattern as `subscription_events`: the model refuses updates and deletes (`appendOnly` plugin) and there is no endpoint that creates an event.

| Field | Notes |
| --- | --- |
| `instituteId`, `branchId`, `studentId` | scope and target (ids only) |
| `type` | `STUDENT_CREATED` · `STUDENT_UPDATED` · `STUDENT_STATUS_CHANGED` · `STUDENT_ARCHIVED` |
| `actorId`, `actorRole` | the authenticated administrator and their canonical role at the time |
| `fromStatus`, `toStatus` | only for status changes |
| `fields` | for `STUDENT_UPDATED`: the **names** of the changed fields (`["phone","address"]`), never their values |
| `reason` | optional note given with a status change (≤ 200 characters) |
| `createdAt` | server clock |

Indexes: `(instituteId, studentId, createdAt desc)` for a student's history; `(instituteId, createdAt desc)`.
There are no `STUDENT_DOCUMENT_*` events because documents are not implemented.

## 7. Foreign keys and integrity

MongoDB has no foreign keys. What replaces them:

| Relationship | Enforcement |
| --- | --- |
| student → institute | `instituteId` required + immutable, set from the authenticated session; every query is tenant-scoped |
| student → branch | the service loads the branch **within the caller's tenant and branch scope** before creating (404 otherwise); the model also refuses to create a student whose branch is not in the same institute (a `pre('validate')` check on new documents) |
| enrollment → branch | equals the student's branch (validated) |
| event → student | written by the service in the same request; ids only |
| uniqueness | unique indexes (admission number, duplicate key), mapped to `409` without leaking index names or values |

Referential *delete* rules from `docs/database/deletion-strategy.md` apply: a branch with students cannot be removed (branches are only archived, and an
archived branch keeps its students read-only).

## 8. Retention and deletion

* **Default retention:** a student record is retained for the life of the institute's account; ending an enrollment, completing a course, or
  archiving a record never deletes data.
* **Institute-owned data:** the institute is the data controller of its students' records; DIKSHA processes them on its behalf. An export of an
  institute's own data is a platform procedure and is not part of this module.
* **Erasure on request:** not implemented as an application feature. It requires a guarded platform procedure (anonymize identity and contact
  fields, keep the structural record and audit trail so counts and history stay consistent). Recorded as an accepted limitation in PRIVACY.md.
* **Audit trail:** retained with the institute; it contains ids, field names and statuses only — no personal values.

## 9. Migration

`server/scripts/migrate-students.js` (idempotent, `--dry-run`): creates the three collections' indexes with `syncIndexes()` and reports how many
`User` accounts with `role: 'student'` exist (they are **not** converted: they have no admission data or branch). Re-running changes nothing — the
replay test runs it twice, and from an empty database, and compares the resulting indexes.
