# Module 19 — Announcements Management System: Architecture Audit Report

**Audit Date:** 2026-11-27  
**Baseline Audited:** `main` (`962df50`, Sprints 01–10 implemented and verified)  
**Prerequisite Audit:** [`docs/audits/module-01-to-18-audit.md`](./module-01-to-18-audit.md) (**PASS** across Modules 01–18)  
**Final Decision:** **PASS — MODULE 19 COMPLETE, VERIFIED & INTEGRATED ON `main`**

---

## 1. Prerequisite Modules 01–18 Audit Gate

- All Modules 01–18 were audited read-only before starting Module 19 in [`docs/audits/module-01-to-18-audit.md`](./module-01-to-18-audit.md).
- Gate baseline prior to Module 19: `1,904/1,904` backend tests passing across `396` suites, `0` lint errors, clean Vite PWA build, and `verify-diksha.ps1` `55` PASS / `0` FAIL.
- Verified Module 18 work was organized into 10 clean sprint commits (`fed9ce5`..`caa8970`) before Module 19 Sprint 01 began.

---

## 2. Strict MERN Technology Stack Compliance

- Checked by `./tools/verify-diksha.ps1`:
  - `JavaScript (.js)`: **398** files | `JSX (.jsx)`: **180** files (`578` total source files)
  - `TypeScript (.ts)` / `TSX (.tsx)`: **0** files | `tsconfig.json`: absent
  - Next.js / App Router / Server Actions: **0** detections
  - PostgreSQL / Supabase / Prisma / SQL migrations: **0** detections
- Core approved dependencies confirmed: `react`, `react-dom`, `vite`, `react-router-dom`, `axios`, `zod`, `lucide-react`, `express`, `mongoose`, `multer` (server private memory uploads), and MongoDB.

---

## 3. Git Sprint & Commit Verification (`>= 10` Meaningful Commits)

Module 19 was delivered incrementally across 10 sprint commits (each test-verified prior to commit) plus the final verification/audit commit:

| Commit | Sprint | Scope |
|---|---|---|
| `0fbb488` | Sprint 01 | Modules 01–18 audit (`module-01-to-18-audit.md`) & Module 19 Architecture design (`ARCHITECTURE.md`) |
| `ff45587` | Sprint 02 | Mongoose schemas (`Announcement`, `AnnouncementReceipt`, `AnnouncementEvent`, `AnnouncementAttachment`), `Institute` category defaults, `ANNOUNCEMENT_*` permissions & index tests |
| `79df6e4` | Sprint 03 | Strict Zod validators (`announcement.validator.js`), attachment validation (`announcementAttachments.service.js`), server/client `413`/`503` error handlers & unit tests |
| `a5ca535` | Sprint 04 | Audience resolver (`announcementAudience.service.js`), idempotent scheduler (`announcementScheduler.js`), lifecycle hook boundary (`announcementHooks.service.js`) & scheduler tests |
| `a806f92` | Sprint 05 | Core announcement service (`announcement.service.js`), controller, `/api/announcements` REST routes & E2E API test suite |
| `af7dbec` | Sprint 06 | Client presentation helpers, API service (`announcementService.js`), `AnnouncementForm`, `AudienceSelector`, `AttachmentUploader`, `AnnouncementBadges`, `AnnouncementFilters` & unit tests |
| `fb98b34` | Sprint 07 | `AnnouncementFeed`, `AnnouncementCard`, `AnnouncementDetailsModal`, `ReadReceiptIndicator`, `AcknowledgementButton` |
| `88ab82a` | Sprint 08 | `AnnouncementAnalyticsPanel`, `AnnouncementEmptyState`, `AnnouncementErrorState`, `AnnouncementLoadingSkeleton`, barrel `index.js`, `AnnouncementsPage.jsx` |
| `b521e63` | Sprint 09 | `/dashboard/announcements` route (`App.jsx`), `implementedRoutes.js`, 5-role sidebar navigation (`navigation.jsx`), active Parent Portal status (`parentPortal.service.js`, `ParentPortalDashboard.jsx`) |
| `962df50` | Sprint 10 | Security matrix (`announcement.security.test.js`), error-handling unit coverage (`announcement.error-handling.test.js`), & un-assigned `BRANCH_ADMIN` security guard |

