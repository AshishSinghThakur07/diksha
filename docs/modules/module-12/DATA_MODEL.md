# Module 12 — Data Model (Sprint 02)

Collection: `batches` (`server/src/models/Batch.js`)

## Fields

| Field | Type | Notes |
|---|---|---|
| `instituteId` | ObjectId → Institute | required, **immutable** |
| `branchId` | ObjectId → Branch | required, **immutable**; validated (pre-validate hook) to belong to `instituteId` |
| `name` | String | required, 2–150 chars |
| `batchCode` | String | required, **immutable**, 1–20 chars, uppercased, `^[A-Z0-9](?:[A-Z0-9-]{0,18}[A-Z0-9])?$` |
| `description` | String | optional, ≤1000 chars, default `''` |
| `capacity` | Number \| null | optional; integer 1–500 when set |
| `startDate` / `endDate` | Date \| null | optional; stored at midnight UTC; `endDate >= startDate` enforced |
| `status` | enum `active`\|`archived` | default `active` |
| `students` | `[{ studentId, enrolledAt, enrolledBy }]` | embedded; ≤500 entries; no duplicate `studentId` |
| `tutors` | `[{ tutorId, assignedAt, assignedBy }]` | embedded; ≤20 entries; no duplicate `tutorId` |
| `archivedAt` / `archivedBy` | Date \| null, ObjectId → User | set together by the archive operation |
| `createdBy` | ObjectId → User | **immutable** |
| `updatedBy` | ObjectId → User | |
| `createdAt` / `updatedAt` | Date | `timestamps: true` |

**Intentionally absent:** `academicSessionId`, `courseId`/subject references — see
[ARCHITECTURE.md §4](./ARCHITECTURE.md#4-why-there-is-no-academicsessionid-or-courseid-field).

## Indexes

| Index | Purpose |
|---|---|
| `{ instituteId, branchId, batchCode }` unique | the identity guarantee: a batch code names one batch of one branch |
| `{ instituteId, branchId, archivedAt, status, createdAt(-1) }` | the default branch-scoped list |
| `{ instituteId, 'students.studentId' }` | "which batches is this student in" |
| `{ instituteId, 'tutors.tutorId' }` | "which batches is this tutor in" |

## Integrity constraints and where they are enforced

| Rule | Enforced in |
|---|---|
| Batch code unique within institute+branch | unique index (service maps `11000` → 409 `BATCH_CODE_TAKEN`) |
| Branch belongs to the same institute | model `pre('validate')` (`Branch.exists(...).byTenant(...)`) |
| End date not before start date | validator (`.refine`) + model `pre('validate')` (belt-and-suspenders for direct writes) |
| Capacity 1–500, integer | model field validator |
| Capacity ≥ current roster size | model `pre('validate')` + service explicit check on update (clearer error message) |
| No duplicate student in roster | model `pre('validate')` (structural) **+** service atomic `$ne` filter (concurrency) |
| No duplicate tutor in roster | same, tutor side |
| Student enrolled only from the batch's own branch | service (`enrollStudent`, `BRANCH_MISMATCH`) |
| Only a currently-enrolled student (not withdrawn/completed/archived) can be added | service (`STUDENT_NOT_ACTIVE`) |
| Capacity cannot be exceeded, even concurrently | service: atomic `findOneAndUpdate` filter with `$expr` comparing roster size to `capacity` — see [AUTHORIZATION.md](./AUTHORIZATION.md) and the concurrency test in `tests/api/batch.api.test.js` |
| Tutor roster capped at 20, even concurrently | same pattern, fixed ceiling instead of a configurable `capacity` |
| Archived batch is read-only (no edits, no roster changes, cannot re-archive) | service (`assertNotArchived`, 409 `BATCH_ARCHIVED`) |
| Tenant isolation on every read/write | `tenantScope` Mongoose plugin — a query without `.byTenant()`/`.unscoped()` throws |

## Retention

A batch is archived, never deleted — same lifecycle shape as Student and Branch. Nothing about a batch (unlike a
Student record) is personal data in its own right; its sensitivity is inherited from the student ids it references,
which is why `batch.read` still sits behind authorization and `no-store` still applies to every response.
