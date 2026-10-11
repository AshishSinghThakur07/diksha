# Module 10 — Parent Management — Data Model

## `Parent` (collection `parents`)

| Field | Type | Notes |
|---|---|---|
| `instituteId` | ObjectId ref Institute | required, **immutable** — tenant key |
| `firstName` | String | required, 1–60 chars, same `NAME_REGEX` as Student |
| `middleName` | String | optional, default `''` |
| `lastName` | String | optional, default `''` |
| `email` | String | optional, lower-cased, validated — **not globally unique**, not even per-institute (one person can be re-added by a different admin before dedupe runs; dedupe is advisory, see below) |
| `phone` | String | optional, normalized to 10 digits — at least one of phone/email required (same rule as Student) |
| `alternatePhone` | String | optional, same validator as `phone` |
| `preferredLanguage` | String enum (`config/localization.js` `LANGUAGES`) | default `'en'` |
| `status` | String enum `PARENT_STATUS` (`active`, `archived`) | default `active` |
| `searchTerms` | `[String]`, `select: false` | derived, see `parent/derive.js` |
| `dedupeKey` | String, `select: false`, nullable | derived — name + phone/email, **advisory only**: unlike Student there is no unique index on it, because one real person legitimately gets re-entered by different staff before anyone links them (a guardian is not "admitted" once) — `createParent` surfaces a `possibleDuplicates` list via `searchParents`-style lookup, but the API never 409s on it |
| `archivedAt` / `archivedBy` | Date / ObjectId ref User | soft-archive, nothing deleted |
| `createdBy` / `updatedBy` | ObjectId ref User | audit |
| `createdAt` / `updatedAt` | timestamps | |

Indexes: `{instituteId, status, lastName, firstName}` (list), `{instituteId, searchTerms}` (search). No unique
index on email/phone/dedupeKey — see above.

## `StudentGuardian` (collection `student_guardians`)

| Field | Type | Notes |
|---|---|---|
| `instituteId` | ObjectId ref Institute | required, immutable |
| `studentId` | ObjectId ref Student | required, immutable |
| `parentId` | ObjectId ref Parent | required, immutable |
| `relationshipType` | String enum: `MOTHER`, `FATHER`, `LEGAL_GUARDIAN`, `OTHER_GUARDIAN` | required |
| `isPrimary` | Boolean | default `false` |
| `isEmergencyContact` | Boolean | default `false` |
| `status` | String enum `GUARDIAN_LINK_STATUS` (`active`, `unlinked`) | default `active` — unlinking sets this rather than deleting the row, preserving relationship history (master prompt §9 "Preserve relationship history where required") |
| `unlinkedAt` / `unlinkedBy` | Date / ObjectId ref User | set when `status` becomes `unlinked` |
| `createdBy` / `updatedBy` | ObjectId ref User | audit |
| `createdAt` / `updatedAt` | timestamps | |

Indexes:
- `{instituteId, studentId, parentId}` **unique** among `status: 'active'` rows (partial unique index) — prevents
  a duplicate *active* relationship between the same student and parent; an `unlinked` row does not block a new
  one (re-linking after a mistaken unlink is allowed).
- `{instituteId, studentId, isPrimary}` — a **partial unique index** on `{instituteId, studentId}` where
  `isPrimary: true, status: 'active'` enforces "at most one active primary guardian per student" at the database
  level (master prompt §9: "If the product requires one primary guardian per student, enforce that rule
  transactionally and with appropriate database constraints where practical").
- `{instituteId, parentId, status}` — a parent's linked students.
- `{instituteId, studentId, status}` — a student's guardians.

No field duplicates Student or Parent profile data (no name/phone copied onto the relationship row) — the brief
explicitly forbids this (§5 "Do not duplicate student profile information inside parent records").

## `ParentEvent` (collection `parent_events`)

Same shape and privacy rule as `StudentEvent` (ids, field NAMES, statuses — never values): `instituteId`,
`parentId` (nullable — a `GUARDIAN_*` event has no single parent-only subject, so it is filled when the event is
about one parent and `studentId`/`relationshipId` filled when it is about a relationship), `type` (`EVENT_TYPES`
below), `actorId`, `actorRole`, `fields[]`, `reason`, append-only, tenant-scoped.

```
PARENT_CREATED
PARENT_UPDATED
PARENT_ARCHIVED
GUARDIAN_LINKED
GUARDIAN_RELATIONSHIP_UPDATED
GUARDIAN_UNLINKED
PRIMARY_GUARDIAN_CHANGED
```

## Why not embed guardians on Student

Student is Module 09's collection; Module 10 must not modify it (parallel-worktree rule). A normalized
`StudentGuardian` collection also directly supports "multiple guardians per student" and "multiple students per
parent" (§9) without an array-growth or array-update-concurrency problem on either document, and lets a
relationship be queried from either side with its own index.
