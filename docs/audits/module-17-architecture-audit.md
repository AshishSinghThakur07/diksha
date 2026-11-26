# Module 17 — Attendance Management System: Architecture Audit Report

**Audit Date:** 2026-11-27  
**Baseline Audited:** `main` (`1d74e22`) + Module 01–16 Verified Repairs (`docs/audits/module-01-to-16-audit.md`) + Module 17 Implementation  
**Prerequisite Audit:** [`docs/audits/module-01-to-16-audit.md`](./module-01-to-16-audit.md) (**PASS** across Modules 01–16)  
**Final Approval Decision:** **PASS — MODULE 17 COMPLETE & VERIFIED**

---

## 1. Sprint Implementation Status

| Sprint / Gate | Scope | Status |
|---|---|---|
| Mandatory Gate (Modules 01–16) | Verified Modules 01–16, completed AcademicSession UI, Tutor/Student account-link repairs, and CI workflow | **PASS** |
| Domain & Calculation Core | `server/src/attendance/calculations.js` status model, unmarked exclusion, percentage, calendar & student rollups | **COMPLETE** |
| Schema & Append-Only Audit | `AttendanceSession.js` + `AttendanceEvent.js` with `tenantScope` & `appendOnly` plugins | **COMPLETE** |
| Validators, RBAC & Services | Zod strict validators, `PERMISSIONS.ATTENDANCE_*`, `attendance.scope.js`, `attendance.service.js` | **COMPLETE** |
| REST API & Mounts | 14 endpoints in `server/src/routes/attendance.routes.js` mounted at `/api/attendance` | **COMPLETE** |
| Frontend Workspace & Exports | `AttendancePage.jsx`, 7 `components/attendance/*` modules, CSV & PDF export helpers, Parent Portal cards | **COMPLETE** |
| Verification Sprint | Unit, Integration, API, Security, Full Server Suite (`1889/1889`), ESLint, Vite Build, `verify-diksha.ps1` | **PASS** |

---

## 2. Features Implemented

- **Attendance Status Vocabulary:** `present`, `absent`, `late`, `leave`, plus explicit `unmarked` seeding so unmarked students are never implicitly counted as absent or included in denominator calculations (`isMarkedStatus`, `isAttendedStatus`).
- **Session Management & Duplicate Prevention:** Supports batch + date sessions optionally bound to `academicSessionId`, active `Timetable` entry (`TIMETABLE_INACTIVE` / `TIMETABLE_BATCH_MISMATCH` validation), `Subject`, and batch-assigned `Tutor` (`TEACHER_NOT_ACTIVE` / `TEACHER_BRANCH_MISMATCH` / `TEACHER_NOT_ASSIGNED_TO_BATCH` checks). Duplicate active `(instituteId, batchId, dateKey, timetableEntryId)` sessions are rejected (`409 DUPLICATE_ATTENDANCE_SESSION`) and soft-deleted sessions preserve history while freeing the slot.
- **Bulk & Individual Marking + Optimistic Concurrency:** Bulk marking (`POST /api/attendance/sessions/:id/records`), single-student updates (`PATCH /api/attendance/sessions/:id/records/:recordId`), reset unsaved changes in UI (`AttendanceMarkingTable.jsx`), `lateCountsAsPresent` policy flag, and `expectedUpdatedAt` optimistic concurrency enforcement (`409 CONCURRENT_MODIFICATION`).
- **Append-Only Audit Trail & Provenance:** Every `SESSION_CREATED`, `BULK_MARKED`, `RECORD_UPDATED`, `SESSION_UPDATED`, `SESSION_FINALIZED`, and `SESSION_DELETED` action records an immutable `AttendanceEvent` with `actorId`, `actorRole`, reason, and metadata; DTOs hydrate `createdByUser`, `updatedByUser`, `markedByUser`, `finalizedByUser`, and actor details.
- **Role-Specific Dashboards & Monthly Calendar:**
  - Teacher view (`GET /api/attendance/teacher/me`): assigned batches, pending/marked/finalized timetable tasks for a date, recent sessions.
  - Student view (`GET /api/attendance/student/me`): read-only personal stats, monthly `AttendanceCalendar`, batch breakdown, and history.
  - Parent view (`GET /api/attendance/parent/children`): linked-child switcher with per-child percentage, counts, calendar, and overview cards linked from `ParentPortalDashboard.jsx` and `ParentChildDetailsPage.jsx`.
