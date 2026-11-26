# Module 18 — Attendance Analytics & Insights: Architecture Audit Report

**Audit Date:** 2026-11-27  
**Baseline Audited:** `main` (`148b312`) + Module 18 Implementation  
**Prerequisite Audit:** [`docs/audits/module-01-to-17-audit.md`](./module-01-to-17-audit.md) (**PASS** across Modules 01–17)  
**Final Decision:** **PASS — MODULE 18 COMPLETE, VERIFIED & AUTHORIZED FOR MODULE 19**

---

## 1. Previous Modules 01–17 Audit Reference

- Audited read-only prior to Module 18 development in [`docs/audits/module-01-to-17-audit.md`](./module-01-to-17-audit.md).
- Every Module 01–17 passed (`1,889/1,889` tests, `0` lint errors, clean Vite PWA build, `55` PASS / `0` FAIL architecture audit).
- Module 17 (`attendance_sessions` + `attendance_events` + `calculations.js`) remained the single canonical attendance source of truth with zero duplicate attendance collections created.

---

## 2. Module 18 Architecture

- **Strict MERN Stack Only:** React 18 + Vite 5 + Tailwind CSS + Recharts `^3.11.1` + Lucide React `^1.81.0` + React Router + Axios (`.jsx` / `.js` only) paired with Node.js + Express 4 + Mongoose 8 + MongoDB Aggregation Pipeline + Zod (`0` TypeScript, `0` TSX, `0` Next.js/SQL/Prisma/Supabase).
- **Backend Layers:**
  - Models: `Institute.js` (institute policy settings defaults), `AttendanceSession.js` (`isHoliday`, `cancelled` session status support, and analytics compound indexes)
  - Calculations: `server/src/attendance/calculations.js`
  - Validators: `server/src/validators/attendanceAnalytics.validator.js`
  - Services: `attendanceAnalytics.helpers.js`, `attendanceAnalytics.service.js`, `attendanceInsights.service.js`
  - Controller & Routes: `attendanceAnalytics.controller.js`, `attendanceAnalytics.routes.js` mounted at `/api/attendance-analytics` in `server/src/app.js` with `noStore`
- **Frontend Layers:**
  - API Service & Exports: `client/src/services/attendanceAnalyticsService.js`, `client/src/utils/attendanceExport.js`
  - Page & Routing: `client/src/pages/attendance/AttendanceAnalyticsPage.jsx` at `/dashboard/analytics` (`App.jsx`, `implementedRoutes.js`, `navigation.jsx`)
  - Visualizations & UI: `client/src/components/analytics/*` (`AttendanceKpiCard`, `AttendanceAnalyticsFilters`, `AttendanceTrendChart`, `AttendanceDistributionChart`, `BatchComparisonChart`, `AttendanceInsightCard`, `LowAttendanceTable`, `StudentAttendanceAnalytics`, `TeacherAnalyticsPanel`, `AttendanceReportExporter`)

---

## 3. Analytics Data Contracts

- Filters validated via Zod (`baseAnalyticsFilterSchema`, `lowAttendanceQuerySchema`, `batchComparisonQuerySchema`, `analyticsReportQuerySchema`): `branchId`, `batchId`, `academicSessionId`, `subjectId`, `teacherId`, `studentId`, `status`, `date`, `month`, `startDate`, `endDate` (`startDate <= endDate`, `<= 731` day window), configurable `lowAttendanceThreshold` (`1..100`), `nearMargin` (`0..25`), `repeatedAbsencesMin` (`1..30`), `lateCountsAsPresent`, `leaveCountsAsPresent`, `includeFuture`, `band` (`all | below | near | healthy | repeated_absences`), `reportType`, `exportMode`, `page`, `limit`.
- Batch comparisons expose explicit `comparisonBasis` (`academicSession`, `startDate`, `endDate`, `periodLabel`, `timezone`) to prevent silent cross-period distortion.
- Subject analytics expose `coverage` (`totalConductedSessions`, `subjectTaggedSessions`, `untaggedDailySessions`, `dependencyNote`) rather than inferring missing subject tags.

---

## 4. Calculation Rules (`server/src/attendance/calculations.js`)

- **Percentage Formula:** `(attendedCount / markedCount) * 100` rounded to 2 decimal places; returns `null` safely on `0` denominator (never divides by zero).
- **Status Policies:**
  - `unmarked` records are excluded from both numerator and denominator (`markedCount`), never counted as absent.
  - `lateCountsAsPresent` cascades `Institute.settings.attendanceLateCountsAsPresent` (default `true`), session setting, and explicit query override.
  - `leaveCountsAsPresent` cascades `Institute.settings.attendanceLeaveCountsAsPresent` (default `false`) and explicit query override.
