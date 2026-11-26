# DIKSHA — Modules 01–17 Mandatory Code & Architecture Audit (Pre-Module 18 Gate)

- **Audit Date:** 2026-11-27
- **Repository Baseline:** `main` (`148b312`) synced with `origin/main` (`0` ahead, `0` behind)
- **Tech Stack Verified:** React 18 + Vite 5 + Tailwind CSS + React Router + Axios (client PWA) | Node.js + Express 4 + Mongoose 8 + MongoDB + JWT + Zod (server) — strictly plain `.js` / `.jsx` (`364` `.js`, `154` `.jsx`, `0` `.ts` / `.tsx`)
- **Static & Architecture Gate (`./tools/verify-diksha.ps1`):** `PASS : 55`, `WARN : 1` (baseline secret heuristic advisories on `.env.example` & auth test fixtures), `FAIL : 0`
- **Build & Lint Gate:** `npm run lint` (`0` errors), `npm --prefix client run lint` (`0` errors), `npm --prefix client run build` (`vite v5.4.21`, `298` modules, `dist/sw.js` generated)
- **Automated Test Gate (`npm --prefix server test`):** **1,889/1,889 tests passed** across **391 suites** (`0` failed, `0` skipped, `0` cancelled)
- **Overall Gate Decision:** **PASS — Modules 01–17 verified complete, integrated, and architecture-compliant. Authorized to start Module 18 (Attendance Analytics & Insights).**

---

## 1. Summary Matrix (Modules 01–17)

| Module | Scope Verified | Status | Verification Evidence |
|---|---|---|---|
| 01 | Product Foundation | **PASS** | Product architecture docs, personas, and `ADR-002` MERN governance |
| 02 | System Architecture | **PASS** | `routes -> controllers -> services -> models`, `AppError`, CORS, `noStore`, Axios `api.js` |
| 03 | Project Setup | **PASS** | Root/client/server scripts, ESLint 9, Vite PWA, `ci.yml`, `mongodb-memory-server` test runner |
| 04 | Database Foundation | **PASS** | `tenantScope`, `appendOnly`, `baseSchema`, `Counter`, explicit indexes (`tenantScope.test.js`) |
| 05 | Design System | **PASS** | Tailwind component kit under `client/src/components/{ui,forms,data-display,feedback,layout}` |
| 06 | Authentication | **PASS** | HTTP-only JWT cookie auth, refresh flow, reset tokens, `AuthContext.jsx`, `auth.*.test.js` |
| 07 | Role-Based Access Control | **PASS** | `permissions.js`, `accessContext.js`, `decide()`, `branchScopeFilter`, `batchScopeFilter`, `authorization.test.js` |
| 08 | Multi-Tenant Architecture | **PASS** | Strict `instituteId` immutability, `.byTenant()` / `.option({ tenantId })`, cross-tenant `404` |
| 09 | Institute Onboarding | **PASS** | `Institute`, `Branch`, `Plan`, `Subscription`, entitlement gating |
| 10 | User Management | **PASS** | `/api/users`, member lifecycle, `student-link` / `student-unlink` (`user.api.test.js`) |
| 11 | Academic Structure | **PASS** | `Course`, `Subject`, `AcademicSession` CRUD + create/details/edit UI pages |
| 12 | Batch Management | **PASS** | `Batch` embedded student/tutor rosters, capacity checks, tutor contract enforcement |
| 13 | Student Management | **PASS** | `Student`, lifecycle enrollments, `StudentAccountPanel.jsx`, authorization matrix tests |
| 14 | Teacher Management | **PASS** | `Tutor`, `TutorBranchAssignment`, `account-link` / `account-unlink`, `TutorAccountLinkPanel.jsx` |
| 15 | Parent Management | **PASS** | `Parent`, `StudentGuardian`, linked-child authorization, `/api/parents/me` portal |
| 16 | Timetable Management | **PASS** | `Timetable` conflict detection (batch/teacher/room), role-scoped schedules, grid UI |
| 17 | Attendance Management | **PASS** | `AttendanceSession` + `AttendanceEvent`, 14 `/api/attendance` endpoints, calculations, portals, CSV/PDF exports |

> Details for Modules 01–16 were audited and repaired in [`docs/audits/module-01-to-16-audit.md`](./module-01-to-16-audit.md). All checks pass at `1889/1889` tests after Module 17 completion.

---

## 2. Deep-Dive Audit of Module 17 Readiness for Module 18 Analytics

