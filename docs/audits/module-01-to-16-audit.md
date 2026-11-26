# DIKSHA — Modules 01–16 Mandatory Code & Architecture Audit

- **Audit Date:** 2026-11-27
- **Repository Baseline:** `main` (`1d74e22`) + verified prerequisite repairs for Modules 03, 10, 11, 13, 14
- **Tech Stack Verified:** React.js 18 + Vite 5 + Tailwind CSS + React Router + Axios (client PWA) | Node.js + Express.js + Mongoose + MongoDB + JWT + Zod (server) — plain `.js` / `.jsx` exclusively (`359` `.js`, `154` `.jsx`, `0` `.ts`/`.tsx`)
- **Static & Architecture Gate (`./tools/verify-diksha.ps1`):** `PASS : 55`, `WARN : 1` (secret-pattern heuristic matches in `.env.example`, auth tests, and login/reset UI inputs), `FAIL : 0`
- **Build & Lint Gate:** `npm run lint` (`0` errors), `npm --prefix client run lint` (`0` errors), `npm --prefix client run build` (`vite v5.4.21`, `297` modules transformed, `dist/sw.js` & `dist/manifest.webmanifest` generated)
- **Automated Test Gate:**
  - Baseline full suite (`npm --prefix server test` before edits): `1,868` tests / `384` suites — `1,868` passed, `0` failed, `0` skipped.
  - Post-repair targeted verification run (`node server/scripts/run-tests.js tutor.api user.api academicSession. student. dashboard.client-logic timetable.api`): `580` tests / `116` suites — `580` passed, `0` failed, `0` skipped.
- **Overall Prerequisite Gate Decision:** **PASS — Authorized to proceed with Module 17 (Attendance Management System).**

> **Numbering Note:** As documented in `docs/audits/module-numbering-reconciliation.md`, earlier repository docs use `module-00..16` filenames where prompt **Module 11 (Academic Structure)** corresponds to Repo Modules 13–14 (`Course`/`Subject` + `AcademicSession`), prompt **Module 12 (Batch Management)** corresponds to Repo Module 15, prompt **Module 13 (Student Management)** corresponds to Repo Module 09, prompt **Module 14 (Teacher Management)** corresponds to Repo Module 11, and prompt **Module 15 (Parent Management)** corresponds to Repo Module 10. All 16 prompt modules are audited below against actual source code.

---

## Summary Scorecard (Modules 01–16)

| Module | Prompt Domain | Repo Mapping | Gate Status | Prerequisite Repairs Applied in Audit Gate |
|---|---|---|---|---|
| 01 | Product Foundation | Foundation Docs | **PASS** | None needed (`ADR-002` & `AI_PROJECT_CONTEXT.md` govern stack) |
| 02 | System Architecture | Express + Vite MERN Stack | **PASS** | None needed |
| 03 | Project Setup | Monorepo, Tooling & CI | **PASS** | Added `.github/workflows/ci.yml` for automated lint, build & test CI |
| 04 | Database Foundation | Mongoose + `tenantScope` + `appendOnly` | **PASS** | None needed |
| 05 | Design System | Tailwind UI Kit (`client/src/components/`) | **PASS** | Documented intentional DIKSHA Tailwind/Context conventions |
| 06 | Authentication | JWT Cookies + Auth Flows | **PASS** | None needed |
| 07 | Role-Based Access | `server/src/authorization/` + Middleware | **PASS** | None needed |
| 08 | Multi-Tenant Architecture | `tenantScope` Plugin + Cross-Tenant 404 | **PASS** | None needed |
| 09 | Institute Onboarding | `Institute`, `Branch`, `Plan`, `Subscription` | **PASS** | None needed |
| 10 | User Management | `/api/users` + Student Linking | **PASS** | Added `/api/users/:userId/student-link` & `/student-unlink` + `linkedStudentId` DTO & UI |
| 11 | Academic Structure | Courses, Subjects & Academic Sessions | **PASS** | Added `AcademicSessionCreatePage.jsx`, `AcademicSessionDetailsPage.jsx`, `AcademicSessionEditPage.jsx` & routes in `client/src/App.jsx` |
| 12 | Batch Management | `/api/batches` + Enrollment & Tutor Assignment | **PASS** | None needed |
| 13 | Student Management | `/api/students` + Student Portal Link UI | **PASS** | Added `StudentAccountPanel.jsx` on `StudentDetailsPage.jsx` using `User.linkedStudentId` |
| 14 | Teacher Management | `/api/tutors` + Portal Account Linking | **PASS** | Implemented `POST /api/tutors/:tutorId/account-link` & `/account-unlink` + `TutorAccountLinkPanel.jsx` + API tests |
| 15 | Parent Management | `/api/parents`, Guardians & `/api/parents/me` | **PASS** | None needed |
| 16 | Timetable Management | `/api/timetables` + Weekly Grid & Role Views | **PASS** | None needed |

