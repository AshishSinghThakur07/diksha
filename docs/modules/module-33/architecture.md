# Module 33 — Result Management System Architecture

**Stack:** Strict MERN (`.js` / `.jsx` only — MongoDB/Mongoose, Express, React, Vite, Tailwind, shadcn/ui, TanStack Query, React Hook Form + Zod).  
**API Prefix:** `/api/results`  
**Frontend Route:** `/dashboard/results` (plus Student & Parent published result views and `parentPortal.service.js` `assessments` activation).  
**Core Invariant:** Never duplicate Module 31's grading engine. Consolidate verified outcomes from Module 31 (`AssessmentEvaluation` + `QuestionEvaluation`) and Module 32 (`QuizAttempt` + `Quiz`), enforce an immutable-audited publication workflow, and guard student/parent visibility strictly behind `published` / `corrected` states.

---

## 1. Data Models (`server/src/models/`)

1. **`Result.js`** (`results`):
   - **Scope & Academic References:** `instituteId` (tenant-scoped via `tenantScope`), `branchId`, `academicSessionId`, `batchId`, `studentId`, `courseId`, `subjectId`.
   - **Source Consolidation:**
     - `sourceType`: `'assessment'` | `'quiz'` | `'consolidated_term'`
     - `assessmentId`, `quizId`, `evaluationId` (`AssessmentEvaluation`), `attemptId` (`AssessmentAttempt` or `QuizAttempt`)
     - Deduplicating source key (`sourceKey`) indexed uniquely per `(instituteId, sourceKey)` to guarantee idempotent result generation per evaluated assessment/quiz attempt or term consolidation.
   - **Provisional vs Final Integrity:**
     - `isProvisional`: boolean (`true` only if explicitly generated with `allowProvisional: true` when `pendingManualCount > 0` or missing components; cannot transition to `finalized` or `published` until all included evaluations are complete).
     - `completionState`: `'complete'` | `'pending_evaluation'` | `'incomplete_missing'`
     - `missingEvaluationCount`: non-negative integer tracking pending manual/unsubmitted items.
   - **Frozen Scores & Grading Snapshot:**
     - `subjectBreakdowns[]`: `[{ subjectId, subjectName, sourceLabel, obtainedMarks, maximumMarks, percentage, grade, passed, status }]`
     - `obtainedMarks`, `maximumMarks`, `negativeMarksDeducted`, `percentage` (rounded via configurable `roundingMode` + `roundDecimals`), `passed`, `passPercentageUsed`, `grade` (`A+`, `A`, `B+`, etc.), `gradePoint`, `gradeScaleName`, `rank` (`null` unless `rankEnabled: true` explicitly calculated within scope), `teacherFeedback`.
   - **Policy Snapshot:** `policySnapshot` (`gradeScale`: `[{ label, minPercentage, gradePoint }]`, `passPercentage`, `roundingMode`: `'half_up'|'floor'|'ceil'`, `roundDecimals`, `rankEnabled`, `allowProvisional`).
   - **Lifecycle State Machine:**
     - `status`: `'draft'` → `'pending_review'` → `'finalized'` → `'published'` → `'corrected'` → `'archived'`
     - Allowed transitions enforced strictly in service layer:
       - `draft` -> `['pending_review', 'finalized', 'archived']`
       - `pending_review` -> `['draft', 'finalized', 'archived']`
       - `finalized` -> `['published', 'pending_review', 'archived']`
       - `published` -> `['corrected', 'finalized', 'archived']` (`finalized` = authorized unpublish)
       - `corrected` -> `['published', 'corrected', 'archived']`
       - `archived` -> `[]` (or explicit admin restore to `draft` if never published — no retroactive tampering)
   - **Publication & Revision Tracking:** `finalizedAt`, `finalizedBy`, `publishedAt`, `publishedBy`, `unpublishedAt`, `unpublishedBy`, `correctionCount`, `currentVersion`, `snapshotSignature`.

2. **`ResultAuditHistory.js`** (`result_audit_histories`):
   - **Immutable Append-Only Log:** Prevents mutation/deletion of audit entries (`who`, `when`, `why`, `action`, `previousStatus`, `nextStatus`, `previousSnapshot`, `nextSnapshot`, `reason`, `actorId`, `actorRole`, `actorName`).
   - Actions: `'generated'`, `'recalculated'`, `'submitted_for_review'`, `'returned_to_draft'`, `'finalized'`, `'published'`, `'unpublished'`, `'corrected'`, `'archived'`, `'exported'`.

---

## 2. RBAC Permissions (`server/src/authorization/permissions.js`)

