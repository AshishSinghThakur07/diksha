# DIKSHA — Future Module Dependency Map (Post-Module 14)

**Date:** 2026-11-26  
**Scope:** Prerequisite Repair Phase Planning & Boundary Definition  
**Baseline:** Repository Modules `00–14` on `main` + Repaired User Management & Parent Account Integration

---

## 1. Purpose

This document distinguishes cleanly between:
1. **Prerequisite Repairs (Closed in Modules 01–14)** — foundational defects repaired before Module 15 begins,
2. **Future Planned Domain Modules (Modules 16+)** — capabilities requested by the full Parent Portal vision (`Attendance`, `Assessments & Results`, `Assignments`, `Fees & Finance`, `Announcements`, `Notifications`, `Teacher Communication`) that do **not** yet exist in DIKSHA, and
3. **Module 15 Scoping Decision (Layer 1 Ready vs. Layer 2 Deferred Integration)** — preventing premature, mock, or duplicate implementations of unbuilt modules.

---

## 2. Classification Matrix

| Capability | Classification | Current Repository State | Roadmap Owner | Module 15 Impact |
|---|---|---|---|---|
| **User Account Provisioning (`User`, `/api/users`)** | **Prerequisite Repair (CLOSED)** | Implemented & tested (`/api/users`, strict RBAC, tenant isolation, admin UI `/dashboard/users`) | Prompt Module 10 / Repo Repair | **Unblocked** — Admins can provision/manage `parent` login accounts |
| **Parent ↔ User Account Linkage (`linkedUserId`)** | **Prerequisite Repair (CLOSED)** | Implemented & tested on `Parent` + `/api/parents/:id/account-link` & `account-unlink` + `ParentDetailsPage.jsx` | Repo Module 10 Repair | **Unblocked** — Authenticated `PARENT` users cleanly resolve linked `Parent` records via `resolveLinkedParentForUser` |
| **Guardian Relationships & UI (`StudentGuardian`)** | **Prerequisite Repair (CLOSED)** | Backend & frontend fixed (`ParentDetailsPage`, `StudentGuardiansPanel`, `/dashboard/parents` nav) | Repo Module 10 Repair | **Unblocked** — Multi-child family links work end-to-end |
| **Attendance Tracking (`Attendance`)** | **Planned Future Module** *(Not built)* | Flagged `comingSoon` in `client/src/constants/navigation.jsx` (`/dashboard/attendance`); zero models/APIs | **Module 16 — Attendance Management** *(planned)* | **Blocked for live data (Layer 2)** — Parent Portal must NOT create an ad-hoc Attendance schema; consume read contract once Module 16 lands |
| **Assessments, Exams & Results (`Assessment`)** | **Planned Future Module** *(Not built)* | Flagged `comingSoon` in `navigation.jsx` (`/dashboard/assessments`); listed in `docs/product/README.md` | **Module 17 — Assessments & Results** *(planned)* | **Blocked for live data (Layer 2)** — Parent Portal must NOT duplicate grading/exam engines |
| **Assignments & Homework (`Assignment`)** | **Planned Future Module** *(Not built)* | Listed in `docs/product/README.md` future roadmap; zero models/APIs | **Module 18 — Assignments & Study Material** *(planned)* | **Blocked for live data (Layer 2)** — Defer until Assignment module defines `Assignment` & `Submission` models |
| **Fee Management & Payments (`Fees`)** | **Planned Future Module** *(Not built)* | Flagged `comingSoon` in `navigation.jsx` (`/dashboard/fees`) | **Module 19 — Fee Management** *(planned)* | **Blocked for live data (Layer 2)** — Keep parent billing views disabled (`comingSoon`) |
| **Announcements & Real-Time Notifications** | **Planned Future Module** *(Not built)* | Listed in `docs/product/README.md` ("Real-time Communication / Announcements"); zero notification models/queues | **Module 20 — Announcements & Notifications** *(planned)* | **Blocked for live feeds (Layer 2)** — No push/email/in-app notification engine exists yet (`nodemailer`/queues absent) |
| **Parent–Teacher Direct Communication** | **Planned Future Module** *(Not built)* | No messaging model, thread API, or teacher inbox exists | **Module 20+ — Communication Portal** *(planned)* | **Blocked for live messaging (Layer 2)** — May show read-only assigned Batch/Tutor directory metadata (safe tutor name/specialization, never private tutor PII) until Messaging module exists |

