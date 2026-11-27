# Module 25 — Notifications & Real-Time Alerts Management System: Architecture Audit Report

**Audit Date:** 2026-11-28  
**Baseline Audited:** `main` (`6dfc8cb`, Sprints 01–09 complete)  
**Prerequisite Audit:** [`docs/audits/module-24-architecture-audit.md`](./module-24-architecture-audit.md) (**PASS** across Modules 01–24)  
**Final Decision:** **PASS — MODULE 25 COMPLETE, VERIFIED & INTEGRATED ON `main`**

---

## 1. Prerequisite Modules 01–24 Audit Reference

- Verified in [`docs/audits/module-24-architecture-audit.md`](./module-24-architecture-audit.md) prior to Sprint 01 (`1,996/1,996` tests passing, 10 commits for Module 24).
- Extends the multi-tenant architecture to support unified, cross-channel notification dispatch without duplicating user, student, parent, or batch models.
- Deeply integrates with Module 19 (Announcements), Module 22 (Study Materials), and Module 24 (Assignments) through domain notification hooks (`notificationHooks.service.js`).
- Enforces institute tenant isolation, user privacy boundaries, quiet hours schedules, and role-based permissions (`NOTIFICATION_READ`, `NOTIFICATION_MANAGE`, `NOTIFICATION_SEND`).
- Zero architectural collisions with existing SaaS entitlements (`SAAS_PERMISSIONS` isolation verified in `entitlementView.service.js`).

---

## 2. Strict MERN Architecture Compliance

- Verified via source file inventory:
  - `JavaScript (.js)`: **525** files | `JSX (.jsx)`: **238** files (`763` source/test files; `0` `.ts`/`.tsx`).
  - `0` Next.js / SQL / Prisma / Supabase / Firebase detections.
- Frontend stack: React `18.3.1`, Vite `5.3.4`, React Router `6.24.1`, Axios `1.7.2`, Tailwind CSS `3.4.6`, Lucide React `1.81.0`, TanStack Query (`@tanstack/react-query`), Zustand (`zustand`), `vite-plugin-pwa` (`0.20.5`), React Hook Form, Zod.
- Backend stack: Node.js, Express, MongoDB, Mongoose 8 — native multi-tenant schema with compound indexes and TTL index for lifecycle expiry.
- PWA architecture: Single `dist/sw.js` generated via `vite-plugin-pwa`, push notification lifecycle handlers, single `client/public/manifest.json`, offline-friendly notification caching in IndexedDB / local state.

---

## 3. Backend Notification Engine & APIs (`/api/notifications/*`)

### Models
- `Notification` (`notifications`, `tenantScope`, indexes on `{ instituteId, recipientId, isRead, createdAt }`, TTL index on `expiresAt`, priority enum `['low', 'normal', 'urgent']`, channel array `['in_app', 'push', 'email']`, action link metadata).
- `NotificationPreference` (`notification_preferences`, `tenantScope`, unique `{ instituteId, userId }`, category/channel toggle matrix, quiet hours window `{ enabled, startHour, startMinute, endHour, endMinute, timezone }`).

### RBAC Permissions
- Added to `server/src/authorization/permissions.js`:
  - `NOTIFICATION_READ` (`notification.read`) — Granted to all authenticated roles (`SUPER_ADMIN`, `INSTITUTE_ADMIN`, `BRANCH_ADMIN`, `TUTOR`, `STUDENT`, `PARENT`).
  - `NOTIFICATION_MANAGE` (`notification.manage`) — Granted to all authenticated roles for managing own notifications and preferences.
  - `NOTIFICATION_SEND` (`notification.send`) — Granted to staff roles (`SUPER_ADMIN`, `INSTITUTE_ADMIN`, `BRANCH_ADMIN`, `TUTOR`).

### Notification Routes (`/api/notifications`)
- `GET /` — List actor's notifications with pagination, status filtering, and unread prioritizing.
- `GET /unread-count` — Fast count of unread notifications for navigation badge.
- `PATCH /:id/read` — Mark single notification as read with ownership validation.
- `PATCH /:id/archive` — Archive single notification with ownership validation.
- `POST /mark-all-read` — Mark all actor notifications as read in current tenant.
- `DELETE /:id` — Dismiss/delete single notification.
- `GET /preferences` — Fetch actor's notification preferences with tenant-aware defaults.
- `PUT /preferences` — Update channel/category toggles and quiet hours settings.
- `POST /push/subscribe` — Register or refresh Web Push subscription endpoint and keys.
- `POST /push/unsubscribe` — Unregister active Web Push subscription.
- `POST /send` — Send direct notification or broadcast (requires `NOTIFICATION_SEND`).