- `RESULT_READ_OWN`: Student & Parent (strictly `status` in `['published', 'corrected']`, owned student / active linked `StudentGuardian` child only).
- `RESULT_READ`: Owner, Branch Admin, Tutor (branch/batch-scoped).
- `RESULT_CREATE`: Owner, Branch Admin, Tutor (generate/refresh draft & review results from evaluations).
- `RESULT_FINALIZE`: Owner, Branch Admin, Tutor (where permitted).
- `RESULT_PUBLISH`: Owner, Branch Admin (official publication / unpublication control).
- `RESULT_CORRECT`: Owner, Branch Admin, Tutor (authorized post-finalization/post-publication amendment with mandatory reason + audit trail).
- `RESULT_ARCHIVE`: Owner, Branch Admin.
- `RESULT_EXPORT`: Owner, Branch Admin, Tutor.

Synced across `permissions.js`, `entitlementView.service.js`, `tests/unit/authorization.test.js`, `tests/api/branch.context.test.js`.

---

## 3. REST Endpoints (`/api/results`)

| Method | Path | Purpose |
| --- | --- | --- |
| `GET` | `/api/results` | Scoped result register (staff filters by assessment, quiz, batch, subject, session, status, search) |
| `GET` | `/api/results/summary` | Staff overview counts (draft, pending_review, finalized, published, corrected, pending evaluations) |
| `GET` | `/api/results/my` | Student published/corrected result history + subject summary |
| `GET` | `/api/results/children/:studentId` | Parent linked-child published/corrected results (`StudentGuardian` verified) |
| `GET` | `/api/results/export` | Safe CSV/JSON export for authorized staff (formula-injection escaped) |
| `POST` | `/api/results/consolidate/assessment/:assessmentId` | Consolidate/refresh draft results from Module 31 `AssessmentEvaluation` records |
| `POST` | `/api/results/consolidate/quiz/:quizId` | Consolidate/refresh draft results from Module 32 `QuizAttempt` records |
| `POST` | `/api/results/consolidate/term` | Consolidate multi-subject/session term scorecard across assessments & quizzes |
| `POST` | `/api/results/bulk-transition` | Batch submit/finalize/publish/archive with rank recomputation |
| `GET` | `/api/results/:resultId` | Single result detail (visibility gated by role & publication state) |
| `GET` | `/api/results/:resultId/audit-history` | Staff-only immutable audit log |
| `POST` | `/api/results/:resultId/review` | `draft` -> `pending_review` (or return to `draft`) |
| `POST` | `/api/results/:resultId/finalize` | `draft`/`pending_review` -> `finalized` (blocks incomplete/provisional) |
| `POST` | `/api/results/:resultId/publish` | `finalized`/`corrected` -> `published` + triggers Module 25 notifications |
| `POST` | `/api/results/:resultId/unpublish` | `published` -> `finalized` (reason required) |
| `POST` | `/api/results/:resultId/correct` | Authorized marks/feedback/grade amendment -> `corrected` + audit entry |
| `POST` | `/api/results/:resultId/archive` | Archive finalized/published result |

---

## 4. 10-Sprint Delivery Plan

1. Audit Modules 01–32 & define architecture (`docs/audits/module-01-to-32-audit.md`, `docs/modules/module-33/architecture.md`).
2. `Result.js`, `ResultAuditHistory.js`, validators base, and 4-file RBAC sync.
3. Aggregation services (`resultAggregation.service.js`) reading Module 31 & 32 outcomes + missing-evaluation detection.
4. Policy services (`resultPolicy.service.js`): percentage, rounding modes, configurable grade scale, pass/fail, tie-aware ranking.
5. Lifecycle & finalization (`resultLifecycle.service.js`): state transitions + provisional vs complete guards.
6. Publication, unpublication & correction workflow (`resultCorrection.service.js`) + immutable audit logs.
7. Admin & Teacher REST endpoints + `/dashboard/results` dashboard & correction/review modals.
8. Student & Parent portals (`/api/results/my`, `/api/results/children/:studentId`, UI tabs/views, `parentPortal.service.js` `assessments` activation + `parentPortal.api.test.js` sync).
9. Safe CSV/JSON export, Module 25 `resultHooks.service.js` + `notificationDispatcher.service.js`, security hardening (`quiz` / `assessment` isolation, formula injection, marks tampering defenses).
10. Integration tests (`tests/api/result.integration.test.js`), module `README.md`, full Verification Sprint (`npm test`, lints, Vite build, `verify-diksha.ps1`), Architecture Audit, and `MODULE_REGISTRY.md`.
