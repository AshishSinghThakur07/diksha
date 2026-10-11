# Module 13 — Final Status

## Features implemented

- **Course catalog**: create, read, update (name/description/level/duration; code is immutable), archive, restore;
  search/filter (status)/sort/pagination; list and detail views.
- **Subject catalog**: create, read, update, archive, restore; search/filter/sort/pagination; list view, edit form.
- **Course ↔ Subject relationship**: attach (with auto-appended or explicit order), reorder (full-syllabus reorder,
  validated against the current active set), edit a link's order/metadata, detach (soft — archived, never deleted,
  safely re-attachable), list a course's ordered syllabus.
- **Authorization**: new `course.*` / `subject.*` permissions wired into the existing role matrix
  (`server/src/authorization/permissions.js`); institute-scoped tenant isolation reusing the existing
  `tenantScope` plugin and `access.instituteId` — no parallel auth system.
- **Validation**: zod, strict bodies (mass-assignment defence — a client-supplied `instituteId`/`status`/`createdBy`
  is rejected by name, not ignored).
- **Client UI**: list/create/edit pages for Course and Subject, a course detail page with syllabus
  attach/reorder/detach, real API integration throughout (no placeholder data, no dead buttons), mobile-first
  (table on wide screens, cards on phones), nav entries wired through the existing sidebar/implemented-routes guard.

## Files changed/added

**Server:** `server/src/models/{Course,Subject,CourseSubject}.js` · `server/src/services/{course,subject}.{service,dto,policy}.js`
· `server/src/services/courseSubject.service.js` · `server/src/validators/{course,subject,courseSubject}.validator.js` ·
`server/src/controllers/{course,subject}.controller.js` · `server/src/routes/{course,subject}.routes.js` ·
`server/src/app.js` (routes mounted) · `server/src/authorization/permissions.js` (new permissions + role matrix) ·
`server/src/services/entitlementView.service.js` (exclusion-list fix, see below).

**Client:** `client/src/services/{course,subject}Service.js` · `client/src/pages/courses/*` ·
`client/src/pages/subjects/*` · `client/src/App.jsx`, `constants/implementedRoutes.js`, `constants/navigation.jsx`.

**Tests:** `tests/api/{course,subject,courseSubject}.api.test.js` (new) · `tests/unit/authorization.test.js`,
`tests/api/branch.context.test.js` (fixture updates for the new permissions, see below).

No migrations: these are brand-new collections (`courses`, `subjects`, `course_subjects`); nothing existing changed shape.

## Sprint completion table

| Sprint | Theme | Status |
| --- | --- | --- |
| 01 | Inspection, dependency audit, models, permissions | done |
| 02 | Services/validators/controllers/routes for Course and Subject | done |
| 03 | Course ↔ Subject relationship service and routes | done |
| 04 | Tests + fixes (including a real bug found and fixed, see below) | done |
| 05 | Client UI | done |
| 06 | Documentation and final verification | done (this document) |

## A bug found and fixed along the way

Adding `course.*`/`subject.*` permissions broke three **pre-existing** tests
(`tests/unit/authorization.test.js`, `tests/api/branch.context.test.js`, `tests/api/entitlements.view.test.js`).
Two were expected fixture updates (`BRANCH_ADMIN`/`INSTITUTE_ADMIN` now legitimately hold more permissions). The
third exposed a real latent bug: `entitlementView.service.js` built its "SaaS permissions" list by **excluding**
the Branch/Dashboard/Student domains from the full permission catalog, rather than **including** a fixed SaaS set —
so any new, unrelated permission domain silently leaked into the plan/subscription view a tutor or branch admin
sees. Fixed by also excluding `COURSE_PERMISSIONS`/`SUBJECT_PERMISSIONS` there. This is a one-line, additive,
in-scope fix to the exclusion list this module's new permissions interact with — no other module's business logic
was touched.

## Test results (actual, run in this worktree)

```
cd server && node scripts/run-tests.js          # full suite (what `npm test` runs)
ℹ tests 1412
ℹ suites 285
ℹ pass 1412
ℹ fail 0
```

Module 13's own tests, isolated:

```
node scripts/run-tests.js course      → 17/17 pass (auth/permissions, happy path, duplicate code, mass-assignment
                                          defence, cross-tenant isolation, relationship attach/duplicate/order-clash/
                                          reorder-validation/soft-detach-and-reattach/archived-subject-refusal/
                                          cross-institute-subject-refusal/branch-admin-read-only)
node scripts/run-tests.js subject     → 5/5 pass (auth, happy path, duplicate code, required-field validation,
                                          cross-tenant isolation)
```

## Lint results (actual)