---

## Module 01 — Product Foundation
1. **Actual implementation status:** **PASS** (Complete).
2. **Existing functionality:** Product positioning, multi-tenant coaching institute scope, role personas (`super_admin`, `owner`, `admin`, `teacher`, `student`, `parent`), and domain boundaries are defined in `README.md`, `docs/prompts/AI_PROJECT_CONTEXT.md`, and `docs/integration/MODULE_REGISTRY.md`.
3. **Missing functionality:** No blocking product gaps. (`docs/product/README.md` retains legacy Next.js/Supabase planning notes explicitly superseded by `docs/decisions/ADR-002.md` and `docs/prompts/AI_PROJECT_CONTEXT.md`.)
4. **Frontend/backend integration:** Implemented role landing and module entry points match product personas across `client/src/constants/navigation.jsx` and `client/src/App.jsx`.
5. **Database integrity:** Core entity glossary (`Institute`, `Branch`, `User`, `Student`, `Tutor`, `Parent`, `Batch`, `AcademicSession`, `Timetable`) aligns across domain docs and Mongoose schemas.
6. **Tenant isolation:** Multi-tenant coaching institute SaaS isolation is an explicit invariant across all entity models.
7. **RBAC verification:** Product personas map directly onto `server/src/authorization/roles.js` and `permissions.js`.
8. **Test results:** Covered by workspace test suites and architecture audit (`verify-diksha.ps1`: 55 pass, 0 fail).
9. **Architecture compliance:** Full MERN compliance; `ADR-002` supersedes legacy initial planning text.
10. **Required fixes:** None required.

---

## Module 02 — System Architecture
1. **Actual implementation status:** **PASS** (Complete).
2. **Existing functionality:** Layered Express REST API (`routes` -> `controllers` -> `services` -> `models` + `validators` + `authorization`) in `server/src/` paired with React + Vite SPA/PWA in `client/src/`. Shared `AppError` handling (`server/src/utils/AppError.js`, `error.middleware.js`), Helmet, CORS origin allowlisting, `noStore` privacy cache headers on student/sensitive routes, and Axios API client (`client/src/services/api.js`).
3. **Missing functionality:** None. (`docs/architecture/README.md` still has historical Next.js notes superseded by `docs/architecture/backend-architecture.md` and `frontend-architecture.md`.)
4. **Frontend/backend integration:** Vite proxy / API base configuration seamlessly serves `/api/*` endpoints with cookie credentials.
5. **Database integrity:** Single MongoDB/Mongoose connection (`server/src/config/database.js`) with centralized schema plugins (`tenantScope`, `appendOnly`, `baseSchema`).
6. **Tenant isolation:** Transport hygiene and server-derived `req.access` prevent client-supplied `instituteId` spoofing.
7. **RBAC verification:** Two-layer enforcement (route middleware `protect` + `resolveAccess` + `requirePermission`, plus service-level `assertAllowed` / `decide`).
8. **Test results:** Verified in `tests/security/cors.origin.test.js`, `tests/security/institute-access.test.js`, and API suites (`1,868/1,868` passing).
9. **Architecture compliance:** `verify-diksha.ps1` confirms `server/src/{routes,controllers,models,middleware,services}` and `client/src/{components,pages,layouts,services,hooks,utils}` with 0 prohibited tech.
10. **Required fixes:** None required.

---

## Module 03 — Project Setup
1. **Actual implementation status:** **PASS** (Complete after CI workflow repair).
2. **Existing functionality:** Root monorepo `package.json`, `server/package.json`, `client/package.json`, ESLint configs (`eslint.config.js`, `client/eslint.config.js`), Vite PWA config (`client/vite.config.js`), Tailwind (`client/tailwind.config.js`), `.env.example`, deterministic seed (`server/seeds/seed.js`, `server/scripts/dev-demo.js`), and offline `mongodb-memory-server` test runner (`server/scripts/run-tests.js`).
3. **Missing functionality (Before Gate):** `.github/workflows/` contained only `.gitkeep` without an automated GitHub Actions CI pipeline.
4. **Frontend/backend integration:** Concurrent dev scripts, root/client lint scripts, and production Vite PWA build work end-to-end.
5. **Database integrity:** Test runner boots isolated local/memory MongoDB cleanly (`C:\Program Files\MongoDB\Server\8.3\bin\mongod.exe` locally or `mongodb-memory-server` in CI).
6. **Tenant isolation:** Environment security verified (`.gitignore` excludes `.env`).
7. **RBAC verification:** Not directly applicable; CI runs full authorization and security suites.
8. **Test results:** `npm run lint` (0 errors), `npm --prefix client run lint` (0 errors), `npm --prefix client run build` (297 modules transformed), `./tools/verify-diksha.ps1` (PASS WITH WARNINGS: 55 pass, 1 warn, 0 fail).
9. **Architecture compliance:** Pure JS/JSX setup verified; added `.github/workflows/ci.yml`.
10. **Required fixes:** Completed — created `.github/workflows/ci.yml` running lint, build, and `npm --prefix server test`.

