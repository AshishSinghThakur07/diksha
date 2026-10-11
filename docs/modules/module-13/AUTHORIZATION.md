# Module 13 — Authorization

## Permissions (`server/src/authorization/permissions.js`)

```
course.create            admit a new catalog course
course.read               list and open courses
course.update              edit a course's fields (never its code)
course.archive             archive / restore a course
course.manage_subjects     attach / detach / reorder / edit a course's subjects

subject.create
subject.read
subject.update
subject.archive
```

Only permissions that are actually enforced exist — there is no `course.delete`/`subject.delete` (nothing is ever
hard-deleted) and no export permission (no export feature).

## Role matrix

| Role | course.* | subject.* |
| --- | --- | --- |
| `SUPER_ADMIN` | none | none |
| `INSTITUTE_ADMIN` | all (create/read/update/archive/manage_subjects) | all (create/read/update/archive) |
| `BRANCH_ADMIN` | `read` only | `read` only |
| `TUTOR` / `STUDENT` / `PARENT` | none | none |

Rationale, matching the Student module's own reasoning: `SUPER_ADMIN` holds none of these — an institute's academic
catalog is not something the platform view browses (same stance as Module 09's student data). `INSTITUTE_ADMIN` owns
the catalog because a course/subject spans every branch of the institute. `BRANCH_ADMIN` may **read** the catalog
(branches will need to see it once Batches/Sessions exist and reference it) but not edit it — editing the shared
catalog from one branch's admin account would let one branch silently change what every other branch sees.

## Scope rules

Course and Subject are **institute-scoped only** — there is no branch dimension to check (unlike Student/Branch,
whose `decide(access, permission, branch)` call also applies the branch-status gate). `decide(access, permission)` is
called with no `branch` argument, so only step 1 below applies; the institute boundary is enforced by
`.byTenant(access.instituteId)` on every query (the `tenantScope` Mongoose plugin denies by default if a query ever
ran without a tenant) plus an explicit `loadScopedCourse`/`loadScopedSubject` lookup that returns `404` (never `403`)
for anything outside the caller's institute, so ids cannot be probed to confirm existence across tenants.

## Order of checks (every service function)

1. the role holds the permission at all → `403`
2. the course/subject exists inside the caller's institute → `404` otherwise (no distinction from "never existed")
3. the record is not archived → `409` for a write
4. input validation (zod, strict bodies) → `400`
5. the write → `409` on a duplicate code, duplicate relationship, order clash, or a stale concurrent change

For the relationship, attaching also re-validates the **subject's own scope and status**: a subject from another
institute is `404` (the same answer as a missing one — see `tests/api/courseSubject.api.test.js`), and an archived
subject is `409` (`SUBJECT_ARCHIVED`) rather than silently attached.

## What the client never controls

`instituteId` on every Course/Subject/CourseSubject document comes from `access.instituteId` (the authenticated
session), never from the request body — the zod schemas are `strictObject`s that reject an unknown key (including a
smuggled `instituteId`) by name with `400`, the same mass-assignment defence as Student/Branch. `createdBy` is
immutable and server-set; `status`/`archivedAt`/`archivedBy` change only through the `archive`/`restore` endpoints,
never through a plain `PATCH`.
