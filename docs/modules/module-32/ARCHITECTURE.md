# Module 32 — Quiz System: Architecture & Practice/Formative Design

**Date:** 2026-11-28  
**Prerequisite Audit:** [`docs/audits/module-01-to-31-audit.md`](../../audits/module-01-to-31-audit.md) (**PASS**)  
**Stack:** Strict MERN (`.js` / `.jsx` — MongoDB/Mongoose, Express, React JSX, Vite, Zustand, TanStack Query, React Hook Form + Zod, Tailwind CSS)  
**Reused Dependencies:** Module 26 `Question` & `QuestionBank`, Modules 27–28 `TYPE_ADAPTERS`, `UnifiedQuestionRenderer` & `QuestionNavigation`, Module 30 `hashOptionMask` & `computeServerExpiresAt`, Module 31 `evaluateSingleAttemptQuestion`, `computeAggregateTotalsFromQuestionEvals` & `resolveAssessmentPolicySnapshot`.

---

## 1. Objective & Architectural Boundaries

Module 32 builds DIKSHA's interactive formative learning & quiz workflow directly atop the existing question bank, delivery masking, UI renderers, and Module 31 evaluation engine **without duplicating question stores or grading engines**:
- Supports all 8 quiz archetypes (`practice`, `topic_revision`, `chapter`, `batch`, `timed`, `untimed`, `teacher_assigned`, `self_practice`).
- Separates **Practice / Formative quizzes** (optional instant explanations & feedback upon submit, unlimited or multi-retry attempts, student self-practice generation from published institute questions) from **Restricted / Assigned quizzes** (score-only or post-close feedback visibility, answer-key protection, teacher batch monitoring & parent read-only progress).

---

## 2. Data Models

### 2.1 `Quiz` (`server/src/models/Quiz.js`)
- **Identity & Academic Scope:** `instituteId` (immutable `tenantScope`), `branchId`, `academicSessionId`, `courseId`, `subjectId`, `chapterNumbers`, `topics`.
- **Quiz Type & Ownership:** `quizType` (`practice`, `topic_revision`, `chapter`, `batch`, `timed`, `untimed`, `teacher_assigned`, `self_practice`), `isSelfPractice` (`Boolean`), `ownerStudentId` (for self-practice only), `visibility` (`batch_restricted`, `branch_wide`, `institute_wide`, `self_only`), `batchIds`.
- **Frozen Question Snapshots (`questions` sub-schema):**
  - Preserves `{ questionId, questionVersion, order, questionType, evaluationMethod, marks, negativeMarks, partialMarkingAllowed, questionSnapshot, snapshotAnswerKey (select: false), snapshotExplanation (select: false) }` cleanly so bank edits never mutate active/past quizzes.
- **Configuration:** `durationMinutes` (`null` for untimed quizzes or `1..240`), `attemptLimit` (`0` = unlimited practice or `1..50`), `randomizeQuestions`, `randomizeOptions`, `scoringPolicy` (`standard`, `no_negative`, `custom_ratio`, `customNegativeRatio`), `availability` (`startsAt`, `endsAt`, `scheduledPublishAt`), `resultVisibility` (`immediate_with_explanations`, `immediate_score_only`, `after_close`, `hidden`), `allowReview`, `status` (`draft`, `scheduled`, `published`, `active`, `closed`, `archived`), `attemptCount`, `snapshotLocked`, `createdBy`, `updatedBy`.

