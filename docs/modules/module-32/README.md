# Module 32 — Quiz System

**Status:** Development Complete  
**Routes Prefix:** `/api/quizzes`  
**Frontend Routes:** `/dashboard/quizzes`, `/dashboard/quizzes/:quizId/play`  
**Reused Dependencies:** Module 26 `Question` & `QuestionBank`/`QuestionBankItem`, Module 27 `mcqRandomization.service.js` & `mcqContracts.js`, Module 28 `advancedQuestionContracts.js`, Module 29 `Assessment` policy/visibility constants, Module 30 `assessmentAttemptHelpers.js` & `assessmentAttemptResponse.service.js` (`unmaskAndValidateQuestionResponse`), Module 31 `evaluationGrading.service.js` (`evaluateSingleAttemptQuestion`) & `assessmentEvaluation.service.js` (`computeAggregateTotalsFromQuestionEvals`), Module 25 `notificationDispatcher.service.js`.

---

## 1. Architecture Summary

### Backend Models (`server/src/models/`)
- **`Quiz.js`** (`quizzes`):
  - Tenant-scoped schema with `branchId`, `academicSessionId`, `courseId`, `subjectId`, `chapterNumbers`, `topics`, `quizType` (`practice`, `topic_revision`, `chapter`, `batch`, `timed`, `untimed`, `teacher_assigned`, `self_practice`), `visibility` (`batch_restricted`, `branch_wide`, `institute_wide`, `self_only`), `batchIds`, `ownerStudentId`, and `isSelfPractice`.
  - Lifecycle: `draft` → `scheduled`/`published`/`active` → `closed` → `archived`, plus `snapshotLocked` flag protecting scoring policy and duration after attempts begin.
  - Snapshots selected questions (`questionSnapshot`, `snapshotAnswerKey` & `snapshotExplanation` marked `select: false`) so edits to source bank questions never alter active/completed quizzes.
- **`QuizAttempt.js`** (`quiz_attempts`):
  - Unique `(instituteId, quizId, studentId, attemptNumber)` index and partial unique active index preventing concurrent duplicate `in_progress` attempts.
  - Stores `attemptSeed`, immutable `startedAt` and `expiresAt`, `quizSnapshot`, saved `responses`, Module-31 `scoreSummary`, and per-question `questionBreakdown`.

### Backend Services & Hooks (`server/src/services/`)
- **`quizAccess.service.js`**: Enforces tenant scope, branch/batch tutor authorization, student batch enrollment & self-practice ownership, and guardian-linked student visibility.
- **`quiz.service.js`**: Quiz CRUD, lifecycle (`publishQuiz`, `closeQuiz`, `archiveQuiz`), availability discovery (`listAvailableQuizzesForStudent`, `getStudentQuizDetails`), and eligibility checks.
- **`quizQuestions.service.js`**: Question selection, bank resolution via `QuestionBankItem`, and seeded pool sampling (`/sample-pool`, `/self-practice`) isolating student-owned self-practice pools.
- **`quizExecution.service.js`**: Attempt start/resume, seeded question/option randomization + `opt_d_*` masking, autosave response unmasking via Module 30, grace-window timer expiry auto-submission, Module 31 grading (`evaluateSingleAttemptQuestion`, `computeAggregateTotalsFromQuestionEvals`), `resultVisibility` gating, and `getQuizOverviewForStaff` analytics.
- **`quizHooks.service.js`**: Domain events (`published`, `closed`) wired into `notificationDispatcher.service.js` (`handleQuizPublished`) for idempotent student alerts.

### Frontend (`client/src/`)
- **`pages/quizzes/QuizzesPage.jsx`**: Staff Quiz Builder + Teacher Overview drawer + publish/close/archive controls; Student Quiz Discovery, active resume indicators, and Self-Practice Generator modal.
- **`pages/quizzes/QuizPlayPage.jsx`**: Live countdown timer, question palette, flag-for-review, autosave/debounced response persistence, final submission, and policy-gated result breakdown.
- **`components/quizzes/QuizBuilderModal.jsx` & `QuizTeacherOverviewModal.jsx`**: Zod-validated wizard & participation/question accuracy overview.
- **`utils/quizPresentation.js` & `services/quizService.js`**: Schemas, formatters, and REST client.

---

## 2. API Endpoints

| Method | Path | Permission | Purpose |
| --- | --- | --- | --- |
| `GET` | `/api/quizzes` | `QUIZ_READ` | List staff quizzes or self-practice quizzes |
| `GET` | `/api/quizzes/available` | `QUIZ_READ` | Student quiz discovery with attempt usage |
| `POST` | `/api/quizzes` | `QUIZ_CREATE` | Create draft quiz |
| `POST` | `/api/quizzes/self-practice` | `QUIZ_CREATE_PRACTICE` | Student self-practice quiz generator |
| `GET` | `/api/quizzes/:quizId` | `QUIZ_READ` | Get quiz (keys strictly stripped for students) |
| `GET` | `/api/quizzes/:quizId/details` | `QUIZ_READ` | Student availability, attempts & eligibility |
| `GET` | `/api/quizzes/:quizId/overview` | `QUIZ_READ` | Staff attempt & question accuracy analytics |
| `PATCH` | `/api/quizzes/:quizId` | `QUIZ_UPDATE` | Update draft/unlocked quiz configuration |
| `POST` | `/api/quizzes/:quizId/questions` | `QUIZ_UPDATE` | Add/sync questions from Question Bank |
| `DELETE` | `/api/quizzes/:quizId/questions/:questionId` | `QUIZ_UPDATE` | Remove question from quiz |
| `POST` | `/api/quizzes/:quizId/sample-pool` | `QUIZ_UPDATE` | Sample published questions by filters |
| `POST` | `/api/quizzes/:quizId/publish` | `QUIZ_PUBLISH` | Lock totals, activate/schedule & notify |
| `POST` | `/api/quizzes/:quizId/close` | `QUIZ_PUBLISH` | Close quiz to new attempts |
| `POST` | `/api/quizzes/:quizId/archive` | `QUIZ_ARCHIVE` | Archive quiz |
| `POST` | `/api/quizzes/:quizId/start` | `QUIZ_ATTEMPT` | Start new attempt or resume active attempt |
| `PUT` | `/api/quizzes/:quizId/attempts/:attemptId/responses` | `QUIZ_ATTEMPT` | Save responses & review flags |
| `POST` | `/api/quizzes/:quizId/attempts/:attemptId/submit` | `QUIZ_ATTEMPT` | Submit & score using Module 31 grader |
| `GET` | `/api/quizzes/:quizId/attempts/:attemptId/result` | `QUIZ_READ` | Fetch policy-gated attempt outcome |
