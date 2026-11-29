# Module 33 — Result Management System

**Status:** Development Complete  
**Routes Prefix:** `/api/results`  
**Frontend Route:** `/dashboard/results` (Admin/Owner/Teacher Management Dashboard + Student & Parent Published Result Portals)  
**Reused Dependencies:** Module 31 `AssessmentEvaluation` (`evaluated`, `re_evaluated`, `pending_manual_review`), Module 32 `Quiz` & `QuizAttempt` (`submitted`, `auto_submitted` with Module 31 `scoreSummary`), Module 15 `Parent` & `StudentGuardian` portal activation (`parentPortal.service.js` `assessments: { available: true, status: 'active' }`), Module 25 `notificationDispatcher.service.js`.

---

## 1. Architecture Summary

### Backend Models (`server/src/models/`)
- **`Result.js`** (`results`):
  - Unique per `(instituteId, sourceKey)` preventing duplicate consolidations.
  - Consolidates `assessment`, `quiz`, or `consolidated_term` outcomes into `subjectBreakdowns[]`, `obtainedMarks`, `maximumMarks`, `negativeMarksDeducted`, `percentage`, `passed`, `grade`, `gradePoint`, optional `rank`, `isProvisional`, `completionState`, and `policySnapshot`.
  - Lifecycle states: `draft` → `pending_review` → `finalized` → `published` → `corrected` → `archived`.
- **`ResultAuditHistory.js`** (`result_audit_histories`):
  - Strictly append-only audit log with Mongoose pre-hooks blocking updates and deletes. Records `version`, `action`, `previousStatus`, `nextStatus`, `previousMetrics`, `nextMetrics`, `reason`, `actorId`, `actorRole`, `actorName`, and `occurredAt`.

### Core Services (`server/src/services/results/`)
- **`resultAccess.service.js`**: Tenant, branch, batch/creator tutor, student ownership, and active `StudentGuardian` parent gating; prevents unpublished result visibility.
- **`resultAggregation.service.js`**: Consolidates Module 31 `AssessmentEvaluation` and Module 32 `QuizAttempt` outcomes (blocking non-provisional consolidation when pending manual or missing evaluations exist).
- **`resultPolicy.service.js`**: Configurable rounding (`half_up`, `floor`, `ceil`), customizable grade bands, `passingMarks` / `passPercentage` evaluation, and tie-aware competition ranks (`1, 1, 3`).
- **`resultLifecycle.service.js`**: State transitions, strict blocking of finalizing provisional results, and rank recalculation on finalization/archival.
- **`resultPublication.service.js`**: Owner/BranchAdmin publish & unpublish (`reason` >= 5 chars), authorized correction (`RESULT_CORRECT` with mandatory reason & version increment), and bulk transitions.
- **`resultQuery.service.js`**: Staff overview summary, paginated/filtered register, student `/my`, parent `/children/:studentId`, and audit history queries.
- **`resultExport.service.js`**: Scoped CSV/JSON report export with formula-injection neutralization (`=`, `+`, `-`, `@`, `\t`, `\r` escaped).
- **`resultHooks.service.js`**: Domain events (`published`, `corrected`) integrated with Module 25 `notificationDispatcher.service.js`.

---

## 2. API Endpoints

| Method | Path | Permission | Purpose |
| --- | --- | --- | --- |
| `GET` | `/api/results` | `RESULT_READ` | Scoped result register with search/filters |
| `GET` | `/api/results/summary` | `RESULT_READ` | Staff overview counts & pass rate |
| `GET` | `/api/results/export` | `RESULT_EXPORT` | Formula-safe CSV/JSON export |
| `GET` | `/api/results/my` | `RESULT_READ_OWN` | Student published/corrected results |
| `GET` | `/api/results/children/:studentId` | `RESULT_READ_OWN` | Parent linked child published/corrected results |
| `POST` | `/api/results/consolidate/assessment/:assessmentId` | `RESULT_CREATE` | Consolidate assessment evaluations |
| `POST` | `/api/results/consolidate/quiz/:quizId` | `RESULT_CREATE` | Consolidate official quiz attempts |
| `POST` | `/api/results/consolidate/term` | `RESULT_CREATE` | Multi-component term consolidation |
| `POST` | `/api/results/bulk-transition` | `RESULT_READ` + action perm | Batch review, finalize, publish, archive |
| `GET` | `/api/results/:resultId` | Staff/Student/Parent gated | Single result scorecard |
| `GET` | `/api/results/:resultId/audit-history` | `RESULT_READ` | Immutable revision trail |
| `POST` | `/api/results/:resultId/review` | `RESULT_CREATE` | Move `draft` -> `pending_review` |
| `POST` | `/api/results/:resultId/return-draft` | `RESULT_CREATE` | Return `pending_review` -> `draft` |
| `POST` | `/api/results/:resultId/finalize` | `RESULT_FINALIZE` | Lock complete record (`finalized`) |
| `POST` | `/api/results/:resultId/publish` | `RESULT_PUBLISH` | Publish scorecard & dispatch alerts |
| `POST` | `/api/results/:resultId/unpublish` | `RESULT_PUBLISH` | Withdraw to `finalized` with reason |
| `POST` | `/api/results/:resultId/correct` | `RESULT_CORRECT` | Audited score/feedback amendment |
| `POST` | `/api/results/:resultId/archive` | `RESULT_ARCHIVE` | Archive official record |
