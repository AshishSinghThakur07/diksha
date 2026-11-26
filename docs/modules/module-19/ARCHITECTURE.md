# Module 19 — Announcements Management System: Architecture & Design

**Date:** 2026-11-27  
**Prerequisite Audit:** [`docs/audits/module-01-to-18-audit.md`](../../audits/module-01-to-18-audit.md) (**PASS**)  
**Stack:** Strict MERN (`MongoDB + Mongoose + Express + Node + React + Vite + Tailwind + Axios + Zod`, `.js` / `.jsx` only)

---

## 1. Announcement Lifecycle State Machine

```
draft ──(publish immediately)──────────────────────────────► published ──(expiresAt <= now)──► expired
  │                                                               │
  └──(scheduledAt > now)──► scheduled ──(scheduler / due)─────────┤
                                │                                 │
                                └────────────(archive)────────────▼
                                                              archived (soft-archived via archivedAt)
```

- **Statuses:** `draft`, `scheduled`, `published`, `expired`, `archived`.
- **Idempotent Scheduled Publishing & Expiry (`server/src/jobs/announcementScheduler.js`):**
  - Uses atomic filtered `updateMany` / conditional transitions:
    1. Only `status === 'scheduled'`, `archivedAt === null`, `scheduledAt <= now`, and (`expiresAt === null || expiresAt > now`) transitions to `published` (re-running never publishes the same announcement twice).
    2. Only `status === 'published'`, `archivedAt === null`, `expiresAt !== null && expiresAt <= now` transitions to `expired`.
    3. Scheduled items whose `expiresAt <= now` transition directly to `expired`.
  - Executed lazily/safely on feed/list queries (throttled per-institute sweep) and via periodic server interval outside `NODE_ENV === 'test'` with graceful shutdown cleanup and error isolation.

---

## 2. Database Schema Decisions (`server/src/models/`)

1. **`Announcement` (`announcements` collection):**
   - Multi-tenant scoped via `tenantScope` plugin (`instituteId` immutable).
   - Fields: `title`, `description` (summary preview), `content` (structured plain/Markdown-safe sections or rich text string validated server-side), `category`, `priority` (`low | normal | high | urgent`), `audienceType` (`institute | roles | batches | academic_session | individual`), `targetRoles`, `targetBatchIds`, `targetUserIds`, `academicSessionId`, `branchId`, `isPinned`, `pinnedAt`, `requiresAcknowledgement`, `scheduledAt`, `publishedAt`, `expiresAt`, `expiredAt`, `archivedAt`, `archivedBy`, `attachments` (referenced metadata `{ attachmentId, originalName, mimeType, sizeBytes, uploadedAt }` — zero client-supplied public URLs), `createdBy`, `updatedBy`.
   - Modification History: `AnnouncementEvent` (`appendOnly` + `tenantScope`) records `CREATED`, `UPDATED`, `PUBLISHED`, `SCHEDULED`, `EXPIRED`, `ARCHIVED`, `DELETED`, `ATTACHMENT_ADDED`, `ATTACHMENT_REMOVED`.
2. **Scalable Read Receipts & Acknowledgements (`AnnouncementReceipt` — separate collection):**
   - Never embeds unbounded receipt arrays inside `Announcement`.
   - Unique compound index `idx_ann_receipt_unique` on `{ instituteId: 1, announcementId: 1, userId: 1 }` prevents duplicate receipts per user.
   - Tracks `status` (`viewed | acknowledged`), `readAt`, `acknowledgedAt` so viewing never silently counts as acknowledging.
3. **Private Binary Attachment Storage (`AnnouncementAttachment` — separate collection + optional Cloudinary adapter):**
   - Enforces file type allowlist (`.pdf`, `.png`, `.jpg`, `.jpeg`, `.webp`, `.txt`, `.csv`, `.doc`, `.docx`) + magic-byte checks for binary signatures + 5 MB max file limit.
   - Served exclusively through authenticated, tenant-scoped, audience-authorized `GET /api/announcements/:id/attachments/:attachmentId/download` with `Cache-Control: no-store`, `X-Content-Type-Options: nosniff`, and `Content-Disposition: attachment`.

---

## 3. Target Audience Resolution Rules

Every feed read evaluates server-derived `req.access` identity (`userId`, `instituteId`, `role`, `branchGrants`, linked `Tutor._id`, linked `Student._id`, linked `Parent` -> active `StudentGuardian` `studentIds`):

1. **`institute`:** Visible to all active non-platform users of the same `instituteId` (respecting `branchId` if announcement is scoped to one branch).
2. **`roles`:** Visible when caller's canonical role (`INSTITUTE_ADMIN`, `BRANCH_ADMIN`, `TUTOR`, `STUDENT`, `PARENT`) is included in `targetRoles`.
3. **`batches`:** Visible to `INSTITUTE_ADMIN`; `BRANCH_ADMIN` inside granted branches; `TUTOR` assigned to any target batch; `STUDENT` currently enrolled in any target batch (`Batch.students.studentId`); and `PARENT` having at least one active `StudentGuardian` child enrolled in any target batch. (If a student transfers/leaves a batch, live Batch lookup immediately grants new batch announcements and stops exposing unlinked batches.)
4. **`academic_session`:** Visible to `INSTITUTE_ADMIN`/`BRANCH_ADMIN` in branch scope, plus `TUTOR`/`STUDENT`/`PARENT` whose batches or timetable slots belong to `academicSessionId` (or students/tutors of that institute when the academic session is institute-wide and active).
5. **`individual`:** Target IDs validated on write strictly against active `User` documents within `access.instituteId`. Visible strictly to those targeted users (`userId in targetUserIds`) + Parents whose active `StudentGuardian` linked student's user account (`User.linkedStudentId`) is targeted when permitted — alongside creators/admins with management access.
6. **Priority Guard:** `priority === 'urgent'` updates UI emphasis and sort/highlight hints only; never grants permission bypasses or cross-tenant/cross-audience visibility.

---

## 4. Categories Configuration (`Institute.settings`)

- `Institute.settings.announcementCategories` defaults cleanly to `[ 'General Notice', 'Academic Update', 'Examination Notice', 'Holiday Notice', 'Fee Reminder', 'Event Announcement', 'Urgent Notice', 'Batch Update' ]` and can be customized per institute via `PUT /api/institutes/:id` without hardcoding rigid category locks.

---

## 5. Module 25 Notification Integration Boundary

- Every lifecycle publish/schedule trigger calls a clean, non-blocking dispatcher hook (`announcementHooks.service.js`: `onAnnouncementPublished`, `onAnnouncementAcknowledged`) emitting structured domain payloads (`instituteId`, `announcementId`, `audienceType`, `priority`, `requiresAcknowledgement`) so **Module 25 (Notifications)** can subscribe cleanly to push/email/in-app channels without building a duplicate notification engine in Module 19.
