# Module 12 — Testing (Sprint 09)

## Running

```bash
npm test -- batch       # the three Batch suites only
npm test                # the whole repository (regression check)
npm run lint             # whole repository, eslint flat config
```

`npm test` boots one in-memory MongoDB (or `TEST_MONGODB_URI` / a local `mongod` if available) for the whole run.

## Coverage

| File | What it covers |
|---|---|
| `tests/integration/batch.model.test.js` | Structural integrity independent of the service: tenant/branch cross-check, `tenantScope` enforcement, batch-code uniqueness scope, date ordering, capacity bounds, duplicate-roster rejection — 10 tests |
| `tests/api/batch.api.test.js` | The real Express app over HTTP: auth (401), permission matrix (403) per role per endpoint, the happy path (create→list→get→update→archive), strict-body mass-assignment rejection, student enrollment (duplicate/capacity/branch-mismatch/inactive-student/out-of-scope), tutor assignment against Module 11's `Tutor` + `TutorBranchAssignment` (plain User id, unassigned, inactive/archived, cross-institute — all 404), and a dedicated `describe` block with all 10 mandatory security scenarios from the module brief — 23 tests |

33 tests, 0 failures, at the time of the Sprint 10 final report (see VERIFICATION.md).

## What is deliberately NOT covered yet

- A full role×endpoint×target **oracle matrix** in the style of `tests/security/branch.authorization-matrix.test.js`
  (every role against every outcome, cross-checked against a rule table independent of the implementation). The 10
  mandatory scenarios and the full 403/401 sweep give strong coverage of the same ground; the exhaustive oracle
  matrix is flagged in VERIFICATION.md as recommended follow-up work, not silently skipped.
- Client/UI automated tests — the brief's Sprint 8 UI is manually verified against the existing design system
  components (see VERIFICATION.md); no new UI test harness exists in the repository to extend.
- Load/stress testing of the concurrent-capacity path beyond two simultaneous requests (the test proves the
  invariant holds under a real race via `Promise.all`, not under high concurrency).

## Adversarial scenarios exercised (see `batch.api.test.js`)

1. Anonymous / bad token → 401 on every endpoint
2. Role without the permission → 403, response carries no batch data
3. Cross-institute batch → 404 (not 403) — existence never confirmed
4. Cross-branch batch (admin of a different branch) → 404
5. Student from a different institute / different branch than the batch → 404 / 400 respectively
6. Student not currently enrolled (withdrawn/completed/archived) → 409
7. Plain User id, or a Tutor that is inactive/archived, unassigned to the branch, or belongs to another institute → 404
8. Duplicate enrollment / duplicate tutor assignment → 409
9. Two concurrent enrollment requests for the last seat → exactly one succeeds (`Promise.all`, asserted 200+409)
10. `instituteId` / `status` in a create body → 400 (strict schema, mass-assignment defence)
11. Archived batch: edit, enroll, assign, re-archive all → 409; read still → 200