---

## 4. Architecture & Layer Separation

- **Backend layered structure:** `server/src/routes/announcement.routes.js` → `announcement.controller.js` → `announcement.service.js` + `announcementAudience.service.js` + `announcementAttachments.service.js` + `announcementHooks.service.js` → Mongoose models + `announcementScheduler.js`.
- **Frontend modular structure:** `client/src/pages/announcements/AnnouncementsPage.jsx` + `client/src/components/announcements/*` → `client/src/services/announcementService.js` → `client/src/services/api.js` + `client/src/utils/announcementPresentation.js` + `client/src/utils/describeError.js`.
- Zero database queries in controllers; zero raw Mongoose access bypassing `.byTenant(access.instituteId)`.

---

## 5. Database Models, Indexes & Plugins

| Collection / Model | Key Plugins | Primary Indexes & Purpose |
|---|---|---|
| `Announcement` | `tenantScope`, `baseSchema` | Compound indexes on tenant/status/isPinned/publishedAt, scheduled jobs (`status + scheduledAt`), expiry sweep (`status + expiresAt`), target batches, and creator feed queries |
| `AnnouncementReceipt` | `tenantScope`, `baseSchema` | Unique compound index `idx_ann_receipt_unique` (`{ instituteId: 1, announcementId: 1, userId: 1 }`) preventing unbounded embedded arrays inside `Announcement` |
| `AnnouncementEvent` | `tenantScope`, `appendOnly`, `baseSchema` | Immutable audit events (`CREATED`, `UPDATED`, `PUBLISHED`, `SCHEDULED`, `EXPIRED`, `ARCHIVED`, `DELETED`, `ATTACHMENT_ADDED`, `ATTACHMENT_REMOVED`) |
| `AnnouncementAttachment` | `tenantScope`, `baseSchema` | Private binary storage (`data` Buffer, SHA-256 `checksumSha256`, sanitized filename, size, MIME metadata) |
| `Institute` | Existing plugins | Extended with configurable `settings.announcementCategories` (defaulting cleanly to 8 core coaching institute categories) |

---

## 6. Input Validation & Mass-Assignment Protection

- Strict Zod schemas in `server/src/validators/announcement.validator.js` (`createAnnouncementSchema`, `updateAnnouncementSchema`, `publishActionSchema`, `listAnnouncementsQuerySchema`):
  - `strictObject` rejects client-supplied tenant or ownership keys (`instituteId`, `createdBy`, `status`, `attachments`, etc.).
  - Enforces non-empty targeting lists per `audienceType` (`roles`, `batches`, `academic_session`, `individual`), future expiry checks against schedule dates, and bounded query limits (`limit <= 100`).

---

## 7. Comprehensive Error Handling Across All Layers

- **Backend Global Error Middleware (`server/src/middleware/error.middleware.js`):** Maps `MulterError` (`LIMIT_FILE_SIZE` → `413 FILE_TOO_LARGE`, unexpected uploads → `400 UPLOAD_VALIDATION_ERROR`), Mongoose/Zod validation failures, optimistic locking `409 CONCURRENT_MODIFICATION`, and `MongoServerSelectionError` → `503 DATABASE_UNAVAILABLE` without leaking stack traces in production JSON payloads.
- **Service & Hook Fault Isolation:** `announcementHooks.service.js` catches hook handler exceptions so Module 25 hook failures never abort publishing/scheduling/acknowledgement transitions; `announcementScheduler.js` catches and logs unexpected sweep failures safely.
- **Frontend Error Handling (`client/src/utils/describeError.js`, `AnnouncementsPage.jsx`, `AnnouncementErrorState.jsx`, `AnnouncementDetailsModal.jsx`, `AnnouncementAnalyticsPanel.jsx`):** Every API list, compose, partial attachment upload, download, mark-read, acknowledge, publish, archive, delete, and analytics fetch handles loading skeletons, empty states, field errors, conflict refreshes, and inline `Retry` actions cleanly.