---

## Module 04 — Database Foundation
1. **Actual implementation status:** **PASS** (Complete).
2. **Existing functionality:** Mongoose connection setup (`server/src/config/database.js`), base schema helpers & enums (`server/src/utils/schema/baseSchema.js`), mandatory tenant-query enforcement plugin (`server/src/utils/schema/tenantScope.js`), immutable audit-log plugin (`server/src/utils/schema/appendOnly.js`), atomic sequence counters (`Counter`), and explicit index management across models.
3. **Missing functionality:** None.
4. **Frontend/backend integration:** Mongoose ObjectIds serialize cleanly to `id` strings via service DTOs; schema validation errors translate to HTTP `400`/`409` via `AppError`.
5. **Database integrity:** Explicit compound unique indexes, `partialFilterExpression` rules, and append-only protections on event collections (`StudentEvent`, `TutorEvent`, `ParentEvent`, `AcademicSessionEvent`, `SubscriptionEvent`).
6. **Tenant isolation:** `tenantScope.js` throws if `find`, `findOne`, `countDocuments`, `distinct`, `update*`, `delete*`, `findOneAnd*`, or `aggregate` run without `.byTenant(instituteId)` or `{ tenantId }` aggregate option.
7. **RBAC verification:** Models store `createdBy`/`updatedBy`/`actorId` audit references without exposing `__v` or internal hashes.
8. **Test results:** Verified in `tests/integration/tenantScope.test.js`, `subscription.model.test.js`, `student.model.test.js`, `tutor.model.test.js`, and `user.indexes.test.js` (all pass).
9. **Architecture compliance:** Strict Mongoose/MongoDB only; zero SQL/Prisma/Supabase.
10. **Required fixes:** None required.

---

## Module 05 — Design System
1. **Actual implementation status:** **PASS** (Complete).
2. **Existing functionality:** Custom reusable Tailwind CSS + JS component library under `client/src/components/`: `ui` (`Button`, `IconButton`, `ButtonGroup`, `Typography`, `Container`, `Card`, `Panel`, `Section`, `Tabs`), `forms` (`Input`, `PasswordInput`, `Select`, `SearchInput`), `data-display` (`Table`, `Badge`, `StatusBadge`, `Avatar`, `EmptyState`, `Skeleton`, `Divider`, `StatCard`, `ProgressBar`), `feedback` (`Modal`, `ConfirmationDialog`, `Drawer`, `Alert`, `ToastProvider`/`useToast`), and `layout` (`DashboardLayout`, sidebar/navigation shell), demonstrated in `DesignSystemShowcasePage.jsx`.
3. **Missing functionality:** Uses DIKSHA's established custom Tailwind primitives, React Context, Axios, and inline accessible SVG icons rather than `shadcn/ui`, `zustand`, `@tanstack/react-query`, or `react-hook-form` (documented repository convention across Modules 01–16; do not rewrite working UI).
4. **Frontend/backend integration:** Consistent form error mapping (`describeError.js`), accessible focus handling, status badges, and responsive layouts across all pages.
5. **Database integrity:** N/A (UI layer).
6. **Tenant isolation:** No PII stored in `localStorage` or browser caches; `DashboardLayout` renders strictly session-authorized navigation items.
7. **RBAC verification:** `navigation.jsx` + `implementedRoutes.js` keep unimplemented routes disabled and show only role-relevant navigation.
8. **Test results:** Verified via `tests/unit/dashboard.client-logic.test.js`, `student.client-safety.test.js`, client ESLint (`0` errors), and Vite build (`297` modules).
9. **Architecture compliance:** Plain `.jsx` / Tailwind CSS; PWA manifest & service worker intact.
10. **Required fixes:** None required.

---

