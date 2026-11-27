# Module 25 — Notifications & Real-Time Alerts System: Architecture & Workflow

**Date:** 2026-11-28  
**Prerequisite Audit:** [`docs/audits/module-01-to-24-audit.md`](../../audits/module-01-to-24-audit.md) (**PASS**)  
**Stack:** Strict MERN (Express 4 + Mongoose 8 + Zod + React 18 + Vite 5 + React Hook Form + Zod + TanStack Query + Tailwind CSS, `.js` / `.jsx` only)

---

## 1. Domain Purpose & Overview

Module 25 delivers a centralized, multi-tenant notification engine and real-time alert center for DIKSHA. It connects the domain lifecycle events emitted across existing academic modules (Announcements, Study Materials, Assignments, Attendance) and delivers actionable in-app alerts, PWA Web Push notifications, and email notices to students, parents, tutors, and administrators.

---

## 2. Notification Lifecycle & Channel Architecture

- **Channels:**
  1. **`in_app`**: Primary channel. Stored in MongoDB `notifications` collection with unread/read states, bell badge counter, quick drawer preview, and dedicated Notification Center.
  2. **`push`**: Browser/PWA Web Push notifications via Service Worker (`diksha-sw-ext.js`) and W3C Push API.
  3. **`email`**: Pluggable transactional email dispatcher with safe logging fallback.

- **Notification Priorities:** `low` | `normal` | `urgent`.
- **Notification Categories:** `announcement` | `assignment` | `study_material` | `attendance` | `system`.
- **Delivery Rules:**
  - **Quiet Hours:** Non-urgent notifications suppressed or deferred during user-specified quiet hours.
  - **Deduplication:** Idempotent partial indexing and hash tracking prevents duplicate notices for identical domain transitions.
  - **Tenant & User Isolation:** Notifications are strictly scoped by `instituteId` via `tenantScope`, and queryable only by their `recipientUserId`.

---

## 3. Database Collections & Models (`tenantScope`)

1. **`Notification` (`notifications`):**
   - `instituteId` (ObjectId, ref: 'Institute', required)
   - `recipientUserId` (ObjectId, ref: 'User', required)
   - `senderUserId` (ObjectId, ref: 'User', optional)
   - `category` (enum: announcement, assignment, study_material, attendance, system)
   - `title` (String, max 200 chars)
   - `message` (String, max 2000 chars)
   - `priority` (enum: low, normal, urgent)
   - `link` (String, deep link)
   - `metadata` (Mixed, entity references e.g. `{ assignmentId, submissionId }`)
   - `channels` (Array of enum: in_app, push, email)
   - `read` (Boolean, default: false)
   - `readAt` (Date)
   - `archived` (Boolean, default: false)
   - `archivedAt` (Date)
   - `expiresAt` (Date, optional)
   - `clientRequestId` (String, optional idempotency key)

2. **`NotificationPreference` (`notification_preferences`):**
   - `instituteId` (ObjectId, required)
   - `userId` (ObjectId, required, unique compound `{ instituteId, userId }`)
   - `channels`: `{ inApp: Boolean, push: Boolean, email: Boolean }`
   - `categories`: `{ announcement: Boolean, assignment: Boolean, study_material: Boolean, attendance: Boolean, system: Boolean }`
   - `quietHours`: `{ enabled: Boolean, start: String, end: String, timezone: String }`

3. **`PushSubscription` (`push_subscriptions`):**
   - `instituteId` (ObjectId, required)
   - `userId` (ObjectId, required)
   - `endpoint` (String, required)
   - `keys`: `{ p256dh: String, auth: String }`
   - `userAgent` (String)

---

## 4. Domain Event Hooks Subscribed

- **`announcementHooks.service.js`:**
  - `onAnnouncementPublished` → fan out to target students, parents, tutors.
- **`studyMaterialHooks.service.js`:**
  - `onStudyMaterialPublished` → fan out to targeted batch students and parents.
- **`assignmentHooks.service.js`:**
  - `onAssignmentPublished` → fan out to targeted batch students and parents.
  - `onAssignmentSubmitted` → notify creating teacher.
  - `onAssignmentEvaluated` → notify student and linked parents.
  - `onAssignmentResubmissionRequested` → notify student and linked parents.

---

## 5. Security & Authorization

- **RBAC (`permissions.js`):**
  - `notification.read`: All authenticated roles (read own notifications, unread count).
  - `notification.manage`: All authenticated roles (mark read, archive, update preferences).
  - `notification.send`: Staff roles (`SUPER_ADMIN`, `INSTITUTE_ADMIN`, `BRANCH_ADMIN`, `TUTOR`) for broadcast/manual dispatch.