### 2.2 `QuizAttempt` (`server/src/models/QuizAttempt.js`)
- **Identity & Concurrency Locks:** `instituteId` (`tenantScope`), `branchId`, `quizId`, `quizVersion`, `studentId`, `startedByUserId`, `attemptNumber`, `attemptSeed`, `clientStartRequestId`, `clientSubmitRequestId`.
- **Partial Unique Indexes:** Single active `in_progress` attempt per `(instituteId, quizId, studentId)`; unique `(instituteId, quizId, studentId, attemptNumber)`.
- **Frozen Snapshot & Responses:** Delivery-safe `quizSnapshot` (ordered manifest, policies, duration, visibility), `responses` array (`questionId`, `questionType`, `order`, `responsePayload`, `isAnswered`, `flaggedForReview`, `savedAt`), `startedAt`, `expiresAt` (`null` for untimed), `submittedAt`, `status` (`in_progress`, `submitted`, `auto_submitted`).
- **Evaluation Integration Outcome:** Populated directly via Module 31 `evaluateSingleAttemptQuestion` & `computeAggregateTotalsFromQuestionEvals`: `scoreSummary` (`objectiveMarks`, `subjectiveMarks`, `awardedMarks`, `maximumMarks`, `percentage`, `passed`, `correctCount`, `incorrectCount`, `partialCount`, `unansweredCount`, `negativeMarksDeducted`, `pendingManualCount`, `policyVersion`) & `questionBreakdown`.

---

## 3. Reused Grading, Security & Notification Integration

1. **Zero Duplicate Evaluation Engine:** `quizExecution.service.js` validates incoming responses via Module 28 `TYPE_ADAPTERS`, unmasks `opt_d_<hash>` option aliases deterministically using `hashOptionMask` / `buildOptionMaskMaps` from Module 30, and invokes Module 31 (`resolveQuestionMarkingRules`, `evaluateSingleAttemptQuestion`, `computeAggregateTotalsFromQuestionEvals`) for authoritative scoring on submission or timer expiry.
2. **Answer-Key & Feedback Gating:** Active `in_progress` quiz delivery NEVER includes `snapshotAnswerKey` or `snapshotExplanation`. Feedback/explanations unlock strictly after terminal submission AND only when `resultVisibility === 'immediate_with_explanations'` (or `'after_close'` after window expiry) for students/parents; staff sees keys only on authorized preview/summary endpoints.
3. **Self-Practice Quiz Guard:** Students creating `self_practice` quizzes draw ONLY from published (`status: 'published'`) institute/branch questions matching the chosen subject/chapter/topic (`ownerStudentId = own`), never exposing private draft banks or answer keys during configuration.
4. **Module 25 Notifications:** Quiz publication (`teacher_assigned` / `batch`) dispatches institute-scoped `assessment` notifications cleanly via `notificationDispatcher.service.js` to enrolled batch students and linked guardians.

---

## 4. Planned 10 Development Sprints

1. Audit Modules 01–31 and design Quiz System architecture (`module-01-to-31-audit.md`, `module-32/ARCHITECTURE.md`)
2. Create `Quiz` & `QuizAttempt` models, indexes, and `QUIZ` permissions (`permissions.js`, `entitlementView.service.js`, sync tests)
3. Implement Quiz CRUD, lifecycle (publish/close/archive), and RBAC (`quiz.service.js`, `quiz.controller.js`, `quiz.routes.js`, `quiz.crud.test.js`)
4. Implement Question selection, topic/chapter pool builder & teacher/self-practice configuration (`quiz.selection.test.js`)
5. Implement Student Quiz Discovery catalog, eligibility checks & detail/attempt summaries (`quiz.discovery.test.js`)
6. Implement Quiz Attempt execution, timed/untimed handling, masked option response saving & Module 31 scoring + feedback gating (`quiz.execution.test.js`)
7. Implement Teacher Quiz overview, attempt monitoring, participation analytics & manual question feedback view (`quiz.teacherOverview.test.js`)
8. Build Frontend Quiz Hub, Builder Modal, Interactive Quiz Player & Score/Explanation Review UI (`/dashboard/quizzes`, `/dashboard/quizzes/:quizId/play`, `navigation.jsx`, `implementedRoutes.js`, `App.jsx`, `quiz.client-presentation.test.js`)
9. Integrate Module 25 notifications & enforce comprehensive tenant/role/key/limit security hardening (`quiz.security.test.js`)
10. Hardening, full end-to-end integration tests (`quiz.integration.test.js`) & documentation (`docs/modules/module-32/README.md`)