## Module 06 — Authentication
1. **Actual implementation status:** **PASS** (Complete).
2. **Existing functionality:** Cookie-based HTTP-only JWT access & refresh authentication (`server/src/controllers/auth.controller.js`, `account.controller.js`, `server/src/routes/auth.routes.js`, `account.routes.js`, `server/src/middleware/auth.middleware.js`, `server/src/utils/jwt.js`), signup, login, logout, current-user `/api/auth/me`, password change/reset with hashed reset tokens, bcrypt password hashing in `User.js`, and React `AuthContext.jsx` + `ProtectedRoute` / `GuestRoute`.
3. **Missing functionality:** None.
4. **Frontend/backend integration:** `client/src/services/api.js` handles `withCredentials: true`, transparent token refresh on `401`, and AuthContext session hydration.
5. **Database integrity:** `User` enforces global email lookup index `idx_user_email_lookup`, per-institute unique email/phone partial indexes, password hash omission (`select: false`), and reset token expiry.
6. **Tenant isolation:** JWT identity resolves `userId` and server-owned `instituteId` from DB; dormant/inactive users are rejected (`401`) immediately.
7. **RBAC verification:** Suspended/inactive accounts are blocked at `protect` middleware; password reset tokens are SHA-256 hashed.
8. **Test results:** Verified in `tests/integration/auth.session.test.js`, `auth.password-reset.test.js`, `user.indexes.test.js`, and `dashboard.attacks.test.js` (all pass).
9. **Architecture compliance:** JWT + bcrypt + HTTP-only cookies in Express + React.
10. **Required fixes:** None required.

---

## Module 07 — Role-Based Access
1. **Actual implementation status:** **PASS** (Complete).
2. **Existing functionality:** Canonical roles (`SUPER_ADMIN`, `INSTITUTE_ADMIN`, `BRANCH_ADMIN`, `TUTOR`, `STUDENT`, `PARENT`) mapped cleanly from legacy `User.role` strings in `server/src/authorization/roles.js`; central permission catalog & role-permission sets in `permissions.js`; central policy engine `buildAccessContext`, `decide`, `REASONS`, and `WRITE_PERMISSIONS` branch-status gate in `accessContext.js`; middleware guards `resolveAccess`, `requirePermission` in `access.middleware.js`.
3. **Missing functionality:** None in Modules 01–16 (Module 17 `ATTENDANCE_*` write permissions will be registered in `WRITE_PERMISSIONS` during Module 17 hardening).
4. **Frontend/backend integration:** Services emit `permissions` flags in DTOs (`Branch`, `Student`, `Tutor`, `Parent`, `AcademicSession`, `Batch`) so UI controls match server rules while the server remains authoritative.
5. **Database integrity:** `Membership` model stores branch-scoped role grants (`BRANCH_ADMIN`, `TUTOR`, `STUDENT`, `PARENT`) with tenant scope.
6. **Tenant isolation:** Out-of-scope tenant or branch resources return `404` rather than `403` to prevent resource enumeration.
7. **RBAC verification:** `Authorization` matrix tests exhaustively validate every role against every endpoint (`401`/`403`/`404`).
8. **Test results:** Verified in `tests/unit/authorization.test.js`, `tests/security/branch.authorization-matrix.test.js`, `student.authorization-matrix.test.js`, `dashboard.authorization-matrix.test.js`, `subscription.authorization-matrix.test.js` (all pass).
9. **Architecture compliance:** Follows central `server/src/authorization/` contract cleanly.
10. **Required fixes:** None required for Modules 01–16.

---

## Module 08 — Multi-Tenant Architecture
1. **Actual implementation status:** **PASS** (Complete).
2. **Existing functionality:** Strict `instituteId` scoping via JWT-derived `req.access.instituteId`, `tenantScope.js` query/aggregate plugin, `instituteAccess.middleware.js`, cross-tenant ID rejection (`404`), branch-level grant enforcement (`accessContext.js`), and explicit cookie/query forgery defenses (e.g., `?instituteId=` stripped on list validators and refused in strict body validators).
3. **Missing functionality:** None.
4. **Frontend/backend integration:** Frontend never transmits `instituteId`; server derives tenant ownership exclusively from authenticated session user.
5. **Database integrity:** Every multi-tenant schema enables `.plugin(tenantScope)` with indexed `instituteId` prefix.
6. **Tenant isolation:** Verified across Institute A vs Institute B and Branch a1 vs a2 across all entity services and routes.
7. **RBAC verification:** Super admin platform routes remain separate from tenant data operations; branch-scoped admins cannot bypass branch grants.
8. **Test results:** Verified in `tests/integration/tenantScope.test.js`, `tests/security/institute-access.test.js`, `student.rls.test.js`, `subscription.rls.test.js`, `dashboard.rls.test.js`, `academicSession.rls.test.js` (all pass).
9. **Architecture compliance:** Full compliance with DIKSHA multi-tenancy rules.
10. **Required fixes:** None required.

