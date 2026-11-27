# Module 21 — File Management & Storage System: Architecture Audit Report

**Audit Date:** 2026-11-27  
**Baseline Audited:** `main` (`c771264`, Sprints 01–10 complete)  
**Prerequisite Audit:** [`docs/audits/module-01-to-20-audit.md`](./module-01-to-20-audit.md) (**PASS** across Modules 01–20)  
**Final Decision:** **PASS — MODULE 21 COMPLETE, VERIFIED & INTEGRATED ON `main`**

---

## 1. Previous Modules 01–20 Audit Reference

- Audited read-only prior to Module 21 development in [`docs/audits/module-01-to-20-audit.md`](./module-01-to-20-audit.md).
- Baseline confirmed `1,937/1,937` tests passing across `412` suites, `0` ESLint errors, clean Vite PWA build (`3,101` modules), and `./tools/verify-diksha.ps1` `55` PASS / `0` FAIL.
- Backward-compatibility preserved for Module 19 (`Announcement`) and Module 20 (`CommunityPost`) attachment routes while enforcing active reference protection inside `assertNoActiveResourceReference`.

---

## 2. Module 21 Architecture Overview

- **Strict MERN Stack Only:** React `18.3.1` + Vite `5.4.21` + Tailwind CSS + Axios + Lucide React (client `.jsx`/`.js`) paired with Node.js + Express `4.19.2` + Mongoose `8.5.1` + MongoDB + Zod + Multer + Cloudinary SDK v2 (server `.js` only).
- Verified via `./tools/verify-diksha.ps1`:
  - `449` `.js` files + `205` `.jsx` files (`654` total JS/JSX files)
  - `0` `.ts` / `.tsx`, `0` Next.js / SQL / Prisma / Supabase / Firebase references
- Backend layers under `server/src/`:
  - Configuration & Storage Policy: `config/cloudinary.js`, `storage/filePolicy.js`
  - Models: `File` (`files`), `StorageQuota` (`storage_quotas`), plus `Institute` settings fields (`settings.storageQuotaBytes`, `settings.fileMaxUploadBytes`) and `PLATFORM_ONLY_SETTINGS` guard
  - Validators & Middleware: `validators/file.validator.js`, `middleware/fileUpload.middleware.js`
  - Services: `cloudinaryStorage.service.js`, `storageQuota.service.js`, `fileAccess.service.js`, `fileStorage.service.js`
  - Controller & Router: `controllers/file.controller.js`, `routes/file.routes.js` mounted at `/api/files` in `server/src/app.js` with `noStore`
- Frontend layers under `client/src/`:
  - API & Presentation Helpers: `services/fileService.js`, `utils/filePresentation.js`, `hooks/useFileUpload.js`
  - Components: `components/files/*` (`FileUploadZone`, `FileCard`, `FileManager`, `StorageUsageBanner`, `FilePreviewModal`, `index.js`)
  - Pages & Routes: `pages/files/FilesPage.jsx` at `/dashboard/files`, avatar upload integration in `pages/ProfilePage.jsx`, wired in `App.jsx`, `constants/implementedRoutes.js`, and `constants/navigation.jsx`

---

## 3. Database Models & Indexes

| Model | Collection | Plugins | Key Indexes & Safeguards |
|---|---|---|---|
| `File` | `files` | `tenantScope` | `idx_file_inst_cat_status`, `idx_file_inst_branch_status`, `idx_file_resource`, `idx_file_uploader`, `idx_file_public_id` (unique per tenant), `idx_file_checksum`, `idx_file_idempotency` (unique partial on `clientRequestId`), `idx_file_lifecycle_cleanup`; `binaryData` `select: false`; `toSafeJSON()` strips `binaryData` and non-public `secureUrl` |
| `StorageQuota` | `storage_quotas` | `tenantScope` | `idx_quota_inst_unique` (unique per tenant); atomic `$expr` reservation before upload/restore; category byte map + soft-deleted tracking |

---

## 4. Backend API Surface (`/api/files`, `noStore` Enforced)