---

## 8. Audience Targeting & Live Membership Isolation

- **Server-side validation (`validateTargetAudience` in `announcementAudience.service.js`):**
  - Verifies referenced branches, batches, academic sessions, and target users exist actively inside `access.instituteId`.
  - Teachers (`ROLES.TUTOR`) must have a linked non-archived `Tutor` profile, are blocked from `institute` broadcasts (`403 TEACHER_INSTITUTE_SCOPE_FORBIDDEN`), restricted to `STUDENT`/`PARENT` role targeting (`403 TEACHER_ROLE_TARGET_FORBIDDEN`), restricted strictly to assigned batches and students/parents inside assigned batches (`403 TUTOR_NOT_ASSIGNED_TO_BATCH` / `404`), and checked against `PRIVILEGED_AUDIENCE_FORBIDDEN`.
  - Administrators (`ROLES.BRANCH_ADMIN`) without assigned branch grants are denied announcement management/creation (`403 BRANCH_ACCESS_REQUIRED`), and single-branch admins default institute-scope broadcasts safely inside their branch rather than leaking across sibling branches.
- **Live Visibility (`resolveCallerVisibilityContext`, `buildFeedVisibilityFilter`):**
  - Queries live `Batch` enrollments and `StudentGuardian` active links on every feed/detail/download request so batch transfers or guardian unlinks take effect immediately.
  - `priority: 'urgent'` adjusts display emphasis cleanly without bypassing any permission or tenant filter.

---

## 9. Lifecycle Transitions, Optimistic Locking & Automated Scheduler

- Lifecycle statuses: `draft`, `scheduled`, `published`, `expired`, `archived`.
- Optimistic concurrency: `updateAnnouncement` compares millisecond precision `expectedUpdatedAt` timestamps (`409 CONCURRENT_MODIFICATION`).
- Pinning (`isPinned` / `pinnedAt`) preserves original `publishedAt`.
- Deletion retention: Draft deletes remove announcement, attachments, and receipts completely (`hard_deleted_draft`); published/scheduled/expired deletes soft-archive cleanly (`archived_by_retention`) retaining receipts and audit events.
- `server/src/jobs/announcementScheduler.js` executes atomic conditional updates (`reconcileAnnouncements` + `ensureFreshAnnouncements` per-institute throttle) and registers clean interval startup/shutdown in `server/src/server.js`.

---

## 10. Private Attachment Storage & Streaming Security

- Configured via `multer.memoryStorage()` (`5 MB` file size cap, max `10` attachments/announcement).
- Validates allowed extensions (`.pdf`, `.png`, `.jpg`, `.jpeg`, `.webp`, `.txt`, `.csv`, `.doc`, `.docx`), exact MIME mapping, and magic-byte header signatures (`%PDF`, PNG, JPEG, RIFF+WEBP, non-binary TXT/CSV).
- Binary retrieval unwraps BSON `Binary` cleanly to Node `Buffer` (`Buffer.isBuffer(raw) ? raw : Buffer.from(raw.buffer || raw)`) and streams downloads only after verifying announcement visibility/ownership, setting `X-Content-Type-Options: nosniff`, `Cache-Control: no-store`, and sanitized `Content-Disposition: attachment`.

---

## 11. Read Receipts, Acknowledgements & Analytics