1. **Actual Implementation & Frontend/Backend Integration:**
   - Backend mounted at `/api/attendance` (`server/src/routes/attendance.routes.js`) covering 14 endpoints across CRUD, bulk/single marking, `/teacher/me`, `/student/me`, `/parent/children`, `/batch/:batchId`, `/student/:studentId`, `/analytics`, and `/reports`.
   - Frontend `/dashboard/attendance` (`AttendancePage.jsx`) integrates marking table, KPI summary cards, monthly calendar, analytics tab (`AttendanceAnalyticsPanel.jsx`), reports tab (`AttendanceReportsPanel.jsx`), and read-only student/parent views (`AttendanceStudentParentView.jsx`) plus Parent Portal overview links.
2. **MongoDB Schema Integrity & Mongoose Validation:**
   - `AttendanceSession` (`attendance_sessions`) uses `tenantScope`, immutable `instituteId`/`branchId`/`batchId`/`timetableEntryId`, embedded bounded `records` (`<= 500`, duplicate `studentId` blocked in `pre('validate')`), and `idx_att_session_unique` partial unique index preventing duplicate active `(instituteId, batchId, dateKey, timetableEntryId)` sessions.
   - `AttendanceEvent` (`attendance_events`) uses `tenantScope` + `appendOnly` for immutable history.
3. **Authentication, RBAC & Multi-Tenant Isolation:**
   - Every route enforces `noStore`, `protect`, `resolveAccess`, and `requirePermission(...)`.
   - Write operations check `WRITE_PERMISSIONS` (`BRANCH_SUSPENDED` / `BRANCH_ARCHIVED`), non-institute-wide roles use `batchScopeFilter(access)`, tutors are confined to `assignedBatchIds` (`403 TUTOR_NOT_ASSIGNED_TO_BATCH` on unassigned branch resources, `404` on foreign branches), parents validate active `StudentGuardian` links, and students cannot probe sibling/other records.
4. **Attendance Data Integrity & Calculation Policy (Critical Verification):**
   - Verified single canonical calculation engine in `server/src/attendance/calculations.js`:
     - Statuses: `present`, `absent`, `late`, `leave`, `unmarked`.
     - **Unmarked exclusion rule:** `isMarkedStatus` counts only `[present, absent, late, leave]`; `unmarked` records are NEVER converted to `absent` and are NEVER added to denominator `markedCount`.
     - **Zero-denominator safety:** `calculatePercentage(attendedCount, markedCount)` returns `null` when `markedCount === 0`.
     - **Late policy:** `lateCountsAsPresent` defaults to `true` on `AttendanceSession` (`isAttendedStatus` counts `present` and — when enabled — `late`), configurable per session via `PATCH /api/attendance/sessions/:id`.
     - **Leave policy:** `leave` is tracked separately (`leaveCount`), included in `markedCount` (denominator), and NOT treated as `present` (`attendedCount`).
     - **Archived/soft-deleted exclusion:** Active queries filter `archivedAt: null`.
5. **Module 18 Scope Items Identified During Read-Only Audit (Non-Blocking for M01–17):**
   - `client/package.json` does not yet include `recharts` or `lucide-react` — Module 18 §1 & §8 mandate adding Recharts visualizations without modifying DIKSHA's core stack.
   - `AttendanceSession` indexes currently index `branchId`, `batchId`, `teacherId`, and `records.studentId` alongside `dateKey` / `attendanceDate`; Module 18 should add non-breaking compound analytics indexes for `academicSessionId` and `subjectId` (`{ instituteId: 1, academicSessionId: 1, archivedAt: 1, attendanceDate: -1 }`, `{ instituteId: 1, subjectId: 1, archivedAt: 1, attendanceDate: -1 }`).
   - Centralized timezone-aware "today" normalization (`Institute.settings.timezone` default `'Asia/Kolkata'` + `Branch.settings.timezone` override) and explicit future-date exclusion (`dateKey <= localTodayDateKey` when measuring completed conducted classes), week-over-week / month-over-month comparisons, subject & teacher completion analytics, configurable low-attendance threshold filters (`below`, `near`, `healthy`, `repeated_absences`), rule-based insight generation, and dedicated `/api/attendance-analytics/*` + frontend Recharts analytics dashboards will be delivered across Module 18 Sprints 01–10 without duplicating `AttendanceSession` records.

---

## 3. Gate Approval

- **Unresolved Critical Bugs in Modules 01–17:** `0`
- **All Prerequisites Verified & Passing:** **YES (`1889/1889` server tests, `0` lint errors, clean Vite PWA build, `55` PASS / `0` FAIL architecture audit)**
- **Decision:** **PASS — Module 18 development authorized cleanly from Sprint 02 onward.**