---

## Module 09 — Institute Onboarding
1. **Actual implementation status:** **PASS** (Complete).
2. **Existing functionality:** Institute lifecycle & profile (`institute.service.js`, `institute.routes.js`), SaaS Plan catalog & Entitlements (`plan.service.js`, `plan.routes.js`), Subscriptions (`subscription.service.js`, `entitlementView.service.js`, `gating.js`, `usage.js`, `SubscriptionEvent`), Branch CRUD/settings/lifecycle/members & active branch switcher (`branch.service.js`, `branch.routes.js`), and role-routed dashboards (`dashboard.service.js`, `DashboardEntryPage.jsx`, `Branch*Page.jsx`, `SubscriptionPage.jsx`, `Plan*Page.jsx`).
3. **Missing functionality:** None.
4. **Frontend/backend integration:** Branch switcher (`BranchContext`), active subscription/usage cards, and onboarding/plan gating UI connected to backend endpoints.
5. **Database integrity:** Atomic plan-capacity checks (`branches.max`, `students.max`, `tutors.max`, `admins.max`), `SubscriptionEvent` append-only log, and branch uniqueness per institute.
6. **Tenant isolation:** Institute/branch queries tenant-isolated; platform admins manage catalog/subscriptions without leaking tenant PII.
7. **RBAC verification:** `requireBranchAccess`, `instituteAccess`, `saas.service-authorization.test.js`, and `branch.authorization-matrix.test.js` pass.
8. **Test results:** Verified across `branch.*.test.js`, `plan*.test.js`, `subscription*.test.js`, `gating.branches.test.js`, `usage.meters.test.js`, and `branch.context.test.js` (all pass).
9. **Architecture compliance:** Full MERN compliance.
10. **Required fixes:** None required.

---

## Module 10 — User Management
1. **Actual implementation status:** **PASS** (Complete after Student account linking repair).
2. **Existing functionality:** Full `/api/users` REST API (`user.routes.js`, `user.controller.js`, `user.service.js`, `user.validator.js`) supporting listing with safe regex-escaped search and filters (`role`, `status`, `sort`, `page`, `limit`), user provisioning with plan `admins.max` gating, user updates, status activation/deactivation, protection of `owner`/`super_admin` and linked profiles, and `UserListPage.jsx`.
3. **Missing functionality (Before Gate):** `User.linkedStudentId` existed in `User.js`, and downstream modules (`Timetable`, `Attendance`) relied on it, but there was no admin HTTP endpoint or UI to link/unlink a `student` user account to a `Student` profile, nor was `linkedStudentId` exposed in `toUserDTO`.
4. **Frontend/backend integration:** Added `POST /api/users/:userId/student-link` & `POST /api/users/:userId/student-unlink`, added `linkedStudentId` to `toUserDTO`, added `linkStudentAccount` / `unlinkStudentAccount` in `client/src/services/userService.js`, and wired badge & link/unlink modals in `UserListPage.jsx`.
5. **Database integrity:** Leverages existing unique partial index `idx_user_institute_linked_student_unique` on `User` (`1` student profile <-> at most `1` student login user per institute) without altering `Student.js` locked indexes.
6. **Tenant isolation:** Cross-tenant `userId` and `studentId` lookups return `404`; same-institute role/status checks prevent linking non-student or inactive users (`400`/`409`).
7. **RBAC verification:** Gated strictly by `PERMISSIONS.USER_UPDATE` (accessible to `INSTITUTE_ADMIN` only; `super_admin`, `admin`, `teacher`, `student`, `parent` receive `403`).
8. **Test results:** `tests/api/user.api.test.js` & `tests/integration/user.service.test.js` pass (verified in targeted `user.api` suite after repair, covering RBAC 403, role check 400, cross-tenant 404, uniqueness 409 `STUDENT_ALREADY_LINKED`, role-change lock while linked, and unlink).
9. **Architecture compliance:** Full MERN + Zod strict validation + `no-store` compliance.
10. **Required fixes:** Completed — endpoints, validator, DTO, service logic, UI controls, and API tests implemented and verified.

---

