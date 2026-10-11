# Module 12 — Authorization (Sprint 03)

## Permissions (`server/src/authorization/permissions.js`)

| Permission | Meaning |
|---|---|
| `batch.create` | create a batch in a branch within scope |
| `batch.read` | list and open batches |
| `batch.update` | edit name/description/capacity/dates (never branch, code or status) |
| `batch.archive` | archive a batch — **institute level**, a retention decision |
| `batch.manage_students` | enroll / remove students |
| `batch.manage_tutors` | assign / remove tutors |

There is no `batch.delete` (a batch is archived, never removed).

## Role matrix

| Role | create | read | update | archive | manage_students | manage_tutors |
|---|---|---|---|---|---|---|
| `SUPER_ADMIN` | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ |
| `INSTITUTE_ADMIN` | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| `BRANCH_ADMIN` (granted branches only) | ✓ | ✓ | ✓ | ✗ | ✓ | ✓ |
| `TUTOR` / `STUDENT` / `PARENT` | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ |

`SUPER_ADMIN` deliberately holds none of these: a batch roster names real students, and the platform view must not
be a way to browse them — the same reasoning already applied to `STUDENT_*` permissions in Module 09.

**Known, documented gap:** a `TUTOR` assigned to a batch cannot yet read it through a batch-specific permission.
Module 11 has no verified scope model to extend against (see ARCHITECTURE.md §1), so rather than invent one, this
is left as a gap for Module 11 to close, not papered over with an unverified guess.

## Order of checks (every service function)

Same order as `student.service.js`, applied consistently across every Batch operation:

1. role holds the permission at all → 403 (`decide()`, no I/O)
2. the batch exists inside the caller's tenant **and** branch scope → 404 otherwise (`loadScopedBatch`) — an
   out-of-scope id is indistinguishable from a missing one
3. the permission on that batch's branch, including the branch **status gate** → 403 with a reason code
   (`BRANCH_SUSPENDED` / `BRANCH_ARCHIVED`) for writes
4. the batch is not archived (for any write) → 409 `BATCH_ARCHIVED`
5. input validation (Zod, strict bodies) → 400
6. for roster operations: the target (student via Module 09's `loadScopedStudent`, tutor via the temporary
   contract) is resolved **inside the caller's own scope** → 404 if not
7. the write, with duplicate-membership and capacity/ceiling checks baked into the `findOneAndUpdate` filter
   itself (`$ne` + `$expr`) → the loser of a race gets 409, never a corrupted roster

## Branch status gate

`batch.create`, `batch.update`, `batch.archive`, `batch.manage_students`, `batch.manage_tutors` are registered in
`accessContext.js`'s `WRITE_PERMISSIONS` set, so they inherit the existing branch-status rule for free: a suspended
branch is writable only by institute-wide roles, an archived branch by nobody.

## The tutor contract (temporary — see ARCHITECTURE.md §2)

`server/src/batch/tutorContract.js#loadVerifiedTutor(access, branch, tutorId)` re-verifies, on every call:

1. the user exists, in this institute, and is `active`
2. the user's canonical role is `TUTOR`
3. the user holds an **active** `Membership` of role `TUTOR` whose `branchIds` include the batch's branch

Any failure is reported as the same 404 ("Tutor not found.") — a caller cannot distinguish "wrong role" from
"right role, wrong branch" from "does not exist", the same anti-enumeration posture as every other scoped lookup.

## Negative tests (see `tests/api/batch.api.test.js`)

Cross-tenant 404, cross-branch 404, permission 403 on every endpoint for every role without the permission,
duplicate enrollment/assignment 409, capacity/ceiling enforced under concurrent requests, client-supplied
`instituteId`/`status` rejected by the strict body schema, archived-batch read-only — the 10 mandatory scenarios
from the module brief are each their own test (`describe('the 10 mandatory security scenarios', ...)`).
