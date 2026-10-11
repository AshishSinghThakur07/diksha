# Module 12 — Final Verification Report (Sprint 10)

## Commands run

| Command | Result |
|---|---|
| `npm test -- batch` | **PASS** — 33/33 (model: 10, API incl. 10 mandatory security scenarios: 23) |
| `npm test` (whole repository — regression) | **PASS** — 0 failures after fixing two pre-existing tests that hardcoded exact permission lists (`tests/unit/authorization.test.js`, `tests/api/entitlements.view.test.js`) to account for the new `batch.*` permissions; see "Regressions found and fixed" below |
| `npm run lint` (whole repository, eslint flat config) | **PASS** — 0 problems |
| `npm run build` (client, `vite build`) | **PASS** — 220 modules transformed, no errors |
| Type checking | NOT RUN — the project has no TypeScript / type-check script (confirmed in `server/package.json` and `client/package.json`) |
| Migration validation | NOT RUN — this module adds a new collection (`batches`); there is no existing data to migrate, so no migration script was needed or written |
| Security / dependency audit | NOT RUN — no `npm audit`-equivalent script exists in this repository's `package.json` scripts; none was invented |

## Regressions found and fixed

Adding `BATCH_PERMISSIONS` to `INSTITUTE_ADMIN` and `BRANCH_ADMIN` broke two tests elsewhere in the repository that
asserted an **exact** permission list for those roles:

1. `tests/unit/authorization.test.js` — updated the expected lists to include the six `batch.*` permissions, and
   added two new assertions (`batches: only enforced permissions exist`, `batches: ... hold NO batch permission`)
   mirroring the existing Student ones, instead of just making the old assertion pass.
2. `tests/api/entitlements.view.test.js` — this broke for a more interesting reason: `entitlementView.service.js`
   computes "subscription-domain permissions to show the UI" by taking every permission and subtracting
   branch/dashboard/student permissions — it had no `BATCH_PERMISSIONS` subtraction, so new batch permissions were
   leaking into the subscription page's UI hints. Fixed in `server/src/services/entitlementView.service.js` by
   adding the same exclusion already used for Student. **This was a real cross-module bug this module's addition
   surfaced**, not a test that needed loosening — the fix is in application code, in the file whose own filtering
   logic was incomplete.

Neither fix touches another module's behavior beyond this necessary exclusion; both are the same shape of change
already applied for `STUDENT_PERMISSIONS` when Module 09 added its own permissions.

## Mandatory security scenarios (module brief §8)

All 10 are automated in `tests/api/batch.api.test.js`, `describe('the 10 mandatory security scenarios', ...)`, and
pass:

1. Institute A cannot list or read Institute B's batches — PASS
2. A branch user cannot modify another branch's batch without permission — PASS
3. A student cannot be enrolled in a batch outside the student's authorized institute scope — PASS
4. A tutor cannot be assigned across unauthorized institute or branch boundaries — PASS
5. Duplicate enrollment is rejected — PASS
6. Duplicate tutor assignment is rejected — PASS
7. Capacity limits cannot be bypassed through concurrent requests — PASS (two simultaneous requests for the last seat: exactly one succeeds)
8. Unauthorized users cannot create, update, archive, enroll or assign — PASS
9. Client-supplied tenant identifiers cannot override server-side scope — PASS
10. Archived batches follow the approved lifecycle — PASS

## Dependency verification status (re-confirmed at Sprint 10, unchanged from Sprint 01)

| Dependency | Status |
|---|---|
| Module 09 (Student) | **NOT verified** — no `VERIFICATION.md`, no final sign-off; 4 of its own sprints landed. Batch integrates with its real model/policy regardless (see ARCHITECTURE.md §3), so a future defect in Module 09 could surface here too. |
| Module 11 (Tutor) | **NOT verified — does not exist.** No code on any branch. Batch uses a temporary, clearly-marked contract (`batch/tutorContract.js`) instead. |
| Module 13 (Course & Subject) | Not started. No schema dependency added (by design). |
| Module 14 (Academic Session) | Not started. No schema dependency added (by design). |

## Known issues and remaining limitations

- No `TUTOR`-role read access to batches they are assigned to (documented gap, AUTHORIZATION.md).
- No exhaustive role×endpoint×target oracle matrix test (TESTING.md) — the 10 mandatory scenarios and the full
  401/403 sweep cover the same ground with less maintenance weight; the oracle matrix is recommended, not required,
  follow-up.
- The roster UI (Sprint 8) adds a student/tutor **by id** because no client-side student or tutor directory/picker
  exists yet in the repository (Module 09/11 have no client code) — a search-by-name picker is natural follow-up
  work once Module 09's own UI (or a shared "find a person" component) exists, not something Module 12 should build
  on Module 09's behalf.
- No subscription/plan gating on batch creation — intentionally: the brief does not ask for it and no entitlement
  key exists for batches in Module 07's catalogue.

## Files changed / added

**New:** `server/src/models/Batch.js`, `server/src/validators/batch.validator.js`, `server/src/services/batch.policy.js`,
`server/src/services/batch.dto.js`, `server/src/services/batch.service.js`, `server/src/controllers/batch.controller.js`,
`server/src/routes/batch.routes.js`, `server/src/batch/tutorContract.js`, `client/src/services/batchService.js`,
`client/src/hooks/useBatch.js`, `client/src/components/batches/{BatchForm,BatchRosterPanel,index}.js(x)`,
`client/src/pages/batches/{BatchListPage,BatchCreatePage,BatchDetailsPage}.jsx`,
`tests/integration/batch.model.test.js`, `tests/api/batch.api.test.js`, `docs/modules/module-12/*`.

**Modified (shared infrastructure, additive only):** `server/src/authorization/permissions.js` (new `BATCH` block,
granted to `INSTITUTE_ADMIN`/`BRANCH_ADMIN`), `server/src/authorization/accessContext.js` (batch write permissions
added to the existing branch-status gate; new `batchScopeFilter`), `server/src/services/entitlementView.service.js`
(exclude batch permissions from the subscription UI hints, same as student), `server/src/app.js` (mount
`/api/batches`), `client/src/App.jsx` (routes), `client/src/constants/implementedRoutes.js` (mark
`/dashboard/batches` as implemented — the sidebar items already existed as "coming soon" placeholders),
`tests/unit/authorization.test.js` (exact-permission-list assertions extended for the new permissions).

## Merge-readiness statement

**INTEGRATION STATUS: BLOCKED.**
**MERGE ELIGIBILITY: NOT ELIGIBLE.**

Everything this module itself owns is implemented, tested (33 module-specific tests + the full existing suite,
all green), linted clean, and documented. It is not merge-eligible only because two mandatory dependencies —
Module 09 (Student Management) and Module 11 (Tutor Management) — have not produced their own passing final
verification. Module 11 in particular does not exist as code anywhere in the repository.

**What unblocks the merge:** Module 09 completes its remaining sprints and produces a `docs/modules/module-09/VERIFICATION.md`
with a PASS result; Module 11 is implemented and produces the equivalent. At that point, `batch/tutorContract.js`
should be replaced with the real Tutor-domain lookup (its header documents exactly what to change), the Batch test
suite re-run, and the branch merged through the normal process — no other rework is anticipated.

The feature branch `feature/module-12-batch-management` and its worktree remain in place, unmerged, until that
happens.