### Services & Channel Adapters
- `notification.service.js` — Core orchestration: multi-channel dispatch, preference checking, quiet hours suppression (with `urgent` priority bypass), idempotency via `clientRequestId`.
- `notificationDispatcher.service.js` — Event hook wiring for domain events (Announcements, Study Materials, Assignments) and recipient audience resolution.
- `pushNotification.service.js` — Web Push adapter supporting subscription lifecycle and delivery.
- `emailNotification.service.js` — Email notification adapter with template generation and delivery abstraction.
- `notification.validator.js` — Strict Zod schemas for notification payloads, preferences, and push subscriptions.

---

## 4. Frontend Notification Experience

### Components (`client/src/components/notifications/`)
- `NotificationBell.jsx` — Header navigation bell with real-time unread badge, popover drawer toggle, and live sound/visual cues.
- `NotificationDrawer.jsx` — Slide-out drawer with quick notification feed, mark-as-read buttons, and deep links to relevant resources.
- `NotificationCenter.jsx` — Full-page notification hub (`/dashboard/notifications`) with tabbed filtering (All, Unread, Announcements, Assignments, Materials), bulk actions, and pagination.
- `NotificationPreferencesModal.jsx` — Comprehensive preferences dialog allowing users to toggle notifications by category (Announcements, Assignments, Materials, System) and channel (In-App, Push, Email), plus quiet hours scheduling.
- `index.js` — Clean barrel export for all notification UI components.

### Client Services & Utilities
- `client/src/services/notificationService.js` — Axios API service for all notification and preference endpoints, plus browser PushManager subscription registration helpers.
- `client/src/utils/notificationPresentation.js` — Presentation formatting, icon mappings, priority badges, category color coding, relative timestamps, and action URL routing.
- `client/src/context/NotificationContext.jsx` — Real-time notification context providing polling, unread counts, mark-read methods, and live toast triggers.

### Navigation Integration
- `client/src/App.jsx` — Route `/dashboard/notifications` registered with protected access.
- `client/src/constants/implementedRoutes.js` — Registered `/dashboard/notifications` for student, parent, tutor, and admin roles.
- `client/src/components/layout/Header.jsx` — Embedded `NotificationBell` with tenant-aware unread counts.

---

## 5. Verification Results & Git Commit History

- **Server ESLint:** `0` errors.
- **Client ESLint:** `0` errors.
- **Vite Production PWA Build:** `✓ 3308 modules transformed` (`dist/sw.js`, `dist/workbox-*.js`, clean chunk splitting).
- **Full Regression Suite (`node server/scripts/run-tests.js`):** **2,007 / 2,007 tests passing** across **446 suites** (`0` failed, `0` skipped, `0` cancelled).
  - Module 25 added **11 test cases** verifying unit models, service logic, channel dispatch, preference enforcement, and security/tenant isolation (`notification.model.test.js`, `notification.dispatch.test.js`, `notification.client-presentation.test.js`, `notification.crud.test.js`, `notification.security.test.js`).
- **Module 25 Git Commits (11 verified commits on `main`):**
  1. `ce1e9ae` — `feat(notifications): audit architecture and define notification engine`
  2. `fddb3f9` — `feat(notifications): add notification and preference mongoose models`
  3. `cafc928` — `feat(notifications): implement notification CRUD and preference APIs`
  4. `c1c953d` — `feat(notifications): wire announcement, material, and assignment domain hooks`
  5. `3bc032b` — `feat(notifications): implement web push and email channel adapters`
  6. `23de6f4` — `feat(notifications): build client notification service and presentation helpers`
  7. `26e43b7` — `feat(notifications): build notification bell, drawer, center, and preferences UI`
  8. `392f59e` — `feat(notifications): harden security, tenant isolation, and quiet hours`
  9. `1522d97` — `feat(notifications): isolate notification permissions from saas entitlements and align test matrix`
  10. `6dfc8cb` — `test(notifications): align branch context permission assertions`
  11. *(this audit commit — see below)*

> **PASS** — Module 25 is complete, verified, audited on `main`, and unblocks **Module 26**.