- `markAsRead` performs atomic `$setOnInsert` upsert on `AnnouncementReceipt` (`viewed` status); subsequent `read` calls never downgrade an existing `acknowledged` receipt.
- `acknowledgeAnnouncement` requires `status === 'published'` (`400 ANNOUNCEMENT_NOT_PUBLISHED`), upgrades receipt to `acknowledged`, sets `acknowledgedAt`, and triggers `onAnnouncementAcknowledged`.
- `getReceiptsAndAnalytics` reconciles `resolveExpectedAudienceUsers` against `AnnouncementReceipt` records to report `totalRecipients`, `viewedCount`, `unreadCount`, `acknowledgedCount`, `pendingAcknowledgementCount`, `readRatePercentage`, `acknowledgementRatePercentage`, paginated receipts, unread user lists, and pending acknowledgement lists.

---

## 12. Backend REST API Inventory (`/api/announcements`)

All routes use `authenticate` + `noStore` (`Cache-Control: no-store`):

| Method & Path | Permission | Purpose |
|---|---|---|
| `GET /meta` | `ANNOUNCEMENT_READ` | Categories, enums, scoped branches, batches, sessions, selectable recipients |
| `GET /my-feed` | `ANNOUNCEMENT_READ` | Role/enrollment-resolved personalized feed with filter/unread pagination |
| `GET /unread-count` | `ANNOUNCEMENT_READ` | Live `unreadCount` and `pendingAcknowledgementCount` |
| `GET /` | `ANNOUNCEMENT_CREATE` | Staff management list filtered by branch/creator scope |
| `GET /scheduled` | `ANNOUNCEMENT_CREATE` | Scheduled announcement management queue |
| `POST /` | `ANNOUNCEMENT_CREATE` (+ `_PUBLISH` if publish/schedule) | Create draft, scheduled, or immediately published notice |
| `GET /:id` | `ANNOUNCEMENT_READ` | Notice detail (plus staff audit events when caller is manager) |
| `PATCH /:id` | `ANNOUNCEMENT_UPDATE` | Optimistically locked edit, pin/unpin, audience/date updates |
| `POST /:id/publish` | `ANNOUNCEMENT_PUBLISH` | Publish draft or move to/update scheduled queue |
| `POST /:id/archive` | `ANNOUNCEMENT_ARCHIVE` | Soft-archive announcement |
| `DELETE /:id` | `ANNOUNCEMENT_DELETE` | Hard-delete draft or retention-archive published/expired notice |
| `POST /:id/read` | `ANNOUNCEMENT_READ` | Idempotent view receipt |
| `POST /:id/acknowledge` | `ANNOUNCEMENT_READ` | Confirm acknowledgement receipt |
| `GET /:id/receipts` & `GET /:id/analytics` | `ANNOUNCEMENT_VIEW_RECEIPTS` | Paginated receipt stats, read/ack percentages & unread lists |
| `POST /:id/attachments` | `ANNOUNCEMENT_UPDATE` | Private multipart file upload |
| `GET /:id/attachments/:attachmentId/download` | `ANNOUNCEMENT_READ` | Authorized binary attachment download |
| `DELETE /:id/attachments/:attachmentId` | `ANNOUNCEMENT_UPDATE` | Remove attached file from non-archived announcement |

---

## 13. Module 25 Notification Hook Boundary

- `server/src/services/announcementHooks.service.js` exposes `registerAnnouncementHook('published' | 'scheduled' | 'acknowledged', handler)`.
- Avoids bundling paid third-party push/SMS/WhatsApp SDKs directly in Module 19 while delivering structured tenant/announcement payloads cleanly for Module 25 subscription.

---

## 14. Parent Portal & Cross-Module Integration

- `server/src/services/parentPortal.service.js`: Updated `FUTURE_MODULES_STATUS.announcements` to `{ available: true, status: 'active' }`.
- `client/src/pages/parents/ParentPortalDashboard.jsx`: Promoted Announcements from `Coming Soon` to an active header action link (`/dashboard/announcements`).
- Registered `/dashboard/announcements` in `client/src/App.jsx`, `client/src/constants/implementedRoutes.js`, and role sidebars (`owner`, `admin`, `teacher`, `student`, `parent`) in `client/src/constants/navigation.jsx`.