---

## 3. What Module 15 CAN Deliver Cleanly Immediately After Prerequisite Gate (Layer 1 — Parent Portal Foundation)

Using **only verified, existing Modules 00–14** (`User`, `Parent`, `StudentGuardian`, `Student`, `Batch`, `Branch`, `Course`, `AcademicSession`, `Tutor`):

1. **Parent Portal Authentication & Active Eligibility Enforcement:**
   - Parents sign in via existing Module 03 auth (`/api/auth/login`) using `User` accounts (`role: 'parent'`) linked cleanly to `Parent.linkedUserId`.
   - `resolveLinkedParentForUser` enforces: active `User` (`status: 'active'`) + linked `Parent` (`status: 'active'`, `archivedAt: null`) + same `instituteId`.
2. **Parent Portal Read-Only APIs (`/api/parent-portal/*` or `/api/parents/me/*`):**
   - `GET /api/parents/me`: Parent profile + self-service contact/language update (restricted to editable contact/language fields, respecting parent DTO rules & audit events).
   - `GET /api/parents/me/children`: Multi-child overview derived strictly from active `StudentGuardian` links (`linkedParent._id` -> active `Student` + `Branch`), denying cross-tenant or unlinked student IDs with `404`.
   - `GET /api/parents/me/children/:studentId`: Scoped child academic overview summarizing live data from existing `Student` and `Batch` (schedule days/time slots, batch name/code, assigned tutors' public display name/specialization) + current `AcademicSession` info.
3. **Parent Dashboard & Child Switcher UI (`/dashboard` when `role === 'parent'`):**
   - Replaces `<RolePlaceholder />` for `PARENT` with a responsive multi-child Parent Portal dashboard, parent contact profile editor, and explicit "Coming Soon" status cards for Attendance, Assessments/Reports, Assignments, and Fees (matching `navigation.jsx` `comingSoon` flags transparently with zero fake mock numbers).

---

## 4. Integration Contracts Required From Future Modules (For Module 15 Layer 2)

When future modules are implemented, they should expose tenant- and guardian-scoped **read projections** keyed by `(instituteId, studentId)` rather than asking Parent Portal routes to query internal collections directly:

1. **Attendance Contract (`attendance.read_for_student(access, studentId, dateRange)`):**
   - Future Module 16 validates student existence/tenant scope, accepts verified `guardianStudentIds`, and returns `{ summary: { present, absent, late, percentage }, recentRecords }`.
2. **Assessment Contract (`assessment.read_results_for_student(access, studentId)`):**
   - Future Module 17 returns published exam scores/remarks (draft/unpublished marks must never leak to parent callers).
3. **Assignment Contract (`assignment.read_for_student(access, studentId)`):**
   - Future Module 18 returns pending/submitted/graded homework scoped to student's enrolled `Batch`es.
4. **Notification / Announcement Contract (`communication.list_for_parent(access, parentId, studentIds)`):**
   - Future Module 20 filters institute/branch/batch broadcasts eligible for parent visibility and handles unread tracking cleanly.

---

## 5. Strict Non-Duplication Rule

Until Modules 16–20 are formally developed and merged into `main`:
- Module 15 **MUST NOT** invent stub `Attendance`, `Exam`, `Result`, `Assignment`, `Fee`, or `Message` Mongoose collections inside parent services.
- Module 15 **MUST NOT** return hardcoded or randomized sample percentages/marks/fees in API responses or dashboard widgets.
- Unbuilt domain links remain visibly marked as upcoming (`comingSoon: true`) until backed by genuine domain APIs.
