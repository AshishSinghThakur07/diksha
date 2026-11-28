# Module 30 — Assessment Attempt System

**Status:** Development Complete (Pending Final Module Verification & Architecture Audit)  
**Routes Prefix:** `/api/assessment-attempts`  
**Frontend Route:** `/dashboard/assessments/:assessmentId/attempt` (`ExamWorkspacePage.jsx`)  
**Reused Dependencies:** Modules 26–29 (`Question`, `Assessment`, `AssessmentQuestion`, `UnifiedQuestionRenderer`, `QuestionNavigation`, `TYPE_ADAPTERS`, `mcqSelectionEngine`)

---

## 1. Delivered Architecture

### Backend Models (`server/src/models/`)
- **`AssessmentAttempt.js`** (`assessment_attempts`):
  - Enforces immutable `instituteId` (`tenantScope`), `assessmentId`, `studentId`, `attemptNumber`, deterministic `attemptSeed`, and frozen `assessmentSnapshot` delivery metadata + ordered question manifest.
  - Enforces one active `in_progress` attempt per `(instituteId, assessmentId, studentId)` at the MongoDB engine level via partial unique index `idx_attempt_single_in_progress_unique`, alongside `(instituteId, assessmentId, studentId, attemptNumber)` and idempotent start index `idx_attempt_client_start_unique`.
- **`AssessmentResponse.js`** (`assessment_responses`):
  - Stores normalized canonical responses (`diksha.response.v2`), `responseStatus` (`not_visited`, `unanswered`, `answered`, `marked_for_review`, `answered_and_marked`), monotonic `revision`, `clientSaveId`, `lockedByReview`, `markedForReview`, and `timeSpentSeconds`.
  - Unique per-attempt-per-question index `(instituteId, attemptId, questionId)`.

### Backend Services, Controllers & Workers (`server/src/services/`, `server/src/jobs/`)
- **`assessmentAttemptAccess.service.js`**: Server-derived student identity (`User.linkedStudentId`), batch/branch/institute scope checks, schedule window + late-start grace cutoff evaluation, max-attempt enforcement, and granular student/guardian/branch-admin/tutor read & write ACLs.
- **`assessmentAttemptHelpers.js`**: Authoritative `expiresAt = min(startedAt + durationMinutes, assessment.endsAt)`, masked option alias hashing (`opt_d_<hash>`), `reconcileSingleAttemptExpiry`, shared DTO serializer (`formatSavedResponseDto`), and `loadMutableStudentAttempt`.
- **`assessmentAttempt.service.js`**: Eligibility catalog, instructions, atomic/idempotent start & resume, bundle loading, attempt status, lightweight timer heartbeat, staff attempt audit listing, and attempt invalidation.
- **`assessmentAttemptResponse.service.js`**: Unmasks delivered option aliases back to canonical `optionId`s cleanly, validates every Module 26–28 question type through `TYPE_ADAPTERS`, verifies tenant file ownership on attachments, handles idempotent `clientSaveId` & monotonic `expectedRevision` concurrency protection, enforces `sequential` navigation & `lock_reviewed` policies, recovers offline queues via batch save, and executes atomic/grace-aware manual submission.
- **`attemptExpiryScheduler.js`**: Background & lazy expiry sweep cleanly transitioning expired attempts (`strict_auto_submit` at `expiresAt`, `grace_buffer` after `15s` cutoff) to `auto_submitted`.

### Frontend Workspace (`client/src/`)
- **`services/assessmentAttemptService.js`**: Authenticated REST wrapper for `/api/assessment-attempts/*`.
- **`stores/useAttemptStore.js`**: Zustand attempt runtime store with clock-offset drift correction (`serverNow - clientNow`), dirty-save queue (`clientSaveId`), newer-draft protection during overlapping ACKs, and sequential index guards.
- **`pages/assessments/ExamWorkspacePage.jsx`**: Instructions & eligibility gate -> split-panel examination workspace (`UnifiedQuestionRenderer` + `QuestionNavigation` + debounced autosave + online recovery + confirmation modal + submission receipt), wired from student cards in `AssessmentsPage.jsx`.

---

## 2. API Endpoints

| Method | Path | Access | Purpose |
| --- | --- | --- | --- |
| `GET` | `/api/assessment-attempts/available` | Student | List visible published/active exams + eligibility state |
| `GET` | `/api/assessment-attempts/assessments/:assessmentId/instructions` | Student | Pre-start exam rules & attempt count |
| `POST` | `/api/assessment-attempts/assessments/:assessmentId/start` | Student | Atomic idempotent start or resume active attempt |
| `GET` | `/api/assessment-attempts/:attemptId` | Student / Parent / Authorized Staff | Full masked delivery bundle & saved state |
| `GET` | `/api/assessment-attempts/:attemptId/resume` | Student | Resume check + masked attempt bundle |
| `GET` | `/api/assessment-attempts/:attemptId/responses` | Student / Parent / Authorized Staff | Current masked response state & progress counts |
| `PUT` | `/api/assessment-attempts/:attemptId/responses/:questionId` | Student | Single question idempotent save / visit marker |
| `POST` | `/api/assessment-attempts/:attemptId/responses/batch` | Student | Offline queue recovery batch save |
| `POST` | `/api/assessment-attempts/:attemptId/questions/:questionId/review` | Student | Toggle mark-for-review & `lock_reviewed` lock |
| `POST` | `/api/assessment-attempts/:attemptId/submit` | Student | Atomic final submission / `grace_buffer` finalization |
| `GET` | `/api/assessment-attempts/:attemptId/status` | Student / Parent / Authorized Staff | Progress counts & terminal status |
| `GET` | `/api/assessment-attempts/:attemptId/timer` | Student / Parent / Authorized Staff | Server timer heartbeat sync |
| `GET` | `/api/assessment-attempts/assessments/:assessmentId/attempts` | Institute/Branch Admin, Tutor | Scoped staff attempt monitoring list |
| `POST` | `/api/assessment-attempts/:attemptId/invalidate` | Institute/Branch Admin, Tutor | Administrative attempt invalidation with reason |