- **Session Eligibility & Timezone:** `isConductedSessionEligible` excludes `archivedAt != null`, `isHoliday === true`, `sessionStatus === 'cancelled'`, and future `dateKey > todayDateKey` computed in the resolved `Branch -> Institute -> Platform` IANA timezone (`Asia/Kolkata` default).

---

## 5. MongoDB Aggregation Pipelines

- Single-pass `$facet` aggregation in `runAttendanceFacet` (`server/src/services/attendanceAnalytics.helpers.js`) executes on `AttendanceSession.aggregate(pipeline).option({ tenantId })`:
  - Early `$match` filters `{ archivedAt: null, isHoliday: { $ne: true }, sessionStatus: { $ne: 'cancelled' }, dateKey, branchId, batchId, academicSessionId, subjectId, teacherId }`.
  - Branches inside `$facet`: `overall`, `byBatch`, `byBatchDaily` (computes batch trend direction/delta), `daily`, `weekly` (`%G-W%V`), `monthly` (`YYYY-MM`), `bySubject`, `bySubjectBatch`, `byTeacher`, and `students` (`$unwind: '$records'`).
- Compound indexes added to `AttendanceSession.js`:
  - `idx_att_acad_date`: `{ instituteId: 1, academicSessionId: 1, archivedAt: 1, attendanceDate: -1 }`
  - `idx_att_subject_date`: `{ instituteId: 1, subjectId: 1, archivedAt: 1, attendanceDate: -1 }`
  - `idx_att_datekey_status`: `{ instituteId: 1, archivedAt: 1, dateKey: -1, sessionStatus: 1 }`

---

## 6. API Documentation (`/api/attendance-analytics`)

| Endpoint | Permission | Purpose |
|---|---|---|
| `GET /overview` | `ATTENDANCE_VIEW_ANALYTICS` | Owner/Admin/Staff KPI overview, trends, distribution, best/lowest batches, insights |
| `GET /daily` | `ATTENDANCE_VIEW_ANALYTICS` | Daily classes conducted, batch & teacher breakdown |
| `GET /weekly` | `ATTENDANCE_VIEW_ANALYTICS` | Weekly trend, WoW comparison delta, batch & student weekly metrics |
| `GET /monthly` | `ATTENDANCE_VIEW_ANALYTICS` | Monthly trend, MoM comparison delta (including prior-month lookup), top/bottom students |
| `GET /batches` | `ATTENDANCE_VIEW_ANALYTICS` | Sorted & paginated batch comparison with trend direction & comparison basis |
| `GET /subjects` | `ATTENDANCE_VIEW_ANALYTICS` | Subject-wise & batch-subject attendance + coverage dependency note |
| `GET /low-attendance` | `ATTENDANCE_VIEW_ANALYTICS` | Threshold band evaluation (`below`, `near`, `healthy`, `repeated_absences`, `all`) |
| `GET /trends` | `ATTENDANCE_VIEW_ANALYTICS` | Ordered daily, weekly, monthly & distribution chart payloads |
| `GET /insights` | `ATTENDANCE_VIEW_ANALYTICS` | Rule-based deterministic insight cards with period & metric traceability |
| `GET /reports` | `ATTENDANCE_VIEW_ANALYTICS` | Paginated & capped (`<= 500` rows) reports across 9 report types |
| `GET /students/:studentId` | `ATTENDANCE_VIEW_ANALYTICS` | Staff/assigned-teacher student analytics drilldown |
| `GET /student/me` | `ATTENDANCE_READ_OWN` | Student read-only personal analytics, trends, calendar & history |
| `GET /parent/children` | `ATTENDANCE_READ_OWN` | Linked child analytics, warnings, trends, calendar & batch context |
| `GET /teachers/me` | `ATTENDANCE_READ_OWN` | Teacher marking completion rate separated from assigned student attendance |
| `GET /teachers/:teacherId` | `ATTENDANCE_VIEW_ANALYTICS` | Staff or own teacher marking & batch analytics |

---

## 7. Frontend Dashboard Structure

- Route `/dashboard/analytics` (`AttendanceAnalyticsPage.jsx`) enabled across `owner`, `admin`, `teacher`, `student`, and `parent` roles in `navigation.jsx` + `implementedRoutes.js`.
- **Recharts Visualizations Used (`recharts ^3.11.1`):**
  1. Daily Attendance Trend — `LineChart`
  2. Monthly Attendance Trend — `LineChart`
  3. Present vs Absent Breakdown — `PieChart` Donut
  4. Batch Attendance Comparison — `BarChart`
  5. Status Distribution Over Periods — Stacked `BarChart`
  6. Student Attendance History (Weekly & Monthly) — `LineChart`
  7. Subject-Wise Attendance — `BarChart`
