# Module 11 — Tutor Management

Tutor **records** for DIKSHA institutes: identity, contact, employment and professional information, a controlled status lifecycle, multi-branch
association, a subject-expertise foundation, and an account-linking foundation — built on the existing authentication, RBAC, institute, branch
and subscription foundations (Modules 04–08). A tutor **record** is not a login **account**.

Developed in an isolated worktree (`feature/module-11-tutor-management`, based on `8269816`) in parallel with Module 09 (Student Management) and
Module 10 (Parent Management), each in their own worktree. See `PARALLEL_WORKTREE.md`.

**Status:** all ten sprints complete; independent Module 11 work verified. **Not merged** — blocked on Module 09 and Module 10's own completion
per the master prompt's integration gate. See `VERIFICATION.md` and `INTEGRATION_VERIFICATION.md`.

## Documents

| Document | Contents |
| --- | --- |
| [ARCHITECTURE.md](./ARCHITECTURE.md) | audit of what exists, how the brief maps to this stack, domain model, branch associations, identification, account-linking, decisions, sprint plan |
| [DATA_MODEL.md](./DATA_MODEL.md) | collections, fields, indexes, status lifecycle, derived values, integrity, retention |
| [AUTHORIZATION.md](./AUTHORIZATION.md) | permissions, role matrix, scope rules, order of checks, ignored inputs |
| [API.md](./API.md) | every endpoint, request/response shape, status codes |
| [DOCUMENTS.md](./DOCUMENTS.md) | why tutor documents are not implemented, and the deferred design |
| [TESTING.md](./TESTING.md) | what is tested and where |
| [PARALLEL_WORKTREE.md](./PARALLEL_WORKTREE.md) | worktree, branch, base commit, module dependency graph, prerequisite status |
| [VERIFICATION.md](./VERIFICATION.md) | the final verification template, filled in with evidence |
| [INTEGRATION_VERIFICATION.md](./INTEGRATION_VERIFICATION.md) | why integration is BLOCKED, and what "done" will look like once Module 09/10 land |

## Sprints

| Sprint | Theme |
| --- | --- |
| 01 | Architecture audit (these documents) |
| 02 | Tutor database foundation |
| 03 | Tutor service layer |
| 04 | Branch associations and expertise |
| 05 | Tutor list and search UI |
| 06 | Tutor profile and editing |
| 07 | Document and account-linking foundation |
| 08 | Subscription and application integration |
| 09 | Security and independent verification |
| 10 | Final verification and merge readiness (BLOCKED — not merged) |
