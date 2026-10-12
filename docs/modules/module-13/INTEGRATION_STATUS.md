# Module 13 — Integration Status

## Dependency table

| Module | Status | Evidence | Effect on Module 13 |
| --- | --- | --- | --- |
| 01-04 (foundation / auth) | PASS | existing, in use (`auth.middleware.js`, JWT, RBAC roles) | built on directly |
| 05 (institute / tenant) | PASS | `Institute.js`, `tenant.middleware.js`, `tenantScope.js` | Course/Subject/CourseSubject all use `tenantScope` + `access.instituteId` |
| 06 (branch isolation) | PASS | `Branch.js`, `branch.policy.js`, `branchContext.service.js` | pattern inspected; deliberately **not** applied (catalog is institute-wide — see DATA_MODEL.md) |
| 09 (Student Management) | IN PROGRESS, not final | `main` has commits after this worktree's branch point (586cb30); not verified as PASS | **not usable** — no student-course enrollment was built in this module, by design, to avoid coupling to unverified code |
| 11 (Tutor Management) | BLOCKED | branch `feature/module-11-tutor-management` has exactly one commit beyond `main` (`ecf565c`, "module 11 sprint 01 — tutor domain audit and architecture") and it is **docs only** (`docs/modules/module-11/*.md`) — confirmed via `git show --stat` on that commit; no Tutor model, service or route exists anywhere in the repo | no tutor-course association was built |
| 12 (Batch Management) | BLOCKED | no Batch model, no service, no branch work of any kind exists in the repo | no batch-course association was built |
| 14 (Academic Session Management) | BLOCKED | not implemented at all — no model, no branch, no code | no session-specific course offering was built; see direction note below |

## Module 14 dependency-direction note

The spec lists Module 14 as a dependency *of* Module 13. This is backwards: a session-specific course **offering**
(certain dates, a certain academic year, tied to a batch) logically needs the course/subject **catalog** to exist
first — you cannot offer a session of a course that has no definition. Module 13 (this module) is therefore a
**prerequisite for** Module 14, not the reverse.

Because of this, Module 13 was built and verified **independently** of Module 14's existence — nothing here was left
half-built waiting on Module 14. The reverse integration — Module 14 consuming Module 13's `courseId`/`subjectId` by
reference to add session-specific scheduling on top of this catalog — remains **BLOCKED** until Module 14 is actually
implemented, because there is nothing on the other side to integrate with yet.

## Contracts Modules 11 / 12 / 14 should consume once they exist

These are the stable surfaces this module exposes; later modules should **reference by id**, never duplicate the
catalog:

- `GET /api/courses/:courseId` → `{ id, name, courseCode, status, ... }` — a Batch (Module 12) or a Session (Module 14)
  offering should store `courseId` and resolve the name/code from here, not copy them.
- `GET /api/courses/:courseId/subjects` → the ordered syllabus (`[{ subjectId, order, metadata }]`) — a session's
  subject-wise schedule (Module 14) should walk this list, not re-define its own subject set.
- `GET /api/subjects/:subjectId` → subject identity, for a Tutor (Module 11) to declare "subjects I teach" once Tutor
  exists — Module 13 does not build that association itself (Tutor does not exist to be associated with).
- Every id returned is a MongoDB ObjectId string scoped to the caller's institute; a later module's own tenant check
  must still apply `tenantScope`/`access.instituteId` on its side — Module 13 does not and cannot vouch for a
  cross-institute reference.

## Merge eligibility

**NOT ELIGIBLE** for full dependency closure: Modules 11, 12 and 14 do not exist, so the integration this module's
contracts promise cannot be exercised end-to-end yet, and Module 09 is not finally verified. This is expected and by
design — the instructions for this module required stopping here rather than building against unverified or
nonexistent code.

The **course/subject catalog core itself** (this module, on its own) is a separate verdict — see FINAL_STATUS.md.
