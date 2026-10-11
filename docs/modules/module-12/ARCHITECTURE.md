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
| **Module 09 (Student Management)** | Partial | **NO** | 4 commits on `main` (`a6a4b47`…`8269816`): domain audit, data model, service layer, admission flow. No `VERIFICATION.md`, no "PASS N/N tests" status line, no Sprint-10 report. The `Student` model, `student.policy.js` (`loadScopedStudent`) and `OCCUPYING_STATUSES`/`ENDED_STATUSES` exist and are real, working code — so Batch integrates with them directly rather than faking a contract — but Module 09's OWN final verification has not happened. |
| **Module 11 (Tutor Management)** | Branch/worktree only | **NO** | `feature/module-11-tutor-management` exists (`../diksha-module-11`) but its tip commit is identical to `main`'s tip at the time of audit (`8269816`) — zero tutor-specific commits. No `Tutor` model, service, route, controller, or UI component exists anywhere in the repository, on any branch. The only trace is the inert `TUTOR` role/permission placeholder in `authorization/roles.js` / `permissions.js`. |
| Module 13 (Course & Subject) | Not started | N/A | No code, no docs. Not referenced by this module's schema (see §4). |
| Module 14 (Academic Session) | Not started | N/A | Same. |

**Conclusion:** two mandatory dependencies (09, 11) are unverified. Per the module brief's mandatory merge gate,
this module proceeds as isolated development and does not merge. See [VERIFICATION.md](./VERIFICATION.md).

## 2. The tutor contract — exactly what is temporary

There is no Tutor domain to integrate with. Rather than fabricate one, or block all tutor-related work, Batch
treats "tutor" as a **documented, temporary** relationship on top of infrastructure that already exists for every
role: a `User` whose canonical role is `TUTOR` (via `authorization/roles.js#toCanonicalRole`) and who holds an
**active** `Membership` of role `TUTOR` granting the batch's branch (`server/src/batch/tutorContract.js`).

This is re-verified on every assignment (never cached, never trusted from the request) and fails closed to a 404
("Tutor not found") exactly like every other out-of-scope lookup in the codebase — a caller cannot use it to probe
for users outside their scope.

**What changes when Module 11 ships and passes verification:** replace the User/Membership lookup inside
`loadVerifiedTutor()` with the real Tutor-domain lookup; keep the function's signature, its 404-on-anything-wrong
semantics, and its call sites in `batch.service.js` unchanged. Nothing else in this module should need to change.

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
