# Notification Strategy

> **Note:** This is a conceptual architecture. NOT implemented in Module 00.

## Notification Types
1. **In-app:** Bell icon notifications within the dashboard.
2. **Email:** Transactional and summary emails.
3. **Push (PWA):** Browser and device push notifications.
4. **SMS/WhatsApp:** (Future) For critical alerts and parent communications.

## In-App Notification Model
- **Storage:** A centralized `notifications` table.
- **Delivery:** Real-time delivery via Supabase Realtime.
- **UI:** Bell icon with unread badge, dedicated notifications center.
- **State:** Read/Unread tracking per user.

## Email Notifications
- **Transactional:** Instant emails for account verification, password resets, and important alerts.
- **Digest:** Daily or weekly summaries (e.g., "Weekly Attendance Summary").

## Push Notifications
- Utilize PWA Push API.
- Strict opt-in requirement.
- Granular preferences (users can mute specific categories).

## SMS/WhatsApp (India Specific)
- **Compliance:** Requires DLT (Distributed Ledger Technology) registration in India.
- **Templates:** All messages must use pre-approved templates.

## Notification Preferences
- Configurable per-user.
- Configurable per-channel (e.g., Email vs Push).
- Configurable per-category (e.g., Billing vs Academic).

## Delivery Rules
- **Respect Quiet Hours:** Do not send non-urgent notifications during night time.
- **Batching:** Combine non-urgent notifications into digests.
- **Deduplication:** Ensure users don't receive identical alerts on multiple channels simultaneously unless critical.
- **Priority Levels:** Urgent, Normal, Low.
