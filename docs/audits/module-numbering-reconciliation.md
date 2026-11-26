# DIKSHA — Module Numbering Reconciliation Report

**Date:** 2026-11-26  
**Scope:** Prerequisite Repair Phase (Modules 01–14)  
**Authoritative Registry:** [`docs/integration/MODULE_REGISTRY.md`](../integration/MODULE_REGISTRY.md)  
**Canonical Root:** `C:\Users\ASUS\OneDrive\Desktop\DIKSHA`

---

## 1. Purpose

This document reconciles the numbering mismatch between:
1. The **Module 15 Master Development Prompt** (`Prompt Modules 01–15`), and
2. The **DIKSHA Repository Module Registry** (`Repository Modules 00–14` in `docs/integration/MODULE_REGISTRY.md` and `docs/modules/module-*/`).

Existing repository module IDs, directory names, git branch history, and registry entries are **preserved unchanged**; this mapping establishes the single authoritative translation used across audits, prerequisite verification, and upcoming Module 15 planning.

---

## 2. Executive Summary of the Mismatch

- **Different counting baseline:** The repository begins at **Module 00** (Master Foundation & Project Constitution), which encompasses both Prompt Module 01 (Product Foundation) and Prompt Module 02 (System Architecture).
- **Early infrastructure split vs. feature prompt ordering:** Repository Modules `02–04` split database architecture, authentication, and MongoDB migration across three increments, while Repository Modules `06–08` delivered Branch Management, SaaS Subscriptions/Entitlements, and the Admin Dashboard before Student/Tutor/Academic modules.
- **User Management vs. Admin Parent Records:** Prompt Module 10 ("User Management") was never completed as an independent user-administration module; instead, repository `Module 10` implemented **Admin-side Parent & Guardian Management** (`Parent`, `StudentGuardian`, `ParentEvent`), leaving `user.service.js` without REST endpoints, RBAC permissions, or tenant-scoping guards.
- **Academic & People numbering shift:**
  - Repository **Module 09** = Student Management *(Prompt Module 13)*
  - Repository **Module 10** = Parent/Guardian Management *(prerequisite subset of Prompt Module 15)*
  - Repository **Module 11** = Tutor/Teacher Management *(Prompt Module 14)*
  - Repository **Module 12** = Batch/Class Management *(Prompt Module 12)*
  - Repository **Module 13** = Course & Subject Management *(Prompt Module 11 part A)*
  - Repository **Module 14** = Academic Session Management *(Prompt Module 11 part B)*

---

## 3. Master Mapping Table (Prompt Module 01–15 ↔ Repository Module 00–14)

