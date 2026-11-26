# Module 11 — Parallel worktree record

This module was developed in an isolated git worktree so it could proceed without blocking on, or being blocked by, Modules 09 and 10, which were
in progress at the same time in their own worktrees.

## This worktree

| | |
| --- | --- |
| Path | `C:\Users\ASUS\OneDrive\Desktop\diksha-module-11` |
| Branch | `feature/module-11-tutor-management` |
| Base commit | `8269816` — `feat(students): add admission flow, routes, and validator coverage` (Module 09, Sprint 03) |
| Main checkout | `C:\Users\ASUS\OneDrive\Desktop\DIKSHA` (branch `main`) — **never modified by this module** |
| Sibling worktree | `C:\Users\ASUS\OneDrive\Desktop\diksha-module-10` (branch `feature/module-10-parent-management`) — **never modified by this module** |

All commands, reads and edits for Module 11 happened inside the module-11 worktree path above. Nothing under the main checkout or the module-10
worktree was read for anything other than confirming their state from `main`'s own history, and nothing in either was changed, rebased or merged.

## Module dependency graph relevant to Module 11

```
Module 04  Auth / RBAC             done (main)
Module 05  Design system           done (main)
Module 06  Branch Management       done (main)
Module 07  SaaS Subscription       done (main)  — entitlement catalog already reserves `tutors.max` / meter `tutors`
Module 08  Admin Dashboard         done (main)
Module 09  Student Management      IN PROGRESS (own worktree, based on commit 8269816) — ARCHITECTURE/AUTHORIZATION/DATA_MODEL docs, data
                                    model and service layer exist; no VERIFICATION.md, no final PASS
Module 10  Parent Management        NOT STARTED beyond its branch point (own worktree, no commits past main, no module-10 docs)
Module 11  Tutor Management  ←      THIS MODULE — builds only on Modules 04–08 (all done on main). Does not read or depend on any
                                    in-progress Module 09 / 10 *code*; it reuses the same established CONVENTIONS (tenancy, RBAC, validation,
                                    service layering, audit, entitlements) that Module 09 itself reused from Modules 04–08.
Module 12  (not started)            out of scope — this module does not begin it
```

Module 11 introduces a new domain (`Tutor`, `TutorBranchAssignment`, `TutorEvent`) that does not touch any Student or Parent collection, model,
service, route or test file. The only *shared* files Module 11 edits are platform-level infrastructure that already anticipates a tutor module:

| Shared file | Why Module 11 touches it | Risk to Module 09 / 10 |
| --- | --- | --- |
| `server/src/subscription/usage.js` | Replaces the **interim** `tutors` meter (counts `User` role=`teacher` accounts) with a **real** meter over `Tutor` records, exactly as the file's own comment instructs ("will be replaced by the tutor module with `registerMeter(name, fn, { replace: true })`") | None — the `students` meter (Module 09's) and `branches`/`admins` meters are untouched; `replace: true` only swaps the `tutors` function |
| `server/src/authorization/permissions.js` | Adds a `TUTOR` permission group and grants, additively, following the exact pattern `STUDENT` used | None — no existing permission, role or grant is removed or renamed |
| `server/src/app.js` | Mounts `/api/tutors` | None — only a new line is added |
| `client/src/App.jsx`, `client/src/constants/navigation.jsx`, `client/src/constants/implementedRoutes.js` | Wires the already-reserved "Teachers" nav item (`/dashboard/teachers`) to real pages | None — the nav item already existed as `comingSoon`; no other item is changed |
| `tests/helpers/factories.js` | Adds `createTutor(...)` alongside the existing `createStudent(...)` | Purely additive export; no existing export is changed |

No file inside `server/src/student/`, `server/src/models/Student.js`, `server/src/models/Guardian*`, or any Module 09/10 test file was read for
implementation detail beyond what Sprint 01's audit needed, and none was edited.

## Prerequisite status (verified by the orchestrating session before this worktree was handed to this agent)

* **Module 09 (Student Management): IN PROGRESS.** `docs/modules/module-09/` has `ARCHITECTURE.md`, `AUTHORIZATION.md`, `DATA_MODEL.md`,
  `README.md`; a data model and a service layer exist (commits `b1b0678`, `2d5a3ec`, `8269816`). There is **no** `VERIFICATION.md` and no final
  "PASS" status report.
* **Module 10 (Parent Management): NOT STARTED beyond its branch point.** The worktree at `../diksha-module-10` exists on
  `feature/module-10-parent-management`, but has not diverged from `main`: no module-10 docs, no module-10 commits.

## Integration gate

The master prompt's stop condition for this module is: **Module 11 may not be merged into `main`, and Module 09 / Module 10 may not be modified,
until both have their own completed, independently verified work.** That condition is **not satisfied** at the time this module was built.

Per that rule, this module:

* completed all of its own sprints (01–10) and all tests that do not require Module 09 or Module 10 to exist;
* committed everything to `feature/module-11-tutor-management` only;
* recorded the base commit and branch above;
* did **not** merge into `main`;
* did **not** modify anything under the main checkout or the Module 10 worktree;
* reports its final integration status as **BLOCKED** (see `VERIFICATION.md` and `INTEGRATION_VERIFICATION.md`).

This is an expected, correct outcome given the state of Modules 09 and 10 — not a defect of Module 11.
