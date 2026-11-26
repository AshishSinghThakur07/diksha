# Module 12 — API (mounted at `/api/batches`)

Every response (success or error) carries `Cache-Control: no-store`. Every write body is a **strict** Zod object —
an unknown key (e.g. `instituteId`, `status`, `students`) is a 400, never silently ignored.

| Method | Path | Permission | Notes |
|---|---|---|---|
| GET | `/` | `batch.read` | list; query: `status`, `branch`, `sort`, `page`, `limit` |
| POST | `/` | `batch.create` | body: `branchId`, `name`, `batchCode`, `description?`, `capacity?`, `startDate?`, `endDate?` |
| GET | `/:batchId` | `batch.read` | full detail, including resolved roster names |
| PATCH | `/:batchId` | `batch.update` | body: any of `name`, `description`, `capacity`, `startDate`, `endDate` — at least one required |
| POST | `/:batchId/archive` | `batch.archive` | body: `reason?` |
| POST | `/:batchId/students` | `batch.manage_students` | body: `studentId` |
| DELETE | `/:batchId/students/:studentId` | `batch.manage_students` | |
| POST | `/:batchId/tutors` | `batch.manage_tutors` | body: `tutorId` |
| DELETE | `/:batchId/tutors/:tutorId` | `batch.manage_tutors` | |

There is no `DELETE /:batchId` — a batch is archived, never removed.

## Response shape

```json
{ "success": true, "message": "...", "data": { "batch": { ... } } }
```

### Batch DTO (`GET /:batchId`, and every write's response)

```json
{
  "id": "...", "name": "...", "batchCode": "...", "description": "...",
  "status": "active", "archived": false, "archivedAt": null,
  "capacity": 30, "startDate": "...", "endDate": null,
  "branch": { "id": "...", "name": "...", "code": "...", "status": "active" },
  "students": [{ "id": "...", "name": "Ravi Sharma", "enrolledAt": "..." }],
  "tutors": [{ "id": "...", "name": "...", "assignedAt": "..." }],
  "seatsUsed": 1, "seatsLeft": 29,
  "createdAt": "...", "updatedAt": "...",
  "permissions": { "update": true, "archive": false, "manageStudents": true, "manageTutors": true }
}
```

`permissions` is a UI convenience (what this caller may do on THIS batch) — never a security boundary; the server
re-checks every write regardless of what a stale client believes.

### List row (`GET /`)

Roster counts, not contents: `{ id, name, batchCode, status, archived, capacity, studentCount, tutorCount, startDate, endDate, branch }`.

## Error codes

| HTTP | code | Meaning |
|---|---|---|
| 400 | `VALIDATION_ERROR` (or none) | body/query failed schema validation |
| 400 | `BRANCH_MISMATCH` | the student named belongs to a different branch than the batch |
| 403 | `FORBIDDEN` | role lacks the permission, or (on a branch-scoped write) `BRANCH_SUSPENDED` |
| 404 | `NOT_FOUND` | batch/student/tutor not found **or** outside the caller's scope — identical either way |
| 409 | `BATCH_CODE_TAKEN` | duplicate `batchCode` within the branch |
| 409 | `BATCH_ARCHIVED` | the batch is archived and read-only |
| 409 | `STALE_BATCH` | the batch changed since it was loaded — reload and retry |
| 409 | `DUPLICATE_ENROLLMENT` / `DUPLICATE_ASSIGNMENT` | already on the roster |
| 409 | `BATCH_FULL` | at capacity |
| 409 | `TOO_MANY_TUTORS` | at the 20-tutor structural ceiling |
| 409 | `STUDENT_NOT_ACTIVE` | the student is withdrawn/completed/archived |
| 409 | `CAPACITY_BELOW_ROSTER` | an update tried to set `capacity` below the current roster size |