- **Analytics, Multi-Filter Reports & Exports:** MongoDB aggregation pipeline (`AttendanceSession.aggregate(pipeline).option({ tenantId })`) computing overall counts, batch summaries, student breakdown, low-attendance alerts, absence trends, and daily/weekly/monthly trends; filtered reports plus client-side CSV (`buildAttendanceCsvString`) and PDF 1.4 (`buildAttendancePdfBytes`) downloads.

---

## 3. Frontend–Backend Integration

- **Routes & Navigation:** `/dashboard/attendance` registered under `<ProtectedRoute>` in `client/src/App.jsx`, whitelisted in `client/src/constants/implementedRoutes.js`, and wired into role navigation in `client/src/constants/navigation.jsx`.
- **API Client:** `client/src/services/attendanceService.js` wraps all 14 `/api/attendance/*` routes using the shared Axios `api` client and normalizes query parameters via `cleanParams`.
- **Parent Portal Integration:** `ParentPortalDashboard.jsx` and `ParentChildDetailsPage.jsx` consume `attendanceSummary` and deep-link to `/dashboard/attendance`.
- **No Hardcoded Mocks:** All analytics panels (`AttendanceAnalyticsPanel.jsx`), reports (`AttendanceReportsPanel.jsx`), calendars (`AttendanceCalendar.jsx`), and role views (`AttendanceStudentParentView.jsx`) render live database-backed API payloads.

---

## 4. Database Schema & Indexes

- **`AttendanceSession` (`server/src/models/AttendanceSession.js`):**
  - Scoped by `tenantScope` plugin (`instituteId` immutable).
  - Normalized entity references to `Institute`, `Branch`, `Batch`, `AcademicSession`, `Timetable`, `Subject`, `Tutor`, `Student`, and `User`.
  - Indexes: `idx_att_session_unique` (partial unique on `archivedAt: null` over `instituteId`, `batchId`, `dateKey`, `timetableEntryId`), `idx_att_branch_date`, `idx_att_batch_date`, `idx_att_teacher_date`, `idx_att_student_date`.
- **`AttendanceEvent` (`server/src/models/AttendanceEvent.js`):**
  - Protected by `tenantScope` and `appendOnly` plugins (updates/deletes blocked).
  - Indexes: `idx_att_event_session_time`, `idx_att_event_batch_time`.

---

## 5. Multi-Tenant Isolation

- Every query and Mongoose aggregation passes `.byTenant(access.instituteId)` or `.option({ tenantId: access.instituteId })`.
- Client-supplied tenant/ownership identifiers (`instituteId`, `markedBy`, etc.) are rejected by strict Zod schemas on write bodies and ignored on query endpoints.
- Cross-tenant resource lookups return `404` without leaking existence or metadata.

---

## 6. Role-Based Access Control (RBAC)

- Defined in `server/src/authorization/permissions.js` (`ATTENDANCE.*`) and registered in `WRITE_PERMISSIONS` (`ATTENDANCE_CREATE`, `ATTENDANCE_UPDATE`, `ATTENDANCE_DELETE`) inside `server/src/authorization/accessContext.js`:
  - `INSTITUTE_ADMIN`: institute-wide create, read, update, delete, analytics, and reports across active branches.
  - `BRANCH_ADMIN`: create, read, update, delete, analytics, and reports restricted to granted branches (`batchScopeFilter(access)`), blocked on suspended/archived branches (`BRANCH_SUSPENDED` / `BRANCH_ARCHIVED`).
  - `TUTOR`: create, read, update, analytics, and `/teacher/me` strictly scoped to `assignedBatchIds` (`403 TUTOR_NOT_ASSIGNED_TO_BATCH` on unassigned same-branch batches/students; `404` on foreign branches; `403` on delete).
  - `STUDENT` & `PARENT`: read-only `ATTENDANCE_READ_OWN` only (`/student/me` and `/parent/children`); parent-child guardian link (`StudentGuardian` active link) validated on every parent request; `403` on all staff write/analytics/report endpoints; `404` on unlinked or foreign child probing.
  - `SUPER_ADMIN`: holds `0` institute attendance permissions (`403`).

---

## 7. UI/UX Quality

