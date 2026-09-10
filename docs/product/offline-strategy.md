# Offline Strategy

> **Note:** Phase 1 (Module 00) — Architecture only. Implementation in later phases.

## Server-Authoritative Data Model
- The server is the absolute source of truth for all business data.

## Caching Strategy

### Cacheable Content (Future)
- Previously loaded PDFs/Documents.
- Static app shell.
- User profile data.
- Timetables.
- Read-only dashboard content.

### Non-Cacheable (Always Server)
- Attendance records (live).
- Grades and assessments.
- Payments and financial data.
- Real-time chat/features.
- Write operations.

## Service Worker Caching Levels
- **App Shell:** Cache-first.
- **API Responses:** Network-first (fallback to cache).
- **Static Assets:** Cache-first.
- **User Content:** Stale-while-revalidate.

## Conflict Resolution Principles
- **Last-write-wins:** For simple, non-critical data updates.
- **Server-wins:** For authoritative data (default).
- **Queue-and-sync:** For offline writes (future phase, limited scope).

## Offline UI
- Clear offline indicator (banner/toast).
- Graceful degradation of UI (disable actions that require network).
- Queue writes with visual user feedback.
- Sync status indicator when reconnecting.

## Implementation Phases
- **Phase 1 (Module 00):** Architecture definition only.
- **Phase 2:** Static caching (App shell via next-pwa).
- **Phase 3:** Selective data caching (Read-only data).
- **Phase 4:** Offline writes for specific features (e.g., taking attendance offline and syncing later).
