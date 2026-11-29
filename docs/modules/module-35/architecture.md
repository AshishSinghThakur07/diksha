# Module 35 — Batch Analytics & Academic Performance Dashboard Architecture

**Stack:** Strict MERN + Recharts (`.js` / `.jsx` only — MongoDB Aggregation Pipelines, Express, React, Vite, Tailwind, shadcn/ui, TanStack Query, Recharts).  
**API Prefix:** `/api/batch-analytics`  
**Frontend Route:** `/dashboard/batch-analytics`

---

## 1. Architectural Principles

- **Zero Duplication of Source-of-Truth Records:** Aggregates live `Batch`, `Student`, `AttendanceSession` (reusing `attendance/calculations.js`), `Assessment`, `AssessmentAttempt`, `AssessmentEvaluation`, `Quiz`, `QuizAttempt`, and `Result` documents.
- **Explicit Finalized vs Provisional Distinction:** Official published/finalized `Result` records (`isProvisional: false`) drive official batch averages & pass rates; provisional records and `pending_manual_review` evaluations are separated cleanly.
- **Non-Punitive Academic Insights:** Follow-up indicators (`low_attendance`, `low_academic_average`, `declining_participation`) identify students needing academic support only when sufficient observations exist, never asserting teacher quality ratings or punitive decisions.
- **Snapshot Caching (`BatchAnalyticsSnapshot.js`):** Tenant-scoped TTL cache (`expireAfterSeconds: 0`) keyed by `(instituteId, batchId, scopeKey)` with automatic invalidation hooks on Result lifecycle/publication, Quiz submission, and Attendance session writes.

---

## 2. Role-Based Authorization (`/api/batch-analytics`)

| Role | Permissions | Scope Enforcement |
| --- | --- | --- |
| Owner (`INSTITUTE_ADMIN`) | `BATCH_ANALYTICS_READ`, `BATCH_ANALYTICS_EXPORT` | Institute-wide batches |
| Branch Admin (`BRANCH_ADMIN`) | `BATCH_ANALYTICS_READ`, `BATCH_ANALYTICS_EXPORT` | Granted branch batches only (`404` otherwise) |
| Teacher (`TUTOR`) | `BATCH_ANALYTICS_READ`, `BATCH_ANALYTICS_EXPORT` | Batches assigned via `Batch.tutors.tutorId` only (`404` otherwise) |
| Student (`STUDENT`) | *None* (`403`) | Strictly blocked from peer/batch-wide private analytics |
| Parent (`PARENT`) | *None* (`403`) | Uses Module 34 `/api/student-analytics/children/:studentId` only |
| Super Admin (`SUPER_ADMIN`) | `BATCH_ANALYTICS_PLATFORM` | Platform-wide anonymized aggregate counts ONLY (`/platform/summary` — zero student PII or per-institute score details) |

---

## 3. REST Surface (`/api/batch-analytics`)

| Method | Path | Purpose |
| --- | --- | --- |
| `GET` | `/api/batch-analytics/batches` | Scoped list of accessible batches for selector |
| `GET` | `/api/batch-analytics/platform/summary` | Anonymized platform-level aggregate counters (`SUPER_ADMIN` only) |
| `GET` | `/api/batch-analytics/:batchId/dashboard` | Unified batch overview, performance distribution, trends, subjects, attendance & assessments |
| `GET` | `/api/batch-analytics/:batchId/students` | Paginated student comparison & academic follow-up table |
| `GET` | `/api/batch-analytics/:batchId/export` | Authorized CSV/JSON batch performance report (formula-injection safe) |

---

## 4. 10-Sprint Delivery Plan

1. Audit Modules 01–34 & define batch analytics architecture (`docs/audits/module-01-to-34-audit.md`, `docs/modules/module-35/architecture.md`).
2. Map source datasets & formulas (`docs/modules/module-35/formulas.md`), create `BatchAnalyticsSnapshot.js`, and 4-file RBAC sync (`BATCH_ANALYTICS`).
3. Implement batch access guard (`batchAnalyticsAccess.service.js`) & batch overview aggregation (`batchOverviewAnalytics.service.js`).
4. Implement academic performance metrics, score distribution histogram & chronological trends (`batchAcademicAnalytics.service.js`).
5. Integrate Module 17/18 attendance analytics (`batchAttendanceAnalytics.service.js`).
6. Implement assessment participation/manual-pending analytics & subject comparisons (`batchAssessmentAnalytics.service.js`).
7. Implement paginated student comparisons & follow-up insights (`batchComparisonAnalytics.service.js`).
8. Build `/api/batch-analytics` REST endpoints & Recharts Batch Analytics Dashboard (`/dashboard/batch-analytics`).
9. Implement authorized CSV/JSON export, cache invalidation hooks across Result/Quiz/Attendance & security hardening (`tests/security/batchAnalytics.security.test.js`).
10. Multi-batch scale/performance test, integration verification (`tests/api/batchAnalytics.integration.test.js`), client presentation unit tests, README, Verification Sprint, Architecture Audit, and `MODULE_REGISTRY.md`.
