# Module 10 — Parent Management — Architecture

## Dependencies on Module 09 (and earlier modules), as committed at `2d5a3ec`

| Dependency | Source | What Module 10 relies on |
|---|---|---|
| Institute (tenant root) | `server/src/models/Institute.js` | `instituteId` is the tenancy key everywhere; Parent records are institute-scoped. |
| Branch | `server/src/models/Branch.js` | `BRANCH_STATUS`, `isOperational`; guardian relationships validate the student's branch through the existing `branch.policy.js`, not a new path. |
| Student | `server/src/models/Student.js` | `instituteId`/`branchId`/`status`/`archivedAt` fields, and the explicit comment "guardian details (Module 10)" / "relaxable once guardian contacts exist" marking this as the intended integration point. Student is **not modified** — no guardian fields are added to it. |
| `tenantScope` plugin | `server/src/utils/schema/tenantScope.js` | Same query-time tenant guard used for Parent, StudentGuardian and ParentEvent — MongoDB's stand-in for RLS. |
| `appendOnly` plugin | `server/src/utils/schema/appendOnly.js` | Used by `ParentEvent`, exactly as `StudentEvent` uses it. |
| AccessContext / RBAC | `server/src/authorization/{roles,permissions,accessContext}.js` | `decide()`, `ROLES`, `branchScopeFilter`; Module 10 adds a `PARENT` permission group and extends `ROLE_PERMISSIONS`, it does not change the decision engine. |
| Validator conventions | `server/src/validators/student.validator.js`, `branch.validator.js` | zod, `strictObject` bodies, lenient query schemas, shared `parse`/`objectIdSchema`/`normalizePhone` helpers (imported, not duplicated). |
| Service pattern | `server/src/services/student.service.js`, `student.policy.js` | The 8-step order of checks (permission → scoped load → fine-grained permission → not-archived → validate → write with optimistic concurrency → audit) is reused verbatim for `parent.service.js` and `guardian.service.js`. |
| Test infra | `tests/helpers/{server,db,world,factories}.js` | `node:test`, `mongodb-memory-server`, the `w` world fixture (Institute A/B, branches, users incl. an existing `parentA1` user+membership). Module 10 adds `createParent`/`createGuardianLink` factories additively. |

No file inside `server/src/{models,services,controllers,routes,validators}/student*` or `server/src/student/*` is
modified by this module. `Student.js`'s own guardian-related comments are documentation, not code Module 10 needs
to touch.

## Data flow

```
Institute
   │
   ├── Branch ── Student  (Module 09, unmodified)
   │
   └── Parent  (Module 10 — institute-scoped, NOT branch-scoped: one guardian may have
       │         children in different branches of the same institute)
       │
       └── StudentGuardian  (Module 10 — the relationship; references Student._id and Parent._id,
                              carries relationshipType / isPrimary / isEmergencyContact / status)
```

`StudentGuardian` is a normalized join collection, not an embedded array on either side: a parent can have many
students and a student can have many guardians, and the relationship itself has a lifecycle (it can be unlinked)
independent of either party's own lifecycle.

## Parent record vs. authentication account

A `Parent` document has no `userId`, no password, no login. The existing `User` model already has a `parent`
role (see `roles.js` `LEGACY_ROLE_MAP.parent → ROLES.PARENT`) used for a *future* Parent Portal login; Module 10
does not create, link, or depend on that account. Linking a `User` account to a `Parent` record is explicitly out
of scope (see master prompt §10, §OUT-OF-SCOPE) and left for the Parent Portal module.

## Tenancy model for Parent records

Parent records are **institute-scoped, not branch-scoped** (decision, per master prompt §8 "Decide and document
whether parent records are institute-scoped or support a shared identity model"): one guardian with children in
two branches of the same institute is one `Parent` document, linked twice (once per student) via
`StudentGuardian`. A parent is never shared *across institutes* — if the same person has children at two
different institutes (unrelated tenants), two separate `Parent` documents exist, one per institute, exactly like
two separate `User` accounts would. This matches the Branch/Student precedent (every tenant-owned collection in
this codebase is scoped to exactly one institute) and avoids any cross-tenant identity table, which would be a
new, unreviewed kind of shared state the brief explicitly warns against (§1 "a Git worktree … does not
automatically isolate external resources such as a shared Supabase database" / here, a shared Mongo collection).

## MongoDB stands in for RLS

As with Module 09, there is no Postgres row-level security in this codebase. "RLS" in the master prompt maps to:
tenant isolation via the `tenantScope` plugin (query-time, throws if a scoped query runs without `.byTenant()`),
plus per-action authorization in `accessContext.decide()` / service-layer `assertAllowed()`. Module 10 follows
this exactly: `Parent`, `StudentGuardian` and `ParentEvent` all plug `tenantScope`.

## What was verified, not assumed

Before writing any schema, the committed `Student.js`, `student.service.js`, `student.policy.js`, `permissions.js`,
`accessContext.js`, `tenantScope.js`, `appendOnly.js`, `student.validator.js`, `branch.validator.js`,
`student.routes.js`/`student.controller.js`, `StudentEvent.js`/`student/events.js`, and one representative test
file (`tests/integration/student.service.test.js`) were read in full. Module 09's *uncommitted* work (admission
endpoint) was not read from the main working tree (per the parallel-worktree rule against touching another
agent's in-progress files) — its existence is only known from the git-status snapshot provided at task start,
and is treated as **not yet a contract** until committed and documented.