- Built consistently with DIKSHA's Tailwind component library (`Button`, `Card`, `PageTitle`, `Input`, `Select`, `Tabs`, `Modal`, `Alert`, `useToast`, `ProgressBar`, `EmptyState`, `Skeleton`).
- Role-aware layouts distinguish staff workspace tabs (`Sessions & Marking`, `Analytics & Insights`, `Reports & Export`) from teacher daily task workflows and student/parent read-only dashboard views with monthly calendars and summary KPI cards.

---

## 8. Test Coverage

- **Targeted Module 17 & Adjacent Suites:** `node server/scripts/run-tests.js attendance. branch.context parentPortal authorization timetable.api` — **203/203 passed** across **33 suites** (`0` failed, `0` skipped, `0` cancelled).
  - Unit (`tests/unit/attendance.calculations.test.js`): percentage math, unmarked exclusion, calendar derivation, strict Zod validators, CSV/PDF binary helpers.
  - Integration (`tests/integration/attendance.model.test.js`): unique session constraint, soft-archive slot reuse, `tenantScope` query/aggregate enforcement, `appendOnly` immutability.
  - API (`tests/api/attendance.api.test.js`): CRUD, optimistic locking (`409 CONCURRENT_MODIFICATION`), timetable/teacher validation, teacher/student/parent portals, aggregation analytics, filtered reports.
  - Security (`tests/security/attendance.security.test.js`): 401/no-store matrix, role boundaries (`403`), cross-tenant/cross-branch `404` isolation, branch status write gates, tutor assignment boundaries, parent/student anti-probing, mass-assignment rejection.
- **Full Repository Regression Run:** `npm --prefix server test` — **1889/1889 tests passed** across **391 suites** (`0` failed, `0` skipped, `0` cancelled, duration `450641.61ms`).

---

## 9. Performance Considerations

- Compound indexes support branch-date, batch-date, teacher-date, student-date, and append-only audit queries.
- `getAnalytics` uses a single server-side `$facet` aggregation pipeline scoped by `$match` with tenant enforcement instead of N+1 per-record queries.
- Catalog dropdowns and session queries use `.lean()` and targeted `.select()` projections.

---

## 10. Security Audit Results

- All 14 endpoints enforce `noStore` (`Cache-Control: no-store`), JWT `protect`, `resolveAccess`, and `requirePermission(...)`.
- During integration testing, resolved two scope bugs: replaced `branchScopeFilter(access)` with `batchScopeFilter(access)` on batch/session/student lookups and fixed analytics batch enrollment scoping for `academicSessionId`-filtered queries.
- Confirmed cross-branch student probes return `404` (avoiding branch existence oracle) while same-branch unassigned student/batch access by tutors returns `403 TUTOR_NOT_ASSIGNED_TO_BATCH`.

---

## 11. Technical Debt & Future Extensions

- Client production bundle emits standard Vite chunk-size advisory (`dist/assets/index-Cza05LpF.js` at `761.78 kB`) — route-based lazy code-splitting can be introduced in a future performance pass without impacting Module 17.
- Automated notification hooks for absences can attach cleanly to `AttendanceEvent` emission in later notification modules.

---

## 12. Clean Code Compliance

- Modular separation across calculations, Zod schemas, scope/validation helpers, service layer, HTTP controller, routes, pure export utils, API client, and focused React components.
- Zero `.ts` or `.tsx` files; `npm run lint` and `npm --prefix client run lint` both exited `0` with zero errors.

---

## 13. Documentation Verification

- Inline module documentation in routes, models, services, and client components.
- `docs/integration/MODULE_REGISTRY.md` updated for Module 17 (`MERGED` / `VERIFIED` on working baseline).
- Prerequisite gate `docs/audits/module-01-to-16-audit.md` verified prior to Module 17 completion.

---

## 14. Architecture Compliance

- `powershell -ExecutionPolicy Bypass -File ./tools/verify-diksha.ps1`: **PASS : 55**, **WARN : 1**, **FAIL : 0** (`364` `.js`, `154` `.jsx`, `0` `.ts`, `0` `.tsx`, no Next.js/PostgreSQL/Supabase/Prisma).
- `npm --prefix client run build`: **PASS** (`vite v5.4.21`, `298` modules transformed, `PWA v0.20.5` service worker `dist/sw.js` generated).

---

## 15. Final Approval Decision

> **PASS** — Module 17 (Attendance Management System) satisfies all functional, MERN-only, multi-tenant, RBAC, UI/export, security, and verification requirements (`1889/1889` backend tests passing across `391` suites, `0` lint errors, clean Vite PWA build, and `0` architecture failures).
