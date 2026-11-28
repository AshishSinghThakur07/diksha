# Module 31 — Assessment Evaluation Engine: Architecture & Grading Design

**Date:** 2026-11-28  
**Prerequisite Audit:** [`docs/audits/module-01-to-30-audit.md`](../../audits/module-01-to-30-audit.md) (**PASS**)  
**Stack:** Strict MERN Backend (`.js` — Mongoose 8, Express 4, Zod)  
**Reused Foundations:** Module 27 `objectiveEvaluation.service.js` & `mcqContracts.js`, Module 28 `TYPE_ADAPTERS` (`EVALUATION_POLICY_VERSION = 'diksha.eval.v2'`), Module 29 `Assessment` & `AssessmentQuestion` (`snapshotAnswerKey`), Module 30 `AssessmentAttempt` & `AssessmentResponse`.

---

## 1. Core Guarantees & Reproducibility

1. **Snapshot-Driven Authoritative Grading:** Every evaluation evaluates strictly against frozen `AssessmentAttempt.assessmentSnapshot` + `AssessmentQuestion` (`questionSnapshot`, `snapshotAnswerKey`, `snapshotExplanation`, resolved `marks`/`negativeMarks`/`partialMarkingAllowed`) + frozen `AssessmentResponse.responsePayload`. Subsequent edits to Module 26 `Question` or later assessment revisions never alter historical evaluations.
2. **Idempotent Attempt Grading:** Unique index `(instituteId, attemptId)` on `AssessmentEvaluation` + atomic `in_progress` claim guard guarantee concurrent evaluation calls or background retries never duplicate `AssessmentEvaluation` or `QuestionEvaluation` documents.
3. **Immutable Submitted Responses:** Module 31 treats `AssessmentResponse` strictly as read-only; awarded marks, auto/manual evaluation breakdowns, feedback, and re-evaluation histories live solely in `AssessmentEvaluation` and `QuestionEvaluation`.
4. **Zero Premature Answer-Key Exposure:** Answer keys and explanations remain hidden on `Evaluation` APIs unless explicitly requested by authorized evaluators/staff or permitted only when downstream release policies allow.

---

## 2. Data Models

### 2.1 `AssessmentEvaluation` (`server/src/models/AssessmentEvaluation.js`)
- **Identity & Scope:** `instituteId` (immutable `tenantScope`), `branchId`, `assessmentId`, `assessmentVersion`, `attemptId` (unique per tenant), `studentId`, `attemptNumber`.
- **Policy Snapshot (`policySnapshot` & `policyVersion`):** Frozen snapshot capturing `negativeMarkingPolicy`, `customNegativeRatio`, `partialMarkingMode`, `partialWrongPenaltyMode`, `unansweredPolicy`, `roundDecimals`, `passingMarks`, `resultReleasePolicy`, and `EVALUATION_POLICY_VERSION`.
- **Score Breakdown:**
  - `objectiveMarks`, `subjectiveMarks`, `totalMarks`, `maximumMarks`, `negativeMarksDeducted`, `percentage`, `passed`.
  - Question counters: `totalQuestions`, `evaluatedQuestions`, `pendingManualCount`, `correctCount`, `incorrectCount`, `partialCount`, `unansweredCount`.
- **Lifecycle & Audit (`evaluationStatus`):** `pending`, `in_progress`, `pending_manual_review`, `evaluated`, `re_evaluated`, `failed`.
  - Tracks `evaluatedBy` (`userId` or `'system'`), `evaluatedAt`, `finalizedBy`, `finalizedAt`, `reEvaluationCount`, `lastError`, `evaluationHistory` (append-only audit entries across initial evaluation, manual finalization, and authorized re-evaluations), `createdBy`/`updatedBy`, `timestamps`.

### 2.2 `QuestionEvaluation` (`server/src/models/QuestionEvaluation.js`)
- **Identity & Scope:** `instituteId`, `evaluationId`, `attemptId`, `assessmentId`, `studentId`, `questionId`, `questionVersion`, `responseId` (nullable for unvisited questions with no `AssessmentResponse` row!), `order`, `questionType`.
- **Scoring & Outcome:**
  - `evaluationType` (`auto` | `manual` | `hybrid`).
  - `status` (`correct` | `incorrect` | `partial` | `unanswered` | `pending_manual_review` | `manual_draft` | `evaluated` | `re_evaluated` | `invalid_response` | `error`).
  - `awardedMarks` (enforced `-negativeMarks <= awardedMarks <= maximumMarks` except explicit bounds clamp), `maximumMarks`, `negativeMarksApplied`, `requiresManualReview`, `isCorrect`.
  - `feedback` (`trim`, `maxlength: 2000`), `evaluatorId`, `evaluatedAt`, `subBreakdown` (`Mixed` for composite `passage` / `multi_part` partial breakdowns).
  - `revisionHistory`: append-only history tracking `{ version, action, awardedMarks, previousAwardedMarks, status, feedback, reason, evaluatorId, evaluatedAt }` so manual drafts, finalization, and re-evaluation changes remain auditable.
- **Unique Index:** `(instituteId, attemptId, questionId)` & `(instituteId, evaluationId, order)`.

