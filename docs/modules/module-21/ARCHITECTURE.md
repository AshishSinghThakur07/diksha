# Module 21 — File Management & Storage System: Architecture & Design

**Date:** 2026-11-27  
**Prerequisite Audit:** [`docs/audits/module-01-to-20-audit.md`](../../audits/module-01-to-20-audit.md) (**PASS**)  
**Stack:** Strict MERN (`MongoDB + Mongoose + Express + Node + React 18 + Vite 5 + Tailwind CSS + Axios + Zod + Multer + Cloudinary SDK v2`, `.js` / `.jsx` only)

---

## 1. Storage Architecture & Provider Strategy

1. **Primary Cloud Provider — Cloudinary SDK (`cloudinary`):**
   - Configured strictly on backend via `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` (never sent to React client; only short-lived signed upload payloads `{ timestamp, signature, folder, publicId, resourceType, apiKey, cloudName, uploadUrl }` returned to authorized callers).
   - Controlled Cloudinary asset path convention:
     `diksha/{instituteId}/{category}/{resourceScope}/{uniqueAssetId}`
   - Supports:
     - **Server-proxied multipart uploads** (`POST /api/files/upload`) validated via magic-byte inspection before streaming buffer to Cloudinary (or private MongoDB `binaryData` adapter cleanly when running without Cloudinary credentials in local/offline CI/test environments — transparently stamped `storageProvider: 'cloudinary' | 'mongodb'`).
     - **Direct signed upload workflow** (`POST /api/files/upload-signature` + `POST /api/files/complete-upload`) verifying RBAC, quota reservation, file category, size, and signature expiry (`<= 15 minutes`), preventing arbitrary client folder/publicId spoofing.
   - Supports authenticated delivery (`authenticated` / signed Cloudinary delivery URLs with short TTL) for restricted academic/admin files while allowing public CDN delivery ONLY for explicit `public_branding` institute assets (`logo` / `favicon`)!
2. **Error & State Integrity:**
   - Never deletes database history prematurely or returns success when Cloudinary remote deletion fails (`status: 'delete_failed'`, retryable via permanent delete / orphan reconciliation!).
   - Never executes quota increments without concurrency safety.

---

## 2. File Categories, Restrictions & Validation

Configurable category policy map (`server/src/storage/filePolicy.js`):

| Category | Allowed Formats | Max File Size | Access Modes |
|---|---|---|---|
| `study_material` | PDF, DOC, DOCX, XLS, XLSX, CSV, PPT, PPTX, TXT, PNG, JPG, JPEG, WEBP, ZIP (explicit) | 10 MB | Tenant + Batch/Resource scoped |
| `assignment` | PDF, DOC, DOCX, XLS, XLSX, PPT, PPTX, TXT, PNG, JPG, JPEG, WEBP, ZIP | 10 MB | Tenant + Submission/Batch scoped |
| `announcement` | PDF, DOC, DOCX, XLS, XLSX, CSV, TXT, PNG, JPG, JPEG, WEBP | 5 MB | Tenant + Announcement audience |
| `community` | PDF, DOC, DOCX, CSV, TXT, PNG, JPG, JPEG, WEBP | 5 MB | Tenant + Live Batch membership |
| `profile_avatar` | PNG, JPG, JPEG, WEBP | 2 MB | Owner / Self / Linked Staff |
| `institute_branding` | PNG, JPG, JPEG, WEBP | 2 MB | Owner / Branch Admin / Authenticated Institute read |
| `general_document` | PDF, DOC, DOCX, XLS, XLSX, CSV, PPT, PPTX, TXT, PNG, JPG, JPEG, WEBP | 10 MB | Staff/Owner scoped |

- Rejects dangerous executable/script extensions & MIME types (`.exe`, `.bat`, `.cmd`, `.sh`, `.js`, `.mjs`, `.html`, `.htm`, `.svg` XSS scripts, `.php`, `.ps1`, etc.).
- Validates magic-byte signatures for binary assets (`%PDF`, PNG, JPEG, RIFF/WEBP, OLE `.doc/.xls/.ppt`, OOXML/ZIP `PK\x03\x04` headers, NUL-byte free plain text/CSV).
- Sanitizes filenames (`path.basename`, strips path traversal `..` / control chars / special characters).

---

## 3. Database Architecture (`File` & `StorageQuota`)

1. **`File` (`files` collection — `tenantScope`):**
   - `instituteId` (ObjectId, immutable, required)
   - `branchId` (ObjectId, optional/branch-scoped)
   - `uploadedBy` (ObjectId `User`, immutable, required)
   - `originalName`, `storedName`, `extension`, `mimeType`, `sizeBytes`, `checksumSha256`
   - `category` (controlled enum above)
   - `storageProvider` (`'cloudinary' | 'mongodb'`)
   - `publicId`, `resourceType` (`'image' | 'raw' | 'video' | 'auto'`), `format`, `version`
   - `secureUrl` (never trust raw client value without server verification; sanitized / withheld from unauthorized callers), `deliveryType` (`'authenticated' | 'upload'`), `binaryData` (`Buffer, select: false` for unconfigured local/test fallback)
   - `resourceTypeRef` (`'Announcement' | 'CommunityPost' | 'Batch' | 'User' | 'Tutor' | 'Parent' | 'Institute' | 'StudyMaterial' | 'Assignment' | 'None'`)
   - `resourceId` (ObjectId / null)
   - `ownerType` (`'institute' | 'branch' | 'user' | 'tutor' | 'parent' | 'student'`), `ownerId`
   - `accessLevel` (`'private' | 'restricted' | 'institute' | 'public_branding'`)
   - `status` (`'pending' | 'active' | 'soft_deleted' | 'delete_failed' | 'deleted'`), `deletedAt`, `deletedBy`, `restoreExpiresAt`, `purgeError`, `replacedByFileId`
   - `clientRequestId` (optional deduplication key per `{ instituteId, uploadedBy, clientRequestId }`)
   - Indexes: `idx_file_inst_cat_status`, `idx_file_resource`, `idx_file_uploader`, `idx_file_public_id`, `idx_file_checksum`, `idx_file_idempotency`.