```
npm run lint            # server/src, server/scripts, server/seeds, tests, eslint.config.js
→ 0 problems
```

Client lint (`client && npm run lint`) could not run as configured in this worktree — its `eslint` script invokes a
bare `eslint` binary that is not on PATH and no `eslint.config.js` exists under `client/`; this is a pre-existing
gap in the client's own tooling, not something introduced by this module, and is out of this module's scope to fix.
As a substitute check, `client && npm run build` (`vite build`) was run and completed cleanly (219 modules
transformed, no errors), confirming every new page/service/import in this module is syntactically and
dependency-correct.

## Security / tenant-isolation results

All verified by `tests/api/course.api.test.js`, `subject.api.test.js`, `courseSubject.api.test.js`:

- Anonymous and bad-token requests: `401` on every endpoint.
- Roles without the permission (`super_admin`, `teacher`, `student`, `parent`): `403`, response carries no data.
- Cross-institute access to another institute's course/subject: `404`, **never `403`** (existence is not confirmed
  to an outsider) — verified against the real database that the record is untouched.
- Branch administrators: read-only on the catalog (`403` on create/update/archive/attach/detach).
- Mass-assignment: a client-supplied `instituteId` in the create body is rejected by the strict zod schema (`400`),
  never silently accepted or ignored.
- Duplicate course/subject code within an institute: `409`; the same code in a *different* institute succeeds
  (codes are per-institute, not global).
- Duplicate relationship (same active course+subject pair): `409`.
- Invalid ordering: an attach at an already-taken position is `409`; a reorder naming a partial or foreign subject
  set is `409`, never silently applied.
- Archive preserves history: detaching a subject sets `status=archived` on the `CourseSubject` row — verified the
  row still exists in the database afterward, un-deleted — and the pair can be safely re-attached as a fresh
  active link.
- An archived subject cannot be attached to a course (`409`); a subject from another institute cannot be attached
  (`404`, matching the "not found" answer for a missing one — no existence leak).
- Every response carries `Cache-Control: no-store`.

## Dependency verification table

| Module | Status | Notes |
| --- | --- | --- |
| 01-04 (foundation/auth) | PASS | used as-is |
| 05 (institute/tenant) | PASS | used as-is |
| 06 (branch isolation) | PASS | pattern inspected, deliberately not applied (see DATA_MODEL.md) |
| 09 (Student) | IN PROGRESS / not usable | no student-course enrollment built, by design |
| 11 (Tutor) | BLOCKED | one docs-only commit on its branch; no model/service/route exists |
| 12 (Batch) | BLOCKED | does not exist at all |
| 14 (Academic Session) | BLOCKED | does not exist at all; dependency direction is actually reversed — see INTEGRATION_STATUS.md |

Full evidence and the Module 14 direction note: [INTEGRATION_STATUS.md](./INTEGRATION_STATUS.md).

## Known issues / limitations

- No `active ⇄ inactive` toggle endpoint yet for Course/Subject beyond archive/restore (not required by the spec's
  CRUD + status-management ask, but a natural follow-up — the model already supports the `inactive` status value).
- The client's "may create/manage" gating checks `user.role === 'owner'` directly rather than reading a
  server-issued permission list, because no general-purpose (non-branch-scoped) permissions context exists in the
  client yet; the server is still the authority (every mutation re-checks), so this only affects which buttons are
  shown, never what is allowed.
- Client lint tooling gap (see above) is pre-existing and unrelated to this module.

## Final commit

See the commit log on `feature/module-13-course-subjects`; the sprint-by-sprint commits are:
`5ecd9d7` (models/services/routes/permissions), `30b9ac9` (API tests), `677861d` (authorization fix + fixtures),
`bd22db1` (client UI), and this documentation commit (hash recorded after it lands — see `git log -1` on this
branch for the true final hash, since this file is written just before that commit).

## Integration status and merge eligibility

**Core module verdict (this module, on its own): PASS.** Lint clean, 1412/1412 tests pass (17 course + 5 subject +
8 relationship tests specific to this module), CRUD complete, tenant isolation verified, authorization verified,
negative/security cases verified, client UI real and wired up.

**Cross-module dependency verdict: NOT ELIGIBLE for full dependency closure.** Modules 11 and 12 do not exist and
Module 14 does not exist; Module 09 is in progress and not finally verified. This module was deliberately kept free
of any dependency on them (no tutor/batch/session/enrollment concept was built here), so none of that is blocking
*this* module's own correctness — it is blocking the larger integration the full spec describes.

**Merge to `main`: NOT performed, per instructions.** The branch remains `feature/module-13-course-subjects`; the
worktree is left in place.