---

## 3. Policy Resolution, Objective & Manual Workflows

1. **Policy Resolution (`evaluationPolicy.service.js`):**
   - Resolves frozen policy from `AssessmentAttempt.assessmentSnapshot` + per-question `AssessmentQuestion` (`marks`, `negativeMarks`, `partialMarkingAllowed`), applies `mcqContracts` rules (`roundMarks`, `partialMarkingMode`, `partialWrongPenaltyMode`, `unansweredPolicy`), and validates bounds (`awardedMarks <= maximumMarks`, `-negativeMarks <= awardedMarks`).
2. **Objective Evaluation (`evaluationGrading.service.js`):**
   - Evaluates `single_choice`, `multiple_choice`, `true_false`, `fill_blank`, `numerical` (`exact_tolerance` & `range`), `matching`, `ordering`, `image_based`, `passage`/`multi_part`, and `short_answer` (when explicit `acceptedAnswers` exist), strictly catching corrupted/malformed stored payloads as `invalid_response` (`0` marks or flagged safely without crashing the batch).
   - Routes subjective `long_answer`, `subjective`, `descriptive`, open `short_answer`, or hybrid composite items to `pending_manual_review`.
3. **Manual Evaluation Workflow & Aggregation (`evaluationManual.service.js`, `assessmentEvaluation.service.js`):**
   - Pending manual evaluation queue (filterable by assessment, batch, status, branch/tutor scope).
   - Question-wise manual draft saving (`manual_draft` without releasing incomplete totals) & marks + feedback entry (`0 <= awardedMarks <= maximumMarks` cleanly validated!).
   - Finalize attempt evaluation when all manual items have scores, recomputing `objectiveMarks`, `subjectiveMarks`, `totalMarks`, `negativeMarksDeducted`, `percentage`, and `passed`.
   - Authorized re-evaluation (`EVALUATION_RE_EVALUATE` / staff owner/admin/authorized tutor): supports re-running objective evaluation after policy/key fix on an attempt OR adjusting a specific question's marks with mandatory `reason`, incrementing `reEvaluationCount` and preserving full `revisionHistory` + `evaluationHistory`.
4. **Module 30 Integration & Background Sweep (`evaluationScheduler.js`):**
   - Exposes post-submit evaluation hook (`onAttemptSubmitted`) on manual submit (`submitAttempt`) and expiry sweeps (`attemptExpiryScheduler.js`) plus periodic `evaluationScheduler.js` retry sweep for `submitted`/`auto_submitted` attempts not yet graded!

---

## 4. APIs (`/api/evaluations/*`) & RBAC

- `EVALUATION` permission domain (`evaluation.read_own`, `evaluation.read`, `evaluation.grade`, `evaluation.finalize`, `evaluation.re_evaluate`).
- Endpoints:
  - `POST /api/evaluations/attempts/:attemptId/evaluate` (Staff triggers/reconciles idempotent evaluation)
  - `GET /api/evaluations/attempts/:attemptId` (Authorized staff, or student/guardian ONLY when released per `resultReleasePolicy`)
  - `GET /api/evaluations/attempts/:attemptId/questions` (Question-wise breakdown with evaluator feedback & optional staff answer key)
  - `GET /api/evaluations/manual-queue` (Staff pending manual review queue filtered by assessment/branch/tutor batches)
  - `GET /api/evaluations/assessments/:assessmentId/summary` (Assessment grading progress & student evaluation list for staff)
  - `PUT /api/evaluations/attempts/:attemptId/questions/:questionId/manual` (Save manual draft or submit manual marks + feedback)
  - `POST /api/evaluations/attempts/:attemptId/finalize` (Finalize complete evaluation after manual review)
  - `POST /api/evaluations/attempts/:attemptId/re-evaluate` (Authorized full or question-level re-evaluation with mandatory reason + audit trail)

---

## 5. Planned 10 Development Sprints

1. Audit Modules 01–30 and define evaluation architecture (`module-01-to-30-audit.md`, `module-31/ARCHITECTURE.md`)
2. Create `AssessmentEvaluation` & `QuestionEvaluation` models, indexes, permissions (`permissions.js`, `entitlementView.service.js`, sync tests)
3. Implement policy resolution, marks bounds & rounding utilities (`evaluationPolicy.service.js`, unit tests)
4. Implement polymorphic objective grading & corrupted-response resilience (`evaluationGrading.service.js`)
5. Implement negative, partial, tolerance, unanswered & composite marking precision (`evaluation.markingRules.test.js`)
6. Implement manual-review queue, draft saving, marks/feedback entry & revision history (`evaluationManual.service.js`, API tests)
7. Implement aggregation, finalization & authorized re-evaluation (`assessmentEvaluation.service.js`, API tests)
8. Expose `/api/evaluations/*` controllers/routes/validators & `evaluationScheduler.js` background processor (`evaluation.api.test.js`)
9. Hook Module 30 `submitAttempt` & `attemptExpiryScheduler` auto-grading + harden security/RBAC (`evaluation.security.test.js`)
10. End-to-end integration tests across Module 26->31 & documentation (`evaluation.integration.test.js`, `docs/modules/module-31/README.md`)
