# Module 34 — Student Performance Analytics

**Status:** Development Complete  
**Routes Prefix:** `/api/student-analytics`  
**Frontend Route:** `/dashboard/student-analytics`  
**Reused Dependencies:** Module 17/18 `attendance.service.js` (`getChildAttendanceSummariesMap`), Module 26 `Question` (`difficulty`, `topic`, `chapterNumber`), Module 30 `AssessmentAttempt`, Module 31 `AssessmentEvaluation` & `QuestionEvaluation`, Module 32 `QuizAttempt`, Module 33 `Result`.

---

## 1. Architecture Summary

### Cache Model (`server/src/models/`)
- **`StudentAnalyticsSnapshot.js`** (`student_analytics_snapshots`):
  - Tenant-scoped precomputed snapshot keyed uniquely by `(instituteId, studentId, scopeKey)` with MongoDB TTL expiration (`expireAfterSeconds: 0`).
  - Automatically invalidated by Module 33 lifecycle/publication/correction transitions and Module 32 quiz submissions.

### Core Aggregation Services (`server/src/services/analytics/`)
- **`studentAnalyticsAccess.service.js`**: Enforces student self-resolution, parent `StudentGuardian` verification, and staff branch/batch authorization + student selector listing.
- **`studentAnalytics.service.js`**: MongoDB `.aggregate()` pipelines strictly separating Official Results, Provisional Results, Self-Practice Quiz Performance, and Pending/Unsubmitted Assessments.
- **`studentSubjectAnalytics.service.js`**: Subject-wise aggregation unwinding `Result.subjectBreakdowns` and paginated result history.
- **`studentTrendAnalytics.service.js`**: Chronological score series, half-split `improvementDelta` (guarded by `observationCount >= 2`), and permission-gated Module 17/18 attendance correlation (`>= 3` sessions).
- **`studentQuestionAnalytics.service.js`**: `$lookup` pipeline across `QuestionEvaluation` + `Question` + official `QuizAttempt.questionBreakdown` producing Question-Type Accuracy, Difficulty-Level breakdown, and Topic indicators (`>= 3` question minimum rule).
- **`studentDashboardAnalytics.service.js`**: Unified parallel orchestrator + TTL snapshot cache.

### Frontend (`client/src/`)
- **`pages/analytics/StudentPerformanceAnalyticsPage.jsx`**: Role-adaptive Student, Parent, Teacher, Branch Admin, and Owner analytics dashboard with batch/student pickers, subject/date filters, and accessible loading/empty/error states.
- **Recharts Visualizations (`client/src/components/analytics/`)**: `StudentScoreTrendChart.jsx`, `StudentSubjectBarChart.jsx`, `StudentQuestionTypeChart.jsx`.

---

## 2. API Endpoints

| Method | Path | Permission | Purpose |
| --- | --- | --- | --- |
| `GET` | `/api/student-analytics/me` | `STUDENT_ANALYTICS_READ_OWN` | Student personal performance dashboard |
| `GET` | `/api/student-analytics/children/:studentId` | `STUDENT_ANALYTICS_READ_OWN` | Parent linked child analytics (`StudentGuardian` gated) |
| `GET` | `/api/student-analytics/students` | `STUDENT_ANALYTICS_READ` | Staff scoped student selector |
| `GET` | `/api/student-analytics/students/:studentId` | `STUDENT_ANALYTICS_READ` | Staff scoped student performance dashboard |
