# Module 12 — Batch Management

Lets authorized institute and branch staff organize students of one branch into named batches: create, list, filter,
edit and archive a batch, enroll/remove students, and assign/remove tutors. It deliberately does not implement a
timetable, attendance, fee or examination system — those stay later modules.

**Status: READY FOR MERGE.** All ten sprints are complete, conflicts with `main` (Modules 09, 10, 11, 13, 14) are resolved, and tutor assignment is integrated with Module 11 (`Tutor` + `TutorBranchAssignment`). See [VERIFICATION.md](./VERIFICATION.md).

## Documents

| File | Contents |
|---|---|
| [ARCHITECTURE.md](./ARCHITECTURE.md) | Dependency audit, how the brief maps onto the existing stack, key decisions |
| [DATA_MODEL.md](./DATA_MODEL.md) | The `Batch` collection: fields, indexes, lifecycle, integrity constraints |
| [AUTHORIZATION.md](./AUTHORIZATION.md) | Permissions, role matrix, scope rules, the tutor contract |
| [API.md](./API.md) | REST endpoints, request/response shapes, error codes |
| [TESTING.md](./TESTING.md) | How to run the tests, what they cover |
| [VERIFICATION.md](./VERIFICATION.md) | Final PASS/BLOCKED report and merge eligibility |

## Sprints

| # | Theme | Status |
|---|---|---|
| 1 | Repository audit and contracts | Done |
| 2 | Batch domain and database design | Done |
| 3 | Authorization and data access | Done |
| 4 | Batch creation and editing | Done |
| 5 | Batch listing and details | Done |
| 6 | Student enrollment (Module 09 integration) | Done |
| 7 | Tutor assignment (Module 11 `Tutor` + `TutorBranchAssignment` integration) | Done |
| 8 | User interface and experience | Done |
| 9 | Integration, security and regression | Done |
| 10 | Final verification and merge readiness | Done — integrated with `main` |

## Running

```bash
npm test -- batch        # Batch-specific suites (model, API, security scenarios)
npm run lint              # whole repository, including the new files
```