| Method & Path | Permission / Access Rule | Purpose |
|---|---|---|
| `GET /api/files/meta` | `FILE_READ` | Supported categories, max sizes, allowed extensions |
| `GET /api/files/usage` | `FILE_VIEW_USAGE` | Institute usage breakdown, remaining quota, branch breakdown (`BRANCH_ADMIN`), cross-institute (`SUPER_ADMIN` via `X-Institute-Id`) |
| `POST /api/files/usage/reconcile` | `FILE_MANAGE` | Recalculate authoritative quota totals from `File` collection |
| `GET /api/files/orphans` | `FILE_MANAGE` | Detect `delete_failed`, expired `pending` tickets, and expired `soft_deleted` assets |
| `POST /api/files/orphans/cleanup` | `FILE_MANAGE` | Dry-run or execute cleanup / retry remote deletion safely |
| `POST /api/files/upload` | `FILE_UPLOAD` + `fileUploadMiddleware` | Validated multipart upload (magic-byte check -> quota reserve -> Cloudinary / MongoDB fallback -> `File`) |
| `POST /api/files/upload-signature` | `FILE_UPLOAD` | Signed direct Cloudinary upload parameters + temporary quota reservation (`pending`) |
| `POST /api/files/complete-upload` | `FILE_UPLOAD` | Finalize direct Cloudinary upload verifying ownership, expiry, `publicId`, and size ceiling |
| `GET /api/files` | `FILE_READ` | Role-scoped, searchable, category/status-filtered, paginated listing |
| `GET /api/files/:id` | `FILE_READ` | File metadata + uploader summary + caller `capabilities` |
| `GET /api/files/:id/access` | `FILE_READ` | Short-lived signed Cloudinary URL or authenticated internal delivery endpoints |
| `GET /api/files/:id/preview` | `FILE_READ` | Preview delivery (image/PDF inline or signed redirect; `400 PREVIEW_UNSUPPORTED` otherwise) |
| `GET /api/files/:id/download` | `FILE_READ` | Authorized download (`Content-Disposition: attachment`, `X-Content-Type-Options: nosniff`, `Cache-Control: no-store`, CSP sandbox) |
| `POST /api/files/:id/replace` | `FILE_UPLOAD` + ownership/scope | Atomic replacement preserving metadata & soft-retiring old file |
| `DELETE /api/files/:id` | `FILE_DELETE` + ownership/scope | Soft delete after `assertNoActiveResourceReference` check |
| `POST /api/files/:id/restore` | `FILE_MANAGE` + quota check | Restore soft-deleted asset if institute quota permits |
| `DELETE /api/files/:id/permanent` | `FILE_MANAGE` + active-ref guard | Remote Cloudinary purge (`status: 'delete_failed'` on failure) before finalizing DB cleanup |

---

## 5. Permissions, RBAC & Quota Safety

- Added 5 granular `FILE` permissions in `server/src/authorization/permissions.js`:
  - `file.upload`, `file.read`, `file.manage`, `file.delete`, `file.view_usage`.
- `SUPER_ADMIN` restricted to `file.view_usage` only (cannot browse private student/institute files).
- `BRANCH_ADMIN` scoped strictly to `access.branchGrants` (`Map` keys); unassigned admins receive `403 BRANCH_ACCESS_REQUIRED`.
- `Institute.settings.storageQuotaBytes` enforced as platform-only in `institute.controller.js`.
- Atomic conditional `findOneAndUpdate` with `$expr` prevents concurrent quota overruns under parallel upload bursts (`file.quota.test.js`).

---

## 6. Verification Results

- **Static Architecture Gate (`./tools/verify-diksha.ps1`):** `PASS : 55`, `WARN : 1` (expected `.env.example` / test fixture literals), `FAIL : 0`.
- **ESLint Gate:**
  - Server/tests (`npm run lint`): `0` errors, `0` warnings.
  - Client (`cd client && npm run lint -- --max-warnings 0`): `0` errors, `0` warnings.
- **Vite Production PWA Build (`cd client && npm run build`):** `✓ 3111 modules transformed`, generated `dist/sw.js` & `dist/workbox-33a84d7e.js`.
- **Full Backend Regression & Module 21 Test Suite (`node server/scripts/run-tests.js`):**
  - **1,964 / 1,964 tests passing** across **420 suites** (`0` failed, `0` cancelled, `0` skipped, duration `831050.637ms`).
  - Covers `cloudinary.storage.test.js` (3/3), `file.model.test.js` (3/3), `file.upload.test.js` (4/4), `file.security.test.js` (3/3), `file.retrieval.test.js` (2/2), `file.lifecycle.test.js` (3/3), `file.quota.test.js` (3/3), `file.edge.test.js` (6/6), `dashboard.client-logic.test.js` (37/37), and full prior module regression.

---

## 7. Git Commit History (`>= 10` Meaningful Commits)

1. `46b8788` — `feat(storage): audit and define file management architecture` (Sprint 01)
2. `d2d704e` — `feat(storage): integrate cloudinary backend service` (Sprint 02)
3. `ce8f402` — `feat(storage): implement mongoose file metadata model` (Sprint 03)
4. `3ab1c3f` — `feat(storage): implement secure file upload infrastructure` (Sprint 04)
5. `f43a591` — `feat(storage): enforce tenant isolation and file permissions` (Sprint 05)
6. `54e3307` — `feat(storage): implement secure file retrieval and delivery` (Sprint 06)
7. `db33d44` — `feat(storage): implement file lifecycle and deletion handling` (Sprint 07)
8. `ce1bc5b` — `feat(storage): implement institute storage quotas and tracking` (Sprint 08)
9. `ba70136` — `feat(storage): build React file manager UI, quota telemetry, and profile avatar upload` (Sprint 09)
10. `c771264` — `test(storage): add Sprint 10 edge case and multer limit hardening tests` (Sprint 10)
11. Final audit & module registry commit (`module-21-architecture-audit.md` + `MODULE_REGISTRY.md`).

---

## 8. Final Decision

> **PASS** — Module 21 (File Management & Storage System) passes all MERN compliance, multi-tenant isolation, RBAC, storage quota concurrency, error-handling, client build, ESLint, and automated verification (`1,964/1,964`) gates on `main`.