- Exports: CSV (`buildAnalyticsReportCsvString`), PDF 1.4 (`buildAnalyticsReportPdfBytes`), and browser Print layouts across all report types.

---

## 8. RBAC Verification

- Reuses DIKSHA's existing `PERMISSIONS.ATTENDANCE_VIEW_ANALYTICS` and `PERMISSIONS.ATTENDANCE_READ_OWN` (`server/src/authorization/permissions.js`); zero parallel RBAC introduced.
- Verified in `tests/security/attendanceAnalytics.security.test.js`:
  - `SUPER_ADMIN`, `STUDENT`, and `PARENT` receive `403` on all staff analytics/report endpoints.
  - `TUTOR` cannot inspect another teacher's `/teachers/:otherTutorId` (`403 TUTOR_ANALYTICS_FORBIDDEN`) or unassigned same-branch batches/students (`403 TUTOR_NOT_ASSIGNED_TO_BATCH`).
  - `STUDENT` `/student/me` strips client-supplied `studentId` queries and serves only the authenticated student's `linkedStudentId`.
  - `PARENT` `/parent/children` validates active `StudentGuardian` links on every query (`404` for unlinked/foreign children).

---

## 9. Tenant Isolation Verification

- Every Mongoose query and aggregation pipeline enforces `.byTenant(access.instituteId)` or `.option({ tenantId: access.instituteId })`.
- Client-supplied `?instituteId` query parameters are ignored cleanly; foreign-tenant and out-of-branch `branchId`, `batchId`, `academicSessionId`, `subjectId`, `teacherId`, and `studentId` probes return `404`.
- Fixed duplicate `_id` key overlap discovered by security testing in `Branch.findOne(...)` inside `attendanceAnalytics.helpers.js` using `$and` so cross-branch `branchId` probing reliably returns `404`.

---

## 10. Calculation Test Results

- `tests/unit/attendanceAnalytics.unit.test.js`: **7/7 passing** (`2` suites, `0` failed, `0` skipped) verifying IANA timezone date conversion, `resolveAttendancePolicy` cascade, `late`/`leave` counting, exclusion of archived/cancelled/holiday/future sessions, date clamping, `calculateDelta`, threshold band classification, non-AI insight privacy, Zod validation, and CSV/PDF binary formatting.

---

## 11. Aggregation Test Results

- `tests/integration/attendanceAnalytics.aggregation.test.js`: Verifies `idx_att_acad_date`, `idx_att_subject_date`, and `idx_att_datekey_status` index registration and validates `$facet` aggregation counts against known fixtures (excluding holiday, cancelled, archived, and future sessions unless `includeFuture=true`).

---

## 12. Performance Results

- Representative 120-session × 20-student aggregation volume (`2,400` marked records) executed well inside latency budget (`< 5000ms` assertion passed comfortably; full integration test completed in `954.64ms`).
- Report exports bound maximum rows (`500` in export mode) and paginate interactive queries cleanly (`max 100` rows per page).

---

## 13. Security Results

- `tests/security/attendanceAnalytics.security.test.js`: **4/4 passing security suites**, confirming `401` + `Cache-Control: no-store` on all unauthenticated/invalid-JWT calls, `403` role matrix enforcement, `404` cross-tenant/cross-branch filter isolation, and tutor/student/parent boundary enforcement.

---

## 14. Integration Results

- **Full Server Regression Suite (`npm --prefix server test`):** **1,904/1,904 tests passing** across **396 suites** (`0` failed, `0` skipped, `0` cancelled, duration `500810.76ms`).
- **Module 18 Focused Suites (`node server/scripts/run-tests.js attendanceAnalytics.`):** **15/15 passing** across **5 suites** (`0` failed, `0` skipped).
- **ESLint (`npm run lint` & `npm --prefix client run lint`):** `0` errors.
- **Vite Production PWA Build (`npm --prefix client run build`):** `✓ 3061 modules transformed`, `dist/sw.js` & `dist/workbox-33a84d7e.js` generated cleanly in `19.35s`.

---

## 15. Remaining Issues

- Vite emits a chunk-size advisory (`dist/assets/index-B6z2f4gl.js` at `1,320.93 kB`) due to adding `recharts`; future lazy route code-splitting via `React.lazy` can reduce initial bundle size without changing API or functional contracts.
- Automated UI settings screen allowing Owners to mutate `Institute.settings.attendanceLowThreshold` directly via browser form can be exposed cleanly in a future Institute Settings enhancement (currently editable via `PUT /api/institutes/:id` and overridden per analytics query).

---

## 16. Final Decision

> **PASS** — Module 18 (Attendance Analytics & Insights) is complete, verified across unit, integration, API, security, full backend regression (`1,904/1,904`), lint, Vite PWA build, and architecture audits, and is **authorized to proceed to Module 19 (Announcements Management)**.