| Prompt Module | Prompt Name | Repo Module ID(s) | Repo Registry Name (`MODULE_REGISTRY.md`) | Primary Docs Directory | Primary Code Locations | Notes & Stack Reconciliation |
|:---|:---|:---|:---|:---|:---|:---|
| **01** | Product Foundation | **Module 00** *(+ legacy note for Module 01)* | Master Foundation & Project Constitution *(Module 01 marked `UNKNOWN`)* | `docs/product/`, `docs/modules/module-00/` | Platform docs & standards | `docs/product/README.md` retains early conceptual mentions of `Vercel, Supabase`; superseded by canonical MERN stack in runtime code & Module 02/04/ADR docs. No `docs/modules/module-01/` folder exists. |
| **02** | System Architecture | **Module 00** | Master Foundation & Project Constitution | `docs/architecture/`, `docs/decisions/`, `docs/modules/module-00/` | Architecture specs & ADRs | Governed by MERN JS/JSX architecture (`AI_PROJECT_CONTEXT.md` §1a). |
| **03** | Project Setup & Dev Foundation | **Module 00**, **Module 04** | Master Foundation / MongoDB Foundation | `docs/modules/module-00/`, root configs | `package.json`, `server/`, `client/`, `eslint.config.js`, `tools/verify-diksha.ps1` | Client ESLint (`client/package.json`) omitted during setup and repaired in this phase. |
| **04** | Database Foundation | **Module 02**, **Module 04** | Database Architecture & Multi-Tenant Data Foundation; MongoDB Foundation | `docs/modules/module-02/`, `docs/database/` | `server/src/config/database.js`, `server/src/models/plugins/tenantScope.js`, `appendOnly.js`, `server/src/utils/schema/baseSchema.js` | Runtime is strictly MongoDB + Mongoose 8 (`tenantScope` plugin). Legacy SQL planning docs remain in `docs/database/` only as historical design notes. |
| **05** | Design System & UI Foundation | **Module 05** | Design System | `client/src/pages/DesignSystemPage.jsx`, UI kit | `client/src/components/{ui,forms,data-display,feedback,layout}`, `client/tailwind.config.js` | Built with custom Tailwind UI primitives, React Context, Axios, and inline SVG icons rather than external `shadcn/ui`, `zustand`, `@tanstack/react-query`, `react-hook-form`, `recharts`, `lucide-react`. |
| **06** | Authentication | **Module 03** | Authentication, Session & Identity Management | `docs/modules/module-03/` | `server/src/controllers/auth.controller.js`, `server/src/routes/{auth,account}.routes.js`, `server/src/middleware/auth.middleware.js` | HTTP-only cookie JWT, `bcryptjs`, password reset flow. |
| **07** | Role-Based Access Control | **Module 06** *(shared layer)* | Branch Management *(introduced `server/src/authorization/`)* | `docs/modules/module-06/AUTHORIZATION.md` | `server/src/authorization/{roles,permissions,accessContext}.js`, `server/src/middleware/access.middleware.js` | Canonical roles (`SUPER_ADMIN`, `INSTITUTE_ADMIN`, `BRANCH_ADMIN`, `TUTOR`, `STUDENT`, `PARENT`) & resource.action permission matrix. |
| **08** | Multi-Tenant Architecture | **Module 02**, **Module 04**, **Module 06** | Multi-Tenant Data Foundation; MongoDB Foundation; Branch Context | `docs/modules/module-02/`, `docs/modules/module-06/` | `tenantScope.js`, `access.middleware.js` (`resolveAccess`), `instituteAccess.middleware.js` | Institute ID always derived from verified JWT/AccessContext; branch scoping via `branchScopeFilter` / `BranchMember`. |
| **09** | Institute Onboarding | **Module 03**, **Module 04**, **Module 06**, **Module 07**, **Module 08** | Onboarding, Branches, SaaS Subscription Foundation, Admin Dashboard | `docs/modules/module-0{3,6,7,8}/` | `onboarding.service.js`, `institute.{controller,routes,service}.js`, `branch.*`, `subscription.*`, `dashboard.*` | Atomic `POST /api/auth/signup`, plans/entitlements/usage limits, branch CRUD, dashboard KPIs. |
| **10** | User Management | *(No dedicated Repo Module)* | Shared `User` & `Membership` primitives + `branchMember.service.js` | *(Documented piecemeal in Module 03 & 06)* | `server/src/models/{User,Membership}.js`, `server/src/services/user.service.js` | **Previously incomplete:** `user.service.js` lacked `findUserById`/`updateUser` `instituteId` filters and escaped regex, and no `/api/users` endpoints or admin UI existed. Repaired in Prerequisite Repair Phase. |
| **11** | Academic Structure | **Module 13**, **Module 14** | Course & Subject Management (**13**); Academic Session Management (**14**) | `docs/modules/module-13/`, `docs/modules/module-14/` | `Course.js`, `Subject.js`, `CourseSubject.js`, `AcademicSession.js`, `/api/{courses,subjects,academic-sessions}` | Split across two repository modules (`13` + `14`). |
| **12** | Batch Management | **Module 12** | Batch/Class Management | `docs/modules/module-12/` | `server/src/models/Batch.js`, `/api/batches`, `client/src/pages/batches/` | Integrates `Student` (Repo 09) and `Tutor`/`TutorBranchAssignment` (Repo 11). |
| **13** | Student Management | **Module 09** | Student Management | `docs/modules/module-09/` | `server/src/models/{Student,StudentEvent,Counter}.js`, `/api/students`, `client/src/pages/students/` | Includes admission numbers, status transitions, `students.max` plan metering, enrollment hooks. |
| **14** | Teacher Management | **Module 11** | Tutor/Teacher Management | `docs/modules/module-11/` | `server/src/models/{Tutor,TutorBranchAssignment,TutorEvent}.js`, `/api/tutors`, `client/src/pages/tutors/` | Includes `linkedUserId` foundation, branch assignments, `tutors.max` plan metering. |
| **15** *(Target)* | Parent Management & Parent Portal | **Module 10** *(partial backend admin records)* + **Module 15** *(upcoming portal & completion)* | Module 10 = Parent/Guardian Management *(Admin records)*; Module 15 = Parent Portal *(planned)* | `docs/modules/module-10/` | `Parent.js`, `StudentGuardian.js`, `ParentEvent.js`, `/api/parents`, `/api/students/:studentId/guardians`, `client/src/pages/parents/` | Repo Module 10 built admin-side parent & guardian records without `User` login linkage (`linkedUserId`) and had client UI bugs; Prerequisite Repair Phase closes Repo Module 10 + User Mgmt gaps before Module 15 begins. |

---

## 4. Repository Registry Index (Chronological View: Modules 00–14)

For quick lookup when working inside `docs/modules/module-*` or branch names:

- `Module 00` → Prompt `01 & 02` (Product & Architecture Foundation)
- `Module 01` → Unknown historical placeholder in `MODULE_REGISTRY.md` (no standalone artifacts; covered practically by `Module 00` / `02` / `03`)
- `Module 02` → Prompt `04 & 08` (Database & Multi-Tenant Architecture)
- `Module 03` → Prompt `06 & 09` (Authentication & Institute Onboarding)
- `Module 04` → Prompt `03 & 04` (MongoDB Foundation)
- `Module 05` → Prompt `05` (Design System)
- `Module 06` → Prompt `07, 08, 09` (Branch Management + RBAC Authorization)
- `Module 07` → Prompt `09` (SaaS Subscription Foundation & Plan Gating)
- `Module 08` → Prompt `09` (Admin Dashboard)
- `Module 09` → Prompt `13` (Student Management)
- `Module 10` → Foundation for Prompt `15` (Admin Parent & Guardian Management)
- `Module 11` → Prompt `14` (Tutor/Teacher Management)
- `Module 12` → Prompt `12` (Batch/Class Management)
- `Module 13` → Prompt `11` part A (Course & Subject Management)
- `Module 14` → Prompt `11` part B (Academic Session Management)

---

## 5. Rules Going Forward

1. **No Renaming:** Do not rename `docs/modules/module-00` through `docs/modules/module-14` or rewrite merged commit history.
2. **Scoped Module 15 Entry:** When Module 15 is authorized, it builds on **Repo Module 10** (`Parent`, `StudentGuardian`, `ParentEvent`) + **Repaired User Management & Parent Account Linkage** rather than creating duplicate parent/guardian schemas.
3. **Unbuilt Academic Domains:** Capabilities referenced by the broader Module 15 portal vision (Attendance, Assessments/Results, Assignments, Announcements/Notifications, Fee Payments) correspond to future post-14 modules and are tracked separately in [`docs/audits/future-module-dependency-map.md`](future-module-dependency-map.md).