---

## 15. Frontend Components & Accessibility Compliance

- `client/src/components/announcements/*` + `client/src/pages/announcements/AnnouncementsPage.jsx`:
  - WAI-ARIA `Tabs` (`My Feed` with live unread badge, `Create / Edit`, `Manage All`, `Scheduled`, `Archived`), modal focus trap (`Modal.jsx`), Escape-closable `AnnouncementDetailsModal`, responsive stat summary cards, `AnnouncementFilters`, `AnnouncementForm`, `AudienceSelector`, `AttachmentUploader`, `AnnouncementAnalyticsPanel`, `ReadReceiptIndicator`, `AcknowledgementButton`, `AnnouncementLoadingSkeleton`, `AnnouncementEmptyState`, and `AnnouncementErrorState`.

---

## 16. Security Matrix Verification (`tests/security/announcement.security.test.js`)

- Anonymous callers receive `401` + `Cache-Control: no-store` on all endpoints.
- `super_admin`, `student`, `parent`, and un-assigned `adminNoBranch` receive `403` on staff create/update/publish/archive/delete/manage/receipts routes.
- Teacher (`tutorA1`) blocked from `institute` broadcasts (`403 TEACHER_INSTITUTE_SCOPE_FORBIDDEN`), privileged roles (`403 TEACHER_ROLE_TARGET_FORBIDDEN`), unassigned same-branch batches/students (`403 TUTOR_NOT_ASSIGNED_TO_BATCH`), cross-branch batches (`404`), and modifying another teacher's announcements (`403`), even when `priority: 'urgent'`.
- Cross-tenant (`ownerB`) and cross-branch (`adminA2`) probes return `404` across CRUD, analytics, and attachment endpoints; branch suspension/archival enforces `BRANCH_SUSPENDED` / `BRANCH_ARCHIVED`.
- Unenrolled students and unlinked guardians receive `404` on hidden notices and attachment downloads immediately upon unlink or batch removal.

---

## 17. Final Verification Run Output Summary

Executed post-final-edit in the Verification Sprint:

- **`npm run lint` (server & tests):** `0` errors
- **`npm --prefix client run lint`:** `0` errors
- **`npm --prefix client run build`:** `✓ 3079 modules transformed` in `20.11s`, `dist/sw.js` & `dist/workbox-33a84d7e.js` built (`1424.36 KiB` precache)
- **`powershell -ExecutionPolicy Bypass -File ./tools/verify-diksha.ps1`:** `PASS : 55`, `WARN : 1` (expected `.env.example` / auth test literal scan), `FAIL : 0`
- **Module 19 Focused Test Run (`node server/scripts/run-tests.js announcement.`):** **19/19 passing** across **8** suites (`0` failed, `0` skipped)
- **Full Server Regression Suite (`npm --prefix server test`):** **1,923/1,923 passing** across **404 suites** (`0` failed, `0` skipped, `0` cancelled, duration `569141.9667ms`)

---

## 18. Remaining Observations & Final Authorization

- Vite bundle size advisory on `dist/assets/index-DfKoR-mw.js` (`1,388.67 kB`, pre-existing Recharts + page routes bundle) can be optimized cleanly later with route-level `React.lazy()` code splitting without changing any API contracts.
- Optional direct Cloudinary remote deletion cleanup on draft hard-delete/attachment delete is isolated cleanly inside `announcementAttachments.service.js` if `CLOUDINARY_*` env credentials are enabled in production.
- **Final Authorization:** **PASS** — Module 19 (Announcements Management System) is complete, verified across unit, scheduler, API, client logic, security, full backend regression (`1,923/1,923`), lint, Vite PWA build, and architecture audits on `main`.
