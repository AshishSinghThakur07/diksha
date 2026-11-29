# Module 34 — Student Performance Analytics Architecture

**Stack:** Strict MERN + Recharts (`.js` / `.jsx` only — MongoDB Aggregation Pipelines, Express, React, Vite, Tailwind, shadcn/ui, TanStack Query, Recharts).  
**API Prefix:** `/api/student-analytics`  
**Frontend Route:** `/dashboard/student-analytics`

---

## 1. Data-Integrity Separation Rules

Analytics strictly separate four distinct evidence tiers (never conflated in student/parent official metrics):
1. **Official Finalized / Published Results** (`Result.status` in `['published', 'corrected']` for Student/Parent, or `['finalized', 'published', 'corrected']` when Staff views non-archived finalized metrics, with `isProvisional: false`).
2. **Provisional Results** (`Result.isProvisional === true` — shown in a clearly labeled breakdown, excluded from official average unless explicitly requested by staff).
3. **Practice Performance** (`QuizAttempt` joined to `Quiz.isSelfPractice === true` — tracked separately as Formative Practice Stats).
4. **Pending / Incomplete Assessments** (Assigned published/active/closed assessments in student's batches without a submitted attempt, plus unsubmitted `in_progress` attempts — NEVER scored as `0%` in official averages!).

---

## 2. Caching & Invalidation Strategy

- **Model (`StudentAnalyticsCache.js` optional / TTL collection + in-memory + Mongo summary cache):**
  - Stores keyed precomputed student analytics snapshots (`instituteId`, `studentId`, `scopeKey` hash of `filterWindow` + `viewerTier`, `payload`, `computedAt`, `expiresAt` with TTL index).
  - Explicit invalidation hook `invalidateStudentAnalyticsCache({ instituteId, studentId })` called safely from Result Publication/Correction (`resultHooks.service.js`) and Evaluation/Quiz submission boundaries!

---

## 3. Role-Based Authorization (`/api/student-analytics`)

| Endpoint | Role / Permission | Scope Guarantee |
| --- | --- | --- |
| `GET /api/student-analytics/me` | Student (`STUDENT_ANALYTICS_READ_OWN`) | Derived strictly from `access.userId` -> `User.linkedStudentId` |
| `GET /api/student-analytics/children/:studentId` | Parent (`STUDENT_ANALYTICS_READ_OWN`) | Verified active `StudentGuardian` link (`404` otherwise) |
| `GET /api/student-analytics/students/:studentId` | Staff (`STUDENT_ANALYTICS_READ`) | Owner: institute; Branch Admin: granted branch; Tutor: assigned batch/branch (`404` otherwise) |
| `GET /api/student-analytics/students` | Staff (`STUDENT_ANALYTICS_READ`) | Search/list scoped students for Teacher/Admin selector |
| Export / Sub-endpoints (`/overview`, `/subjects`, `/trends`, `/question-types`, `/history`) | Scoped via target resolution helper (`resolveAnalyticsTargetScope`) | Shared server-side guard enforcing role + tenant + visibility tier |

---

## 4. 10-Sprint Execution Plan

1. Audit Modules 01–33 & define analytics architecture.
2. Document formulas (`docs/modules/module-34/formulas.md`), RBAC 4-file sync (`STUDENT_ANALYTICS`), and `StudentAnalyticsCache` TTL/invalidation model.
3. Implement core student performance aggregation pipelines (`studentAnalytics.service.js`) separating published/provisional/practice/pending tiers.
4. Implement subject & assessment history analytics (`studentSubjectAnalytics.service.js`) with date & subject filtering.
5. Implement chronological score trends, period-over-period improvement delta (minimum 2 observations guard), and permission-gated attendance correlation.
6. Implement question-type, difficulty-level & topic accuracy pipelines across `QuestionEvaluation` + `Question` + `QuizAttempt`.
7. Build Student & Parent REST APIs + Recharts dashboard (`/dashboard/student-analytics` with Score Trend LineChart, Subject BarChart, Question-Type Accuracy BarChart, KPI StatCards, Date/Subject filters, accessible loading/empty/error states).
8. Build Teacher & Admin scoped student selector + staff analytics inspection views + pending/provisional toggle.
9. Wire cache invalidation hooks (`resultHooks` + TTL cleanup) & run comprehensive tenant/RBAC/empty-data security tests (`tests/security/studentAnalytics.security.test.js`).
10. Integration verification (`tests/api/studentAnalytics.integration.test.js`), client unit tests, README, Verification Sprint, Architecture Audit, and `MODULE_REGISTRY.md`.
