# Module 12 — Architecture & Dependency Audit (Sprint 01)

## 0. Stack (as found, unchanged)

Express 4 + Mongoose 8 server, no TypeScript, Zod for validation, Node's built-in `node:test` for tests, React +
Vite + Tailwind client. Module 12 introduces no new library and no new architectural layer: it is one more
model/validator/policy/service/controller/routes stack, exactly like Modules 06 and 09.

## 1. Dependency audit — what is actually verified, not just present

| Dependency | Found | Verified? | Evidence |
|---|---|---|---|
| Module 01–04 (foundation, DB, auth, RBAC) | Yes | Yes | In production use by every later module; `tenantScope`, `AccessContext`, `decide()` are load-bearing infrastructure this module reuses as-is |
| Module 05 (Institute) | Yes | Yes | `Institute` model and scoping used throughout |
| Module 06 (Branch) | Yes | Yes | `docs/modules/module-06/VERIFICATION.md` — PASS; `Branch` model, `branch.policy.js`, `tenantScope` reused directly |
| Module 08 (Admin Dashboard) | Yes | Yes | Not a Batch dependency at the data layer; noted only because the brief lists it |
| **Module 09 (Student Management)** | Yes | Security tests on `main` | Sprints 01–08 and Phase 1 student security tests (`tests/security/student.*.test.js`) are on `main`; `Student` model and `student.policy.js` (`loadScopedStudent`) are reused directly. Formal `docs/modules/module-09/VERIFICATION.md` has not been authored separately. |
| **Module 11 (Tutor Management)** | Yes | Yes (Merged) | Merged into `main` (`f99e9a0`). `Tutor` and `TutorBranchAssignment` are used directly by `server/src/batch/tutorContract.js` and `batch.service.js`. |
| Module 13 (Course & Subject) | Yes | Yes (Merged) | Merged into `main` (`aa18905`). Not referenced by `Batch` schema yet (see §4 for additive future extension). |
| Module 14 (Academic Session) | Yes | Yes (Merged) | Merged into `main` (`f579893`). Not referenced by `Batch` schema yet (see §4 for additive future extension). |

**Integration update (2026-11-26):** Following the merges of Modules 13, 14, 10, and 11 into `main`, Module 12 was updated against `main` and `server/src/batch/tutorContract.js` was upgraded to use Module 11's `Tutor` and `TutorBranchAssignment` models.

## 2. The tutor contract (Module 11 integration)

`server/src/batch/tutorContract.js#loadVerifiedTutor()` verifies a real Module 11 `Tutor` record (`status === 'active'`, `archivedAt === null`, tenant-scoped) together with an active `TutorBranchAssignment` granting the batch's branch.

This is re-verified on every assignment (never cached, never trusted from the request) and fails closed to a 404
("Tutor not found") exactly like every other out-of-scope lookup in the codebase — a caller cannot use it to probe
for tutors outside their scope.

## 3. Student enrollment — real integration, with an honest caveat

Unlike the tutor contract, Student enrollment integrates with the **actual** `Student` model and
`student.policy.js#loadScopedStudent` — these are real, already-working code, not a stand-in. The caveat is that
Module 09 itself has not completed its own 10-sprint verification, so a defect discovered there later (e.g. in its
lifecycle rules or its own authorization) could surface through this integration too. This module adds its own
checks on top (same branch as the batch, currently in an occupying status, not archived) precisely because it
cannot assume Module 09's business rules are their final form.

## 4. Why there is no `academicSessionId` or `courseId` field

The brief requires both to stay OUT of the schema (not merely disabled) until Modules 13/14 have verified
contracts: neither module has started, so there is no contract to even version against. Adding the fields now would
be exactly the "speculative production dependency" the brief forbids. When Module 13/14 ship, the extension is
additive: new optional fields + validator entries + a migration to backfill `null`, not a redesign.

## 5. Design decisions specific to Batch

- **Embedded rosters, not a join collection.** `students: [{ studentId, enrolledAt, enrolledBy }]` and
  `tutors: [{ tutorId, assignedAt, assignedBy }]` live inside the `Batch` document, mirroring Student's embedded
  enrollment history (`docs/modules/module-09/ARCHITECTURE.md §5`). Enrolling/removing a student or tutor is one
  atomic `findOneAndUpdate`; MongoDB's standalone deployment here has no multi-document transactions, so embedding
  is what makes "duplicate rejected" and "capacity enforced under concurrency" provable without one.
- **No separate `BatchStudent`/`BatchTutor` collection.** A batch of up to 500 students is a small, bounded array —
  well within a 16MB document and consistent with the Student model's own `MAX_ENROLLMENTS = 50` ceiling pattern.
- **`batchCode` is immutable**, like `admissionNumber`: staff refer to a batch by its code once it exists.
- **No subscription/plan gating.** The brief does not ask for one, and nothing in Modules 07's entitlement catalogue
  mentions batches; adding one would be scope creep, not faithfulness to the brief.
- **Archiving is an institute-level permission** (`batch.archive`), same reasoning as `student.archive`: a
  retention decision that should not sit with branch staff.
