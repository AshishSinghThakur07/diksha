# Module 35 — Batch Analytics and Academic Performance Dashboard

Module 35 provides institute-isolated, role-scoped cohort analytics across academic assessments, official quizzes, consolidated results, attendance sessions, and enrolled student support insights without duplicating source-of-truth records.

## Architecture & Source Reuse

- **Academic Results (Module 33)**: Uses `Result` (`finalized | published | corrected` with `isProvisional: false` for official averages; separates `draft`/`pending_review`/`isProvisional: true` counts).
- **Assessments & Quizzes (Modules 29–32)**: Aggregates participation and pending manual review counts directly from `Assessment`, `AssessmentAttempt`, `AssessmentEvaluation`, `Quiz` (`isSelfPractice: false`), and `QuizAttempt`.
- **Attendance Integration (Modules 17–18)**: Reuses `AttendanceSession` and `server/src/attendance/calculations.js` (`SESSION_STATUS`, `calculatePercentage`, `calculateDelta`, `classifyAttendanceBand`, `summarizeRecords`). Cancelled sessions and holidays are excluded.
- **Snapshot Caching (`BatchAnalyticsSnapshot`)**: Caches computed filtered dashboard payloads with a 5-minute TTL (`idx_banalytics_ttl`) and deterministic invalidation via `invalidateBatchAnalyticsCache({ instituteId, batchId })` inside `resultLifecycle.service.js`, `resultPublication.service.js`, `quizExecution.service.js`, and `attendance.service.js`.

## Role Permissions & Tenant Isolation

| Role | Access Scope |
|---|---|
| `INSTITUTE_ADMIN` (`owner`) | All batches within `access.instituteId`. Holds `batch_analytics.read` and `batch_analytics.export`. |
| `BRANCH_ADMIN` (`admin`) | Active/archived batches inside granted branches (`branchGrants`). Holds `batch_analytics.read` and `batch_analytics.export`. |
| `TUTOR` (`teacher`) | Assigned batches only (`Tutor.linkedUserId` mapped via `Batch.tutors`). Unassigned batches return `404`. |
| `STUDENT` / `PARENT` | Strictly denied (`403`) on all batch comparison, leaderboard, and batch export endpoints. Personal/child views remain isolated in Module 34 (`/dashboard/student-analytics`). |
| `SUPER_ADMIN` | Denied (`403`) on institute batch endpoints; permitted (`batch_analytics.platform`) on `GET /api/batch-analytics/platform`, which returns anonymized platform totals with zero institute, batch, or student PII. |

## REST APIs (`/api/batch-analytics`)

- `GET /api/batch-analytics` — List scoped batches for selector (`search`, `branchId`, `status`).
- `GET /api/batch-analytics/platform` — Anonymized global batch metrics (`SUPER_ADMIN` only).
- `GET /api/batch-analytics/:batchId/dashboard` — Full batch dashboard payload (`academicSessionId`, `subjectId`, `assessmentId`, `attendancePeriod`, `dateFrom`, `dateTo`, `attendanceThreshold`, `supportThreshold`, `page`, `limit`, `sortBy`, `sortDir`, `search`, `refresh`).
- `GET /api/batch-analytics/:batchId/overview` — Batch overview KPIs and recent academic activity.
- `GET /api/batch-analytics/:batchId/academic` — Academic summary, 5-bucket score histogram, chronological trend, assessment benchmarks, and subject comparisons.
- `GET /api/batch-analytics/:batchId/attendance` — Attendance summary and daily trend.
- `GET /api/batch-analytics/:batchId/students` — Paginated enrolled student comparison, top performers (`>= 2` evaluations), support watchlist, and non-punitive insights.
- `GET /api/batch-analytics/:batchId/export` — Formula-injection-safe CSV or JSON batch report (`format=csv|json`).

## Frontend Dashboard (`/dashboard/batch-analytics`)

- Implemented in [BatchAnalyticsPage.jsx](../../../client/src/pages/analytics/BatchAnalyticsPage.jsx) using Recharts components (`BatchScoreTrendChart`, `BatchDistributionChart`, `BatchSubjectComparisonChart`, `BatchAttendanceTrendChart`).
- Visible strictly in `owner`, `admin`, and `teacher` navigation menus.

## Design Safeguards & Known Limitations

- **Zero-Denominator Safety**: Empty batches, zero published results, and zero marked attendance sessions return `null` percentages and `sufficientData: false`.
- **Non-Punitive Insights**: Automated watchlist flags (`low_attendance`, `needs_academic_support`) act purely as operational follow-up prompts and never evaluate teacher effectiveness or trigger automated disciplinary states.
- **CSV Export Bounds**: Batch CSV/JSON student roster exports cap at `500` students per request to bound response memory under serverless/single-node runtime limits.
