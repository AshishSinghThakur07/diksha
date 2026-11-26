# Module 10 — Parent Management

Secure parent/guardian records for DIKSHA and the parent–student relationships that connect them to Module 09's
students — built on the existing authentication, RBAC, institute, branch and student foundations, in a dedicated
worktree developed in parallel with Module 09. A parent **record** is not a login **account**; the Parent Portal
is a later module.

**Status:** in progress, backend foundation (Sprints 01–04) implemented — see [`VERIFICATION.md`](./VERIFICATION.md).

## Documents

| Document | Contents |
| --- | --- |
| [ARCHITECTURE.md](./ARCHITECTURE.md) | Module 09 dependency audit, data flow, tenancy decision, RLS equivalence |
| [DATA_MODEL.md](./DATA_MODEL.md) | `Parent`, `StudentGuardian`, `ParentEvent` collections, fields, indexes |
| [AUTHORIZATION.md](./AUTHORIZATION.md) | permissions, role matrix, scope rules, check order |
| [PARALLEL_WORKTREE.md](./PARALLEL_WORKTREE.md) | worktree path, branch, base commit, merge gate |
| [VERIFICATION.md](./VERIFICATION.md) | sprint-by-sprint status, final status (PASS/FAIL/BLOCKED) |

## Sprints

| Sprint | Theme | Status |
| --- | --- | --- |
| 01 | Architecture and dependency audit | done |
| 02 | Parent database foundation | done |
| 03 | Parent service layer (CRUD, search) | done |
| 04 | Parent–student relationships | done |
| 05 | Parent list and search UI | not started |
| 06 | Parent profile and editing UI | not started |
| 07 | Relationship management UI | not started |
| 08 | Authorization, audit and integration | partial (backend authorization + audit done; UI integration pending) |
| 09 | Security and independent verification | partial (backend security tests only; no UI to test) |
| 10 | Final verification and merge readiness | see VERIFICATION.md — BLOCKED on Module 09 |