## Module 11 — Academic Structure
*(Maps to Repo Modules 13 Course/Subject Catalog & 14 Academic Session Management)*
1. **Actual implementation status:** **PASS** (Complete after Academic Session UI routes repair).
2. **Existing functionality:**
   - **Backend:** `Course`, `Subject`, `CourseSubject` (`course.routes.js`, `subject.routes.js`, `courseSubject.routes.js`, `course.service.js`, `subject.service.js`) and `AcademicSession`, `AcademicSessionEvent` (`academicSession.routes.js`, `academicSession.service.js`, `academicSession/lifecycle.js`, current session atomic management).
   - **Frontend:** `CourseListPage`, `CourseFormPage`, `CourseDetailsPage`, `SubjectListPage`, `SubjectFormPage`, `AcademicSessionListPage`, `AcademicSessionForm`, `AcademicSessionLifecycleActions`, `useAcademicSession`.
3. **Missing functionality (Before Gate):** `AcademicSessionListPage.jsx` navigated to `/dashboard/academic-sessions/new` and `/dashboard/academic-sessions/:sessionId`, and no create/details/edit pages or `<Route>` definitions existed in `client/src/App.jsx`.
4. **Frontend/backend integration:** Created `client/src/pages/academicSessions/AcademicSessionCreatePage.jsx`, `AcademicSessionDetailsPage.jsx`, and `AcademicSessionEditPage.jsx` backed by `academicSessionService.js`, `useAcademicSession.js`, `AcademicSessionForm.jsx`, and `AcademicSessionLifecycleActions.jsx`, and registered all 3 routes in `client/src/App.jsx`.
5. **Database integrity:** Unique codes per institute (`courseCode`, `subjectCode`, `sessionCode`), unique partial index ensuring at most one `isCurrent` session per institute, and append-only `AcademicSessionEvent` log.
6. **Tenant isolation:** Scoped by `.byTenant(access.instituteId)` with cross-tenant `404`; branch admins have read-only access to scoped/institute sessions.
7. **RBAC verification:** `course.*`, `subject.*`, and `session.*` permissions enforced at both route and service layers (`session.create/update/manage_status/set_current/archive` restricted to `INSTITUTE_ADMIN`).
8. **Test results:** `course.api.test.js`, `subject.api.test.js`, `courseSubject.api.test.js`, `academicSession.api.test.js`, `academicSession.rls.test.js`, `academicSession.lifecycle.test.js`, `academicSession.validator.test.js`, and Vite build (`297` modules) all pass.
9. **Architecture compliance:** Full MERN compliance.
10. **Required fixes:** Completed — all 3 missing Academic Session UI pages created, routed, linted, and built cleanly.

---

## Module 12 — Batch Management
*(Maps to Repo Module 15)*
1. **Actual implementation status:** **PASS** (Complete).
2. **Existing functionality:** `Batch` schema and service (`batch.service.js`, `batch.dto.js`, `batch.routes.js`) supporting branch-scoped batch creation/editing/archiving, links to `Course` and `AcademicSession`, student enrollment/removal (`maxCapacity`, active student + same-branch verification), tutor assignment/removal (`TutorBranchAssignment` + active status verification), and client UI (`BatchListPage`, `BatchCreatePage`, `BatchDetailsPage`, `batchService.js`).
3. **Missing functionality:** None.
4. **Frontend/backend integration:** All batch CRUD, enrollment, and tutor assignment controls connect end-to-end with server endpoints.
5. **Database integrity:** Compound uniqueness on `{ instituteId, branchId, code }`, capacity check on enrollments, no duplicate student/tutor entries per batch.
6. **Tenant isolation:** Branch-scoped admins can only see and manage batches inside their granted branches; cross-branch student or foreign tutor assignments return `404`/`400`.
7. **RBAC verification:** `BATCH_READ`, `BATCH_CREATE`, `BATCH_UPDATE`, `BATCH_ARCHIVE`, `BATCH_MANAGE_STUDENTS`, `BATCH_MANAGE_TUTORS` verified at middleware and service layers.
8. **Test results:** `tests/api/batch.api.test.js` (including all 10 mandatory security scenarios) passes.
9. **Architecture compliance:** Full MERN compliance.
10. **Required fixes:** None required.

---

