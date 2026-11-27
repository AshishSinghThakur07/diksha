# DIKSHA — Modules 01–20 Mandatory Pre-Development Audit (Module 21 Gate)

- **Audit Date:** 2026-11-27
- **Repository Baseline Audited:** `main` (`617ec49`)
- **Tech Stack Verified:** React `^18.3.1` + Vite `^5.3.4` + Tailwind CSS `^3.4.6` + React Router `^6.24.1` + Axios `^1.7.2` + Lucide React `^1.81.0` + Recharts `^3.11.1` (`client/`) | Node.js + Express `^4.19.2` + Mongoose `^8.5.1` + MongoDB + JWT + Zod `^4.6.5` + Multer `^2.5.0` (`server/`)
- **Source Footprint (`./tools/verify-diksha.ps1`):** `425` `.js` + `199` `.jsx` (`624` total source files; `0` `.ts`/`.tsx`, `0` Next.js/SQL/Prisma/Supabase/Firebase)
- **Static Architecture Gate (`./tools/verify-diksha.ps1`):** `PASS : 55`, `WARN : 1` (expected `.env.example` / test fixture literals), `FAIL : 0`
- **ESLint Gate:** `npm run lint` (`0` errors) & `npm --prefix client run lint` (`0` errors)
- **Vite Production PWA Build:** `✓ 3101 modules transformed` (`dist/sw.js` & `dist/workbox-33a84d7e.js`)
- **Full Backend Regression Suite (`npm --prefix server test`):** **1,937/1,937 passing** across **412 suites** (`0` failed, `0` skipped, `0` cancelled)
- **Gate Decision:** **PASS — All Modules 01–20 verified implemented, tested, and compliant; authorized to implement Module 21 (File Management & Storage System).**

---

## Summary Verification Matrix (Modules 01–20)

| Module | Scope | Status | Verification Evidence |
|---|---|---|---|
| 01–04 | Product Foundation, System Architecture, Project Setup, Database Foundation | **PASS** | `app.js`, `database.js`, `tenantScope.js`, `appendOnly.js`, `baseSchema.js`, `error.middleware.js`, `AppError.js` |
| 05–08 | Design System, Authentication, RBAC, Multi-Tenancy | **PASS** | `permissions.js`, `roles.js`, `accessContext.js`, `auth.middleware.js`, `noStore.js`, cross-tenant `404` & `TenantScopeError` guards |
| 09–10 | Institute Onboarding & User Management | **PASS** | `Institute.js` (`branding.logoUrl`, `branding.faviconUrl`), `Branch.js`, `Plan`, `Subscription`, `User.js` (`profile.avatarUrl`) |
| 11–15 | Academic Structure, Batches, Students, Teachers, Parents | **PASS** | `Course`, `Subject`, `AcademicSession`, `Batch`, `Student`, `Tutor`, `TutorBranchAssignment`, `Parent`, `StudentGuardian`, `parentPortal.service.js` |
| 16–18 | Timetable, Attendance Management, Attendance Analytics | **PASS** | `Timetable`, `AttendanceSession`, `$facet` analytics, Recharts UI, CSV/PDF exports |
| 19 | Announcements Management System | **PASS** | `/api/announcements`, `Announcement`, `AnnouncementReceipt`, `AnnouncementAttachment`, scheduler (`19/19` suites pass) |
| 20 | Batch Community & Discussion System | **PASS** | 11 commits (`98ae8aa`..`617ec49`), `/api/communities`, `Community*` models, live membership, reactions, moderation (`14/14` suites pass) |

---

## Existing File Storage, Upload & Profile Asset Audit

Direct inspection across `server/src/`, `client/src/`, `.env.example`, and `server/.env.example` found:

1. **Duplicate Attachment Models (`AnnouncementAttachment` & `CommunityAttachment`):**
   - Module 19 introduced `server/src/services/announcementAttachments.service.js` using `multer.memoryStorage()`, `5 MB` max limit, allowed MIME-to-extension checks, magic-byte validation (`%PDF`, PNG, JPEG, RIFF/WEBP, plain-text/CSV), SHA-256 hashing, and `AnnouncementAttachment` MongoDB binary storage (with `cloudinaryPublicId` placeholder fields).
   - Module 20 reused `announcementAttachments.service.js` validation in `communityAttachments.service.js` storing binaries in `CommunityAttachment`.
   - **Finding for Module 21:** `cloudinary` SDK is not yet installed in `server/package.json`, `CLOUDINARY_*` variables are not yet documented in `.env.example` / `server/.env.example`, and neither collection tracks institute-wide quotas, soft-delete/restore lifecycles, orphan scans, or signed CDN uploads/delivery.
2. **Profile Images & Branding URLs (`User`, `Institute`, `Tutor`, `Parent`):**
   - `account.controller.js` (`PUT /api/account/profile`) accepts raw `avatarUrl` strings; `institute.controller.js` accepts raw `branding.logoUrl` / `branding.faviconUrl` strings inside `PUT /api/institutes/:id`.
   - `Tutor.js` and `Parent.js` intentionally store no embedded file bytes and link optionally via `linkedUserId` -> `User.profile.avatarUrl` (or optional managed avatar file reference in Module 21 without storing raw binary blobs on directory docs).
3. **Migration & Coexistence Constraint:**
   - Existing Module 19 and Module 20 routes (`POST /api/announcements/:id/attachments`, `POST /api/communities/:communityId/posts/:postId/attachments`) already have verified tests and must remain backward-compatible while sharing/wiring safely into the centralized Module 21 `File` infrastructure.

---

## Pre-Module 21 Gate Decision

All Modules 01–20 pass functional, integration, security, database integrity, error-handling, lint, and build checks with **0 defects requiring repair**. Module 21 is authorized to proceed into Sprint 01 architecture commit and Sprint 02 Cloudinary backend foundation.
