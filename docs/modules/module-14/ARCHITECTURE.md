# Module 14 — Academic Session Management — Architecture

## Sprint 1 — Repository and dependency audit (ground truth, as supplied)

| Module | Status | Notes |
|---|---|---|
| 01–04 (foundation, DB, auth, authz) | PASS | merged to `main` |
| 05 (Institute) | PASS | merged to `main` — `server/src/models/Institute*`, institute-scoped middleware |
| 06 (Branch) | PASS | merged to `main` — `server/src/models/Branch.js`, branch authorization |
| 07 (SaaS Subscription) | PASS | merged to `main` |
| 08 (Admin Dashboard) | PASS | merged to `main` |
| 09 (Student) | IN PROGRESS / NOT VERIFIED | model/service/DTO/validator/routes exist on `main`; docs exist but there is no sign-off/verification report. Treated as a **stable-enough read contract** for scoping patterns only. Student↔session integration is **BLOCKED / NOT VERIFIED** — not built. |
| 12 (Batch management) | NOT STARTED | branch `feature/module-12-batch-management` has zero module-12 commits; no Batch model anywhere. Batch↔session integration is **BLOCKED** — not built, no Batch model fabricated. |
| 13 (Course/Subject) | DOES NOT EXIST | no branch, no files. Course-offering↔session integration is **BLOCKED** — not built, no Course/Subject model fabricated. |

### Gating decision applied in this module

Because Modules 12 and 13 do not exist and Module 09 is unverified, this module implements **only** the
institute/branch-scoped Academic Session foundation:

* full CRUD for `AcademicSession`
* status lifecycle (`upcoming → active → completed → archived`, plus cancellation to `archived`)
* current-session management (`isCurrent`, at most one per institute, switched atomically)
* listing / search / pagination
* tenant (institute) isolation, with an optional branch scope
* historical integrity (archiving never deletes)
* the React UI for the above

No code references a Batch, Course/Subject or Student model. `AcademicSession._id` is exposed as `sessionId`
in every DTO specifically so that a later module (12, 13, or a verified 09) can add a `sessionId` foreign
key on its own documents without any change to this module. That is the full extent of the "integration
point": a stable id other collections may reference. Nothing here reads from, writes to, or validates
against Batch/Course/Student.

## Component map (mirrors Module 05/06/09 conventions)

```
server/src/models/AcademicSession.js            Mongoose model — schema, enums, indexes, pre-validate hooks
server/src/models/AcademicSessionEvent.js        Append-only audit trail (mirrors StudentEvent)
server/src/academicSession/lifecycle.js          Pure status-transition table (mirrors student/lifecycle.js)
server/src/academicSession/events.js             recordSessionEvent() — never throws into the request
server/src/validators/academicSession.validator.js   zod schemas (strict body, lenient query)
server/src/services/academicSession.policy.js    loadScopedSession / assertAllowed / mapWriteError
server/src/services/academicSession.dto.js       Response shape allow-list
server/src/services/academicSession.service.js   Business logic: list/get/create/update/status/setCurrent/archive
server/src/controllers/academicSession.controller.js  Thin HTTP layer
server/src/routes/academicSession.routes.js      /api/academic-sessions
server/src/authorization/permissions.js          SESSION permission group (added)

client/src/services/academicSessionService.js
client/src/components/academicSessions/*.jsx
client/src/pages/academicSessions/*.jsx
```

Route → Controller → Service → Model → MongoDB, same as Module 09. The controller holds no authorization
or business rules. Every service function takes the `AccessContext` first and authorizes before touching
data, in the same check order Module 09 documents: permission → scope load (404 if out of scope) →
permission-on-resource → not-archived → input validation → business rule → write (pinned filter, so a
concurrent change yields 409, not a corrupted document) → audit event.

## Why institute-scoped (with an optional branch override) rather than branch-scoped only

An academic session ("2025-26") is normally one calendar the whole institute runs on; a branch very rarely
needs its own calendar. Modelling it as **institute-scoped by default** (`branchId: null`), with an
**optional** `branchId` for the (rare) branch-specific session, satisfies the task's requirement to be
"institute/branch-scoped" without forcing every caller to pick a branch for what is, 95% of the time,
institute-wide configuration. This mirrors how `Branch.settings` fields are nullable overrides that
"inherit" when unset (see `server/src/models/Branch.js`). The uniqueness invariants (`sessionCode` and
"at most one current session") are enforced **per institute**, not per institute+branch — see
`DATA_MODEL.md` §3 for the reasoning and the alternative considered.

## Sprints 2–10

See `VERIFICATION.md` for the sprint-by-sprint checkpoints, test evidence and the FINAL_REPORT.md for the
sign-off. Each sprint is its own commit on `feature/module-14-academic-sessions`.