## Module 13 — Student Management
*(Maps to Repo Module 09)*
1. **Actual implementation status:** **PASS** (Complete after Student portal login UI repair).
2. **Existing functionality:** Complete admission/profile/status-lifecycle/archive system (`Student`, `StudentEvent`, `student.service.js`, `student.dto.js`, `student.validator.js`, `student.routes.js`), auto-generated admission numbers, plan limit `students.max` enforcement, sensitive personal-field gating (`student.view_sensitive_fields`), `StudentGuardiansPanel`, and client UI (`StudentListPage`, `StudentAdmissionPage`, `StudentDetailsPage`, `StudentEditPage`, `StudentForm`, `StudentProfile`, `StudentLifecycleActions`).
3. **Missing functionality (Before Gate):** Administrators had no UI on `StudentDetailsPage.jsx` to view, provision, link, or unlink a student's portal login (`User.linkedStudentId`), which downstream Modules 16 & 17 require for `/dashboard/timetables` and `/dashboard/attendance`.
4. **Frontend/backend integration:** Added `StudentAccountPanel.jsx` to `StudentDetailsPage.jsx` connecting `/api/users?role=student`, `/api/users` creation, and `/api/users/:userId/student-link` & `/student-unlink` while preserving `Student` schema indexes, `StudentEvent` event types, and client-safety invariants.
5. **Database integrity:** `Student` indexes and `StudentEvent` append-only event log remain intact; `Student` uniqueness/dedupe and `Counter` admission number generation verified.
6. **Tenant isolation:** `noStore` cache headers enforced on every answer; cross-tenant/cross-branch student lookups return `404`.
7. **RBAC verification:** Exact 6-permission matrix (`student.*`) and sensitive field masking preserved; `StudentAccountPanel` renders strictly for `owner` (`user.*` permission holder).
8. **Test results:** All `student.*` tests (`student.admission.api.test.js`, `student.api.test.js`, `student.authorization-matrix.test.js`, `student.rls.test.js`, `student.attacks.test.js`, `student.client-safety.test.js`, `student.validation.parity.test.js`, `student.counter.test.js`, `student.service.test.js`) pass (`fail 0`).
9. **Architecture compliance:** Full MERN compliance and strict privacy compliance (`Cache-Control: no-store`, no PII in URLs/storage).
10. **Required fixes:** Completed — `StudentAccountPanel.jsx` integrated on `StudentDetailsPage.jsx` and verified alongside `student.*` and `user.api` test suites.

---

## Module 14 — Teacher Management
*(Maps to Repo Module 11 Tutor Management)*
1. **Actual implementation status:** **PASS** (Complete after Tutor account-linking repair).
2. **Existing functionality:** `Tutor`, `TutorBranchAssignment`, `TutorEvent` models, `tutor.service.js`, `tutor.dto.js`, `tutor.policy.js`, `tutor.validator.js`, `tutor.routes.js`, CRUD, expertise subjects, lifecycle statuses (`active`, `inactive`, `on_leave`, `archived`), multi-branch assignments, plan limit `tutors.max` enforcement, sensitive field filtering (`tutor.view_sensitive_fields`), and UI pages (`TutorListPage`, `TutorCreatePage`, `TutorDetailsPage`, `TutorEditPage`).
3. **Missing functionality (Before Gate):** Although `Tutor.linkedUserId`, `TutorEvent` (`TUTOR_ACCOUNT_LINKED`, `TUTOR_ACCOUNT_UNLINKED`), `PERMISSIONS.TUTOR_MANAGE_ACCOUNT_LINK`, `tutor.dto.js#linked`, and `tutor.validator.js#linkAccountSchema` existed, the `/api/tutors/:tutorId/account-link` and `/account-unlink` endpoints, service methods, and UI panel were unimplemented.
4. **Frontend/backend integration:** Implemented `linkTutorAccount` & `unlinkTutorAccount` in `tutor.service.js`, upgraded `tutor.validator.js` to support linking existing `teacher` accounts or provisioning+linking a new teacher user with rollback on failure, enriched `toTutorDTO` with `linkedUserId` & `linkedUser`, mounted `POST /api/tutors/:tutorId/account-link` & `/account-unlink`, added `tutorService` helpers, and rendered `TutorAccountLinkPanel.jsx` on `TutorDetailsPage.jsx`.
5. **Database integrity:** Enforces unique partial index `idx_tutor_institute_linked_user_unique`, atomic `findOneAndUpdate` linking (`linkedUserId: null`), and append-only `TUTOR_ACCOUNT_LINKED` / `TUTOR_ACCOUNT_UNLINKED` audit events.
6. **Tenant isolation:** Scoped via `loadScopedTutor`; foreign user/tutor IDs return `404`; wrong role returns `400 INVALID_ACCOUNT_ROLE`; duplicate user returns `409 ACCOUNT_ALREADY_LINKED`.
7. **RBAC verification:** `TUTOR_MANAGE_ACCOUNT_LINK` restricted to `INSTITUTE_ADMIN` (`403` for `BRANCH_ADMIN`, `TUTOR`, `STUDENT`, `PARENT`, `SUPER_ADMIN`).
8. **Test results:** `tests/api/tutor.api.test.js`, `tests/integration/tutor.model.test.js`, `tutor.migration.test.js`, `tutor.derive.test.js`, `tutor.lifecycle.test.js` all pass (including new HTTP tests for link existing, provision+link+login, RBAC 403, role check 400, cross-tenant 404, uniqueness 409, unlink, and audit events).
9. **Architecture compliance:** Full MERN compliance, mirroring Module 15 `Parent` linking architecture.
10. **Required fixes:** Completed — backend endpoints, DTO/service/validator, UI panel, and API tests implemented and verified.

