# Module 13 — Architecture

## Audit (Sprint 01) — what already existed

- Stack: MERN, Express + Mongoose at `server/src`, React at `client/src`.
- No Tutor, Batch, AcademicSession, Course or Subject model existed anywhere in the repo before this module.
- The `student` module's layering (`model → service(+dto+policy) → controller → routes → validator`) is the convention
  to mirror, and this module mirrors it exactly for Course and Subject, plus a dedicated relationship service
  (`courseSubject.service.js`) for the many-to-many link, since it has its own invariants (ordering, duplicate
  prevention, safe archival) that do not belong inside either entity's own service.
- Tenant/auth middleware (`tenant.middleware.js`, `instituteAccess.middleware.js`, `access.middleware.js`,
  `auth.middleware.js`, `authorization/accessContext.js`) was reused as-is — no parallel auth system was built. Course
  and Subject permissions were added to the existing `authorization/permissions.js` catalog and role matrix.
- Branch-level scoping (`branch.policy.js`, `branch.service.js`, `branchContext.service.js`, Module 06) was inspected
  and deliberately **not** applied to Course/Subject — see DATA_MODEL.md "Why Course is not branch-scoped".

## Domain model

```
Institute
  └─ Course (catalog entry, e.g. "JEE Foundation")
  └─ Subject (catalog entry, e.g. "Physics")
        CourseSubject: Course *──* Subject
          - order (per-course syllabus position)
          - metadata (weeklyHours, weightage, notes)
          - status (active | archived) — soft only
```

No edges to Student, Tutor, Batch or AcademicSession exist in this module. Those are later modules' job to add,
referencing `courseId`/`subjectId` by id — this catalog does not need to change shape for that to happen.

## Request flow (mirrors Student/Branch)

```
Route (auth, resolveAccess, requirePermission)
  → Controller (thin: req.access + req.body → service → res.json)
    → Service (coarse permission check → load scoped resource → fine checks → validate → write → DTO)
      → Model (Mongoose, tenantScope-enforced)
```

Every service function takes the `AccessContext` first, in this order:
1. role holds the permission at all (403)
2. the resource exists inside the caller's institute (404 — existence is never confirmed to an outsider)
3. the resource is not archived, for writes (409)
4. input validation (400, zod, strict bodies — mass-assignment defence)
5. the write (409 on a duplicate code or relationship, or a stale/concurrent change)

## Decisions made explicit (not invented silently)

1. **Course/Subject are institute-scoped, not branch-scoped.** See DATA_MODEL.md.
2. **Subject ownership is per-institute**, after inspecting for (and not finding, for this kind of data) an existing
   "shared global catalog" pattern. See DATA_MODEL.md.
3. **No enrollment, tutor or batch concept in this module.** Module 09 (Student) is in progress on `main`, not finally
   verified; Module 11 (Tutor) is an empty branch stub; Module 12 (Batch) does not exist. Building any association to
   them now would couple this module to code that may still change shape, and violates the spec's own
   separation-of-concerns requirement. See INTEGRATION_STATUS.md for the exact blocking evidence.
4. **Module 14 dependency direction.** The spec lists Module 14 (Academic Session Management) as a dependency *of*
   Module 13. That is backwards: a session-specific course *offering* needs the course/subject catalog to exist
   first, not the other way around. This module does not implement Module 14 or any session-specific offering; it
   is documented as a contract Module 14 will consume once built. See INTEGRATION_STATUS.md for the full note.
5. **`courseCode`/`subjectCode` immutable after creation.** See DATA_MODEL.md.
6. **CourseSubject is its own service**, not folded into `course.service.js`, because the relationship has
   invariants (unique active pair, unique active order per course, safe archival/reuse) that are independent of
   either entity's own lifecycle.

## Sprint plan (as executed)

| Sprint | Theme | Outcome |
| --- | --- | --- |
| 01 | Inspection, dependency audit, models (`Course`, `Subject`, `CourseSubject`), permission catalog | models + permissions added, dependency BLOCKED status confirmed for 11/12/14 |
| 02 | Services/validators/controllers/routes for Course and Subject, mounted in `app.js` | `/api/courses`, `/api/subjects` live |
| 03 | `courseSubject.service.js` — attach/reorder/update/detach/list, mounted under `/api/courses/:courseId/subjects` | relationship endpoints live |
| 04 | API tests: happy path, authorization per role, cross-tenant isolation, duplicate code/relationship, invalid ordering, archive-preserves-history, archived-subject/cross-tenant-subject attach rejection | all green (see FINAL_STATUS.md) |
| 05 | Client service layer + list/create/edit pages for Course and Subject, syllabus assignment/ordering screen, nav entry | real API integration, no placeholder data |
| 06 | Documentation set, lint/test re-run, FINAL_STATUS.md | this document set |
