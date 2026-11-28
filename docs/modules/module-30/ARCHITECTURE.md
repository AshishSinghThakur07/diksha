# Module 30 — Assessment Attempt System: Architecture & Runtime Design

**Date:** 2026-11-28  
**Prerequisite Audit:** [`docs/audits/module-01-to-29-audit.md`](../../audits/module-01-to-29-audit.md) (**PASS**)  
**Stack:** Strict MERN (`.js` / `.jsx` only — Mongoose 8, Express 4, Zod, React 18, Vite 5, Zustand, TanStack Query, Tailwind CSS)

---

## 1. Objective & Core Guarantees

Module 30 implements DIKSHA's stateful, server-authoritative student examination runtime built directly over Module 29 `Assessment` / `AssessmentQuestion` snapshots and Modules 27–28 polymorphic response renderers/validators.

- **Server Authority:** Client clocks never dictate test eligibility or expiry. `expiresAt` is computed authoritatively upon `start` using UTC timestamps:
  `expiresAt = min(startedAt + durationMinutes * 60000, assessment.endsAt || Infinity)`.
- **Derived Identity:** `studentId` is resolved strictly from authenticated `req.access.userId` -> `User.linkedStudentId` -> active `Student` in `req.access.instituteId`. Client-supplied `studentId` fields are rejected/ignored.
- **Zero Premature Key Leakage:** Neither `AssessmentAttempt` nor `AssessmentResponse` ever copies `snapshotAnswerKey` or `snapshotExplanation`; all delivery payloads strip secret keys unconditionally and mask objective option IDs deterministically (`opt_d_<hash>`) per `attemptSeed`.

---

## 2. Data Models

### 2.1 `AssessmentAttempt` (`server/src/models/AssessmentAttempt.js`)
- **Identity & Scope:** `instituteId` (immutable, `tenantScope`), `assessmentId`, `assessmentVersion`, `studentId`, `startedByUserId`, `branchId`, `attemptNumber`.
- **Frozen Attempt Manifest:** `assessmentSnapshot` (stores delivery-safe metadata: title, `assessmentType`, `durationMinutes`, `totalMarks`, `passingMarks`, `navigationPolicy`, `reviewPolicy`, `resultReleasePolicy`, `submissionPolicy`, `shuffleQuestions`, `shuffleOptions`, ordered manifest entries `{ questionId, assessmentQuestionId, questionVersion, order, questionType, marks, negativeMarks, sectionTitle }`).
- **Deterministic Delivery Seed:** `attemptSeed` (`sha256` derived per attempt) so browser refresh/resume reproduces the exact same shuffled question & masked option order.
- **Timing & Lifecycle State:** `startedAt`, `expiresAt`, `lastActivityAt`, `submittedAt`, `autoSubmittedAt`, `status` (`in_progress`, `submitted`, `auto_submitted`, `abandoned`, `invalidated`), `totalQuestions`, `answeredCount`, `markedForReviewCount`, `visitedCount`, `clientStartRequestId`, `clientSubmitRequestId`.
- **Concurrency Indexes:**
  - Unique `(instituteId, assessmentId, studentId, attemptNumber)`
  - Partial unique `(instituteId, assessmentId, studentId)` where `{ status: 'in_progress' }` — makes duplicate simultaneous active attempts impossible at the database engine level.
  - Partial unique `(instituteId, startedByUserId, clientStartRequestId)` — idempotent start.

### 2.2 `AssessmentResponse` (`server/src/models/AssessmentResponse.js`)
- **Identity & Scope:** `instituteId` (`tenantScope`), `attemptId`, `assessmentId`, `studentId`, `questionId`, `questionVersion`, `questionType`, `order`.
- **Response State & Recovery:** `responsePayload` (`diksha.response.v2` canonical structure; masked delivery option IDs are unmasked to canonical `optionId`s cleanly upon save), `responseStatus` (`not_visited`, `unanswered`, `answered`, `marked_for_review`, `answered_and_marked`), `markedForReview`, `isAnswered`, `revision` (monotonic sequence counter preventing stale delayed network requests from overwriting newer answers), `clientSaveId`, `lastSavedAt`, `timeSpentSeconds`.
- **Unique Index:** `(instituteId, attemptId, questionId)`.

