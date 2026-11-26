# Module 16 — Timetable Management: Architecture Audit Report

**Audit Date:** 2026-11-26  
**Baseline Audited:** `main` + Module 16 Timetable Management  
**Prerequisite Audit:** [`docs/audits/module-01-to-15-audit.md`](./module-01-to-15-audit.md) (**PASS**)  
**Final Decision:** **PASS — MODULE 16 COMPLETE & READY FOR MODULE 17**

---

## 1. Architecture & Stack Compliance

- **MERN Stack Only:** MongoDB + Mongoose 8, Express 4, Node.js, React 18, Vite 5, React Router 6, Axios, Tailwind CSS, JavaScript & JSX only (`0` `.ts`/`.tsx`, `0` Next.js, `0` Supabase/PostgreSQL/Prisma/SQL).
- **No Duplicate Domain Engines:** Integrates directly with existing `Institute`, `Branch`, `AcademicSession`, `Batch`, `Subject`, `Tutor`, `TutorBranchAssignment`, `Student`, `Parent`, and `StudentGuardian` models.

---

## 2. Database Schema & Indexes (`server/src/models/Timetable.js`)

- Tenant-scoped via `tenantScope` plugin (`instituteId` immutable).
- Anchored to `branchId` (derived from `Batch.branchId`), `batchId`, optional `academicSessionId`, optional `subjectId`, optional `teacherId`, `entryType` (`class | break | special`), `room`, `dayOfWeek` (`MONDAY`–`SUNDAY`), `startTime` / `endTime` (`HH:MM`), derived `startMinutes` / `endMinutes`, `description`, `status` (`active | inactive`).
- Indexes: `idx_timetable_batch_day`, `idx_timetable_teacher_day`, `idx_timetable_branch_day_status`.

---

## 3. API & Conflict Detection (`server/src/services/timetable.service.js`)

- `POST /api/timetables`, `GET /api/timetables`, `GET /api/timetables/:id`, `PATCH /api/timetables/:id`, `DELETE /api/timetables/:id`
- `GET /api/timetables/conflicts` — live overlap check
- `GET /api/timetables/batch/:batchId`, `GET /api/timetables/teacher/:teacherId`
- Role-scoped read endpoints: `GET /api/timetables/teacher/me`, `GET /api/timetables/student/me`, `GET /api/timetables/parent/children`
- **Backend Conflict Detection:** Enforces `startMinutes < existingEnd && endMinutes > existingStart` on active entries for:
  1. Batch double-booking (`BATCH_CONFLICT`)
  2. Teacher double-booking (`TEACHER_CONFLICT`)
  3. Classroom/room double-booking within the same branch (`ROOM_CONFLICT`)
  4. Invalid time ranges (`endTime <= startTime` -> `400`)

---

## 4. RBAC & Multi-Tenant Security

- `TIMETABLE` permissions (`timetable.create`, `timetable.read`, `timetable.update`, `timetable.delete` for `INSTITUTE_ADMIN` & `BRANCH_ADMIN`; `timetable.read_own` for `TUTOR`, `STUDENT`, `PARENT`).
- `BRANCH_ADMIN` restricted to granted branches via `branchScopeFilter(access)`; cross-tenant and out-of-scope IDs return `404`.
- `TUTOR`, `STUDENT`, and `PARENT` receive `403` on all write/delete endpoints.

---

## 5. Verification Results

- `cd server && node scripts/run-tests.js timetable.api authorization.test entitlements.view`: **115/115 passed** (`16` suites, `0` failed, `0` skipped)
- `cd server && node scripts/run-tests.js dashboard.client-logic student.client-safety`: **PASS**
- `npm run lint`: **0 errors, 0 warnings**
- `cd client && npm run lint`: **0 errors, 0 warnings**
- `cd client && npm run build`: **PASS**
- `tools/verify-diksha.ps1`: **PASS WITH WARNINGS** (`0` failures)

---

## 6. Final Decision

> **PASS** — Module 16 (Timetable Management) is complete, verified, and integrated on `main`. Module 17 is authorized to begin.
