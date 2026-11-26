# Module 13 — Data Model

## Collections

### `courses` (`server/src/models/Course.js`)

| Field | Type | Notes |
| --- | --- | --- |
| `instituteId` | ObjectId → Institute | required, **immutable**. Tenant boundary, enforced by the `tenantScope` plugin on every query. |
| `name` | String | 2-200 chars, required. |
| `courseCode` | String | 1-20 chars, upper-cased, `^[A-Z0-9](?:[A-Z0-9-]{0,18}[A-Z0-9])?$`. Unique **per institute** (`idx_course_institute_code_unique`). Immutable after creation — see "Why the code is immutable" below. |
| `description` | String | optional, ≤2000 chars. |
| `level` | enum / null | `beginner \| intermediate \| advanced \| foundation \| other \| null`. |
| `duration` | String | free text ("6 months", "40 hours"); the catalog does not model a calendar. |
| `status` | enum | `active \| inactive \| archived`. |
| `archivedAt` / `archivedBy` | Date / ObjectId | set together on archive, cleared together on restore. |
| `createdBy` (immutable) / `updatedBy` | ObjectId → User | audit trail, mirrors Student/Branch. |
| `createdAt` / `updatedAt` | Date | `timestamps: true`. |

Indexes: `{instituteId, courseCode}` unique; `{instituteId, status, name}` for the default list; a text index on
`{name, description}` per institute for search.

### `subjects` (`server/src/models/Subject.js`)

Same shape as `courses` minus `level`/`duration`, with `subjectCode` in place of `courseCode`. Same per-institute
uniqueness and ownership model — see "Ownership decision" below.

### `course_subjects` (`server/src/models/CourseSubject.js`) — the many-to-many link

| Field | Type | Notes |
| --- | --- | --- |
| `instituteId` | ObjectId | required, immutable — must match both the course's and the subject's institute (enforced in `courseSubject.service.js`, not by a schema-level foreign key: MongoDB has none). |
| `courseId` / `subjectId` | ObjectId | required, immutable. |
| `order` | Number | 1-based position within the course's syllabus; integer, 1-100000. |
| `metadata.weeklyHours` | Number / null | 0-200, optional. |
| `metadata.weightage` | Number / null | 0-100, optional. |
| `metadata.notes` | String | ≤500 chars, optional. |
| `status` | enum | `active \| archived`. |
| `archivedAt` / `archivedBy` | Date / ObjectId | set on detach. |
| `createdBy` (immutable) / `updatedBy` | ObjectId | audit trail. |

Indexes:
- `{instituteId, courseId, subjectId}` **unique, partial on `status: 'active'`** — the duplicate-relationship guard. An
  archived link does not block a fresh active one for the same pair (safe re-attach).
- `{instituteId, courseId, order}` **unique, partial on `status: 'active'`** — no two active subjects of one course share
  a position.
- `{instituteId, courseId, status, order}` — the syllabus read.
- `{instituteId, subjectId, status}` — "which courses use this subject".

## Status lifecycle

Course and Subject: `active ⇄ inactive` is a plain edit (not modeled as a separate transition — `status` is settable
indirectly only through archive/restore today; a future PATCH could add `active ⇄ inactive` without a migration).
`active/inactive → archived` via `POST /archive`; `archived → active` via `POST /restore`. Archived records are
**read-only** (service-level `assertNotArchived`) but never deleted — nothing that might be referenced by a later
module (a batch, a session) is ever removed from under it.

CourseSubject: `active → archived` via detach; archiving never deletes the row, so "who taught what, when" history
inside a course's syllabus survives. The active-only partial unique index is what makes a safe re-attach possible: the
old archived row is reused (its `_id` persists) rather than creating an unbounded number of duplicate rows for the
same pair over time.

## Ownership decision — why Subject is per-institute, not a shared global catalog

Before building, the existing codebase was inspected for a "global catalog" pattern (per the Sprint 1 instruction not to
invent one silently). The only platform-global entity is `Plan` (`server/src/models/Plan.js`), which is **platform-owned**
(created/edited only by `SUPER_ADMIN`, read by everyone) — a different shape of problem: every institute must see the
*same* plan rows. A subject ("Physics", "Algebra") has no such requirement: two institutes may each have their own
"Physics" with a different code, description or status, and nothing in the authorization model (`access.instituteId`
scoping, `tenantScope` plugin, `STUDENT`/`BRANCH` precedent) treats academic content as platform-shared. Subject therefore
follows the **same per-institute ownership model as Course, Branch and Student**: `instituteId` required + immutable,
scoped by `tenantScope`. This is a deliberate, documented choice, not an oversight.

## Why Course is not branch-scoped

The spec allows "institute (and branch where applicable)". Branch scoping was inspected via `branch.policy.js` /
`branchContext.service.js` (Module 06's pattern) and intentionally **not** applied here: a course definition ("JEE
Foundation") is reusable across every branch of an institute — an institute does not define the same course twice per
branch. A branch-specific **offering** of a course (certain dates, a certain batch, at a certain branch) is exactly the
session-specific concept that belongs to Module 14 (Academic Session Management) once it exists, consuming this
module's `courseId`/`subjectId` by reference — never duplicating the catalog definition itself.

## Why `courseCode` / `subjectCode` are immutable

Mirrors the `admissionNumber` (Student) and branch `slug` conventions in this codebase: once an identifier may be
referenced by id from elsewhere (a future Batch, a future Session, a CourseSubject link), changing what the *code*
means underneath the same record is a correctness hazard. Renaming the catalog entry (`name`, `description`, `level`,
`duration`) is a normal edit; replacing its code is a new record.