2. **`StorageQuota` (`storage_quotas` collection — `tenantScope`):**
   - `instituteId` (unique per tenant `idx_quota_inst_unique`)
   - `quotaBytes` (default configurable `100 * 1024 * 1024` = 100 MB, overridable via `Institute.settings.storageQuotaBytes` / `env`)
   - `usedBytes`, `softDeletedBytes`, `activeFileCount`, `softDeletedFileCount`, `categoryBytes` (Map/sub-doc of bytes per category)
   - **Concurrency-Safe Reservation:** Atomic single-document `StorageQuota.findOneAndUpdate({ instituteId, $expr: { $lte: [{ $add: ['$usedBytes', bytes] }, '$quotaBytes'] } }, { $inc: ... })` reserves quota BEFORE provider upload and rolls back safely on any error!

---

## 4. Permissions & Access Control (`server/src/authorization/permissions.js`)

New granular `FILE` permissions:
- `file.upload` (`INSTITUTE_ADMIN`, `BRANCH_ADMIN`, `TUTOR`, `STUDENT` — restricted categories)
- `file.read` (`INSTITUTE_ADMIN`, `BRANCH_ADMIN`, `TUTOR`, `STUDENT`, `PARENT` — scoped by resource/access rules)
- `file.manage` (`INSTITUTE_ADMIN`, `BRANCH_ADMIN`)
- `file.delete` (`INSTITUTE_ADMIN`, `BRANCH_ADMIN`, `TUTOR`, `STUDENT` — own/permitted resources)
- `file.view_usage` (`INSTITUTE_ADMIN`, `BRANCH_ADMIN`, `SUPER_ADMIN` platform-scoped)

Authorization rules enforced strictly in backend `fileAccess.service.js`:
- `STUDENT`: may read/download files in `study_material`, `assignment`, `announcement`, `community` only if shared with them / their enrolled batch / their own upload; can upload `assignment` submissions, `community` attachments (where enrolled), or own `profile_avatar`. Never lists/deletes institute-wide admin docs.
- `PARENT`: strictly read-only on `announcement` (matching audience), `community` (if parent opt-in enabled + child enrolled), or own `profile_avatar`; never uploads study materials/assignments or deletes institute files.
- `TUTOR`: upload/read/delete inside own files or assigned batches/branches (`study_material`, `assignment`, `announcement`, `community`, `profile_avatar`); cannot alter `institute_branding` or sibling teachers' private files.
- `BRANCH_ADMIN`: branch-scoped to `access.branchGrants` (`BRANCH_ACCESS_REQUIRED` if unassigned).
- `SUPER_ADMIN`: restricted to platform-level quota/usage audit if targeting institute via `X-Institute-Id`, never browses private student files freely.

---

## 5. REST API Surface (`/api/files`, `noStore` Enforced)

| Method & Route | Purpose |
|---|---|
| `GET /api/files/meta` | Supported categories, max size per category, allowed extensions |
| `GET /api/files/usage` | Institute total storage, category breakdown, soft-deleted bytes & remaining quota |
| `GET /api/files/orphans` | Detect unreferenced/orphaned or failed-deletion assets (`file.manage`) |
| `POST /api/files/orphans/cleanup` | Retry failed Cloudinary deletes / purge orphaned assets safely (`file.manage`) |
| `POST /api/files/upload` | Validated multipart upload -> quota reserve -> Cloudinary/provider store -> `File` record |
| `POST /api/files/upload-signature` | Signed direct upload authorization + temporary quota reservation (`pending` record + signed token) |
| `POST /api/files/complete-upload` | Finalize signed upload verifying checksum/provider asset metadata |
| `GET /api/files` | Searchable, category-filtered, paginated file listing |
| `GET /api/files/:id` | Single file metadata + resource summary + safe caller capabilities |
| `GET /api/files/:id/access` | Authorized delivery token/signed URL + expiry metadata |
| `GET /api/files/:id/preview` | Authorized preview stream/URL (PDF/images) or safe unsupported-preview notice |
| `GET /api/files/:id/download` | Authorized download with `Content-Disposition: attachment`, `X-Content-Type-Options: nosniff`, `Cache-Control: no-store` |
| `POST /api/files/:id/replace` | Atomic replacement upload (links new file before soft-retiring old asset safely) |
| `DELETE /api/files/:id` | Soft-delete (`status: 'soft_deleted'`) verifying no active resource blocks removal |
| `POST /api/files/:id/restore` | Restore soft-deleted file back to `active` cleanly |
| `DELETE /api/files/:id/permanent` | Permanent delete checking zero active refs + deleting Cloudinary asset before finalizing DB cleanup |