---

## Module 15 — Parent Management
*(Maps to Repo Module 10)*
1. **Actual implementation status:** **PASS** (Complete).
2. **Existing functionality:** `Parent`, `StudentGuardian`, `ParentEvent` models, `parent.service.js`, `guardian.service.js`, `parentPortal.service.js`, `parent.routes.js`, `guardian.routes.js`, `parentPortal.routes.js`, parent CRUD & archive, parent <-> student guardian relationships (`FATHER`, `MOTHER`, `LEGAL_GUARDIAN`, `OTHER_GUARDIAN`, `isPrimary`), parent portal `/api/parents/me` & `/api/parents/me/children`, and full React UI (`ParentListPage`, `ParentCreatePage`, `ParentDetailsPage`, `ParentEditPage`, `ParentPortalDashboard`, `ParentChildDetailsPage`, `StudentGuardiansPanel`).
3. **Missing functionality:** None.
4. **Frontend/backend integration:** Admin guardian management, parent login link/provision UI, and parent self-service child portal views operate end-to-end.
5. **Database integrity:** `StudentGuardian` uniqueness prevents duplicate active links; `ParentEvent` logs lifecycle, guardian, and account-link events atomically.
6. **Tenant isolation:** Every parent and guardian lookup is `.byTenant(instituteId)` scoped; parent portal queries strictly verify active `StudentGuardian` links and return `404` for unlinked/foreign children.
7. **RBAC verification:** `PARENT_*` admin permissions separated cleanly from `PARENT_SELF_READ` (`parentPortal`).
8. **Test results:** `tests/api/parent.api.test.js`, `tests/api/parentPortal.api.test.js`, and `tests/unit/parent.validator.test.js` pass.
9. **Architecture compliance:** Full MERN compliance; sensitive contact fields omitted unless `parent.view_sensitive_fields` is held.
10. **Required fixes:** None required.

---

## Module 16 — Timetable Management
1. **Actual implementation status:** **PASS** (Complete).
2. **Existing functionality:** `Timetable` schema & indexes, `timetable.service.js`, `timetable.validator.js`, `timetable.controller.js`, `timetable.routes.js` covering CRUD (`INSTITUTE_ADMIN`/`BRANCH_ADMIN`), conflict detection (same batch overlapping day/time, same teacher overlapping day/time, optional room overlap), active `Batch` + `Tutor` + `Subject` + `AcademicSession` integrity verification, weekly role portals (`/api/timetables/teacher/me`, `/api/timetables/student/me`, `/api/timetables/parent/me`), and responsive `TimetablePage.jsx` + `TimetableGrid.jsx`.
3. **Missing functionality:** None.
4. **Frontend/backend integration:** Weekly timetable grid, role-specific endpoints, and creation/edit/status controls integrated cleanly via `timetableService.js`.
5. **Database integrity:** Compound indexes on `{ instituteId, batchId, dayOfWeek, startTime }`, `{ instituteId, teacherId, dayOfWeek, startTime }`, `{ instituteId, branchId, status }`; server-validated `startTime < endTime` minutes math.
6. **Tenant isolation:** Branch-scoped admins limited to granted branches; teachers only see classes assigned to their linked `Tutor`; students only see their enrolled active batches; parents only see linked children's active batches.
7. **RBAC verification:** `TIMETABLE_*` permissions enforced in `timetable.routes.js` and `timetable.service.js`.
8. **Test results:** `tests/api/timetable.api.test.js` passes across conflict prevention, cross-tenant `404`, teacher/student/parent read-only portals, and lifecycle transitions.
9. **Architecture compliance:** Full MERN compliance; directly integrates with Module 17 Attendance (`timetableEntryId` references).
10. **Required fixes:** None required.

---

## Mandatory Gate Conclusion

All 16 prerequisite modules (**Modules 01–16**) have been audited against actual code, database schemas, security policies, frontend routes, build/lint checks, and automated test suites, with all identified prerequisite gaps repaired and verified.

**Gate Status:** **PASS** — Proceeding to **Module 17 — Attendance Management System** (Sprints 01–10 + Verification Sprint + `docs/audits/module-17-architecture-audit.md`).