---

## 3. Lifecycle, Autosave & Anti-Race Design

1. **Eligible Start / Resume:**
   - Reconciles `Assessment` schedule (`ensureFreshAssessments`) and expires elapsed attempts (`reconcileExpiredAttempts`) first.
   - If an `in_progress` unexpired attempt already exists for `(assessmentId, studentId)`, `start` resumes or returns it cleanly (`deduplicated` / active resume) instead of consuming an extra attempt slot.
   - Verifies batch/branch/institute visibility, `status` in `['published', 'active']`, `[startsAt, endsAt)` window, optional `lateStartGraceMinutes`, and `existingAttemptCount < assessment.maxAttempts`.
   - Atomically increments `Assessment.attemptCount` (`attemptCount + 1`) and sets `snapshotLocked = true`.
2. **Idempotent Autosave & Concurrency Control:**
   - Single-item (`PUT /:attemptId/responses/:questionId`) and batch-recovery (`POST /:attemptId/responses/batch`) upserts guard against expired attempts (`status === 'in_progress' && now <= expiresAt`), enforce `navigationPolicy` (`sequential`) & `reviewPolicy` (`lock_reviewed`), normalize/validate payloads via Module 27–28 validators, ignore stale `expectedRevision < currentRevision` / duplicate `clientSaveId`, and recompute attempt summary counters.
3. **Submission & Background/Lazy Expiry:**
   - Manual `POST /:attemptId/submit` uses atomic `findOneAndUpdate({ _id, status: 'in_progress' })` -> `submitted` (idempotent if already `submitted`/`auto_submitted`).
   - Allows bounded network transit window ONLY when `submissionPolicy === 'grace_buffer'` (15 seconds max past `expiresAt` for manual finalization; zero saves permitted after `expiresAt`).
   - `attemptExpiryScheduler.js` lazily and periodically transitions expired `in_progress` attempts to `auto_submitted` with `submittedAt = expiresAt`.

---

## 4. Planned 10 Sprints

1. Audit Modules 01–29 & define Attempt Lifecycle architecture (`module-01-to-29-audit.md`, `module-30/ARCHITECTURE.md`)
2. Create `AssessmentAttempt` & `AssessmentResponse` models, indexes, `ASSESSMENT_ATTEMPT` permissions (`permissions.js`, `entitlementView.service.js`, tests)
3. Implement student eligibility & atomic attempt creation/resume (`assessmentAttemptAccess.service.js`, `attempt.eligibility.test.js`)
4. Implement runtime & delivery APIs (`/api/assessment-attempts/*`, masked delivery options, unmasking adapter)
5. Implement idempotent autosave, revision concurrency, `navigationPolicy`/`reviewPolicy` & mark-for-review (`attempt.autosave.test.js`)
6. Build Frontend Examination Workspace (`ExamWorkspacePage`, `QuestionPalette`, `UnifiedQuestionRenderer`, Zustand store, `/dashboard/assessments/:assessmentId/attempt`)
7. Implement server-authoritative timers, clock skew sync, lazy + scheduled expiry & refresh recovery (`attemptExpiryScheduler.js`, `attempt.timerRecovery.test.js`)
8. Implement manual submit confirmation, atomic submission & auto-submission transitions (`attempt.submission.test.js`)
9. Enforce security hardening (`assessmentAttempt.security.test.js`: forged IDs, attempt limits, timer tampering, cross-student isolation, key secrecy) & responsive UX
10. Integration testing across multi-type exams (`assessmentAttempt.integration.test.js`) & documentation (`docs/modules/module-30/README.md`)
