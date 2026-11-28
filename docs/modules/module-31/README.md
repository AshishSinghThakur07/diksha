# Module 31 — Assessment Evaluation Engine

**Status:** Development Complete (Pending Final Verification & Architecture Audit)  
**Routes Prefix:** `/api/evaluations`  
**Reused Dependencies:** Module 27 `objectiveEvaluation.service.js` / `mcqContracts.js`, Module 28 `TYPE_ADAPTERS` (`EVALUATION_POLICY_VERSION = 'diksha.eval.v2'`), Module 29 `AssessmentQuestion` (`snapshotAnswerKey`), Module 30 `AssessmentAttempt` & `AssessmentResponse`.

---

## 1. Architecture Summary

### Backend Models (`server/src/models/`)
- **`AssessmentEvaluation.js`** (`assessment_evaluations`):
  - Unique per `(instituteId, attemptId)` (`idx_aeval_attempt_unique`) preventing double grading cleanly.
  - Captures immutable `policySnapshot`, `objectiveMarks`, `subjectiveMarks`, `totalMarks`, `maximumMarks`, `negativeMarksDeducted`, `percentage`, `passed`, question breakdown counts, `evaluationStatus` (`pending`, `in_progress`, `pending_manual_review`, `evaluated`, `re_evaluated`, `failed`), and append-only `evaluationHistory`.
- **`QuestionEvaluation.js`** (`question_evaluations`):
  - Unique per `(instituteId, attemptId, questionId)` storing `evaluationType` (`auto` | `manual` | `hybrid`), `status`, `awardedMarks`, `maximumMarks`, `negativeMarksApplied`, `requiresManualReview`, `feedback`, `subBreakdown`, and append-only `revisionHistory`.

### Core Services & Workers (`server/src/services/evaluation/`, `server/src/jobs/`)
- **`evaluationPolicy.service.js`**: Resolves frozen policy snapshots (`use_question_default`, `disabled`, `custom_ratio`, `partialMarkingMode`, `unansweredPolicy`, `roundDecimals`), bounds clamping, and manual mark validation.
- **`evaluationGrading.service.js`**: Polymorphic grading adapter evaluating all 14 `QUESTION_TYPES`, routing descriptive/attachment responses & hybrid composite questions to `pending_manual_review`, and isolating corrupted stored payloads as `invalid_response`.
- **`evaluationAccess.service.js`**: Tenant, branch, batch/creator tutor, student, guardian & `resultReleasePolicy` (`immediate`, `after_close`, `manual`) access enforcement.
- **`assessmentEvaluation.service.js`**: Idempotent `evaluateSubmittedAttempt`, aggregate recomputation, `finalizeAttemptEvaluation`, `reEvaluateAttempt` (objective rescore or explicit question adjustments with mandatory reason), and evaluation read APIs.
- **`evaluationManual.service.js`**: Faculty pending manual queue (`listManualReviewQueue`), draft & final manual scoring (`gradeManualQuestion`), and revision history inspection.
- **`evaluationScheduler.js`**: Auto-evaluation hook `processSubmittedAttemptSafely` invoked by Module 30 manual submission and expiry workers, plus `reconcilePendingEvaluations` catch-up sweep in `server.js`.

---

## 2. API Endpoints

| Method | Path | Access | Purpose |
| --- | --- | --- | --- |
| `POST` | `/api/evaluations/attempts/:attemptId/evaluate` | Staff (`evaluation.grade`) | Idempotently evaluate/reconcile submitted attempt |
| `GET` | `/api/evaluations/attempts/:attemptId` | Student/Parent (`read_own` if released) or Staff (`evaluation.read`) | Retrieve evaluation totals & question results |
| `GET` | `/api/evaluations/attempts/:attemptId/questions` | Student/Parent (if released) or Staff | Retrieve question-wise marks, feedback & staff keys |
| `GET` | `/api/evaluations/attempts/:attemptId/questions/:questionId/history` | Staff (`evaluation.read`) | Audit trail of question drafts/grades/re-evaluations |
| `PUT` | `/api/evaluations/attempts/:attemptId/questions/:questionId/manual` | Staff (`evaluation.grade`) | Save manual draft or final question marks + feedback |
| `POST` | `/api/evaluations/attempts/:attemptId/finalize` | Staff (`evaluation.finalize`) | Finalize completed evaluation when manual queue = 0 |
| `POST` | `/api/evaluations/attempts/:attemptId/re-evaluate` | Staff (`evaluation.re_evaluate`) | Authorized rescore/override with mandatory reason |
| `GET` | `/api/evaluations/manual-queue` | Staff (`evaluation.grade`/`read`) | Scoped pending & draft manual review queue |
| `GET` | `/api/evaluations/assessments/:assessmentId/summary` | Staff (`evaluation.read`) | Assessment-level attempt evaluations summary |
