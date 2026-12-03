/* eslint-env serviceworker */
/* global self, caches, clients */
// client/public/diksha-sw-ext.js
// Single Service Worker extension imported into Workbox's generated dist/sw.js (Modules 23 & 25).
// Security guarantees:
//   - Never caches /api/* endpoints or authentication tokens.
//   - Handles explicit user-confirmed SKIP_WAITING updates, offline navigation fallback, and cache purging on logout.

self.addEventListener('message', (event) => {
  const data = event.data || {};
  if (data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
  if (data.type === 'CLEAR_USER_CACHES') {
    event.waitUntil(
      caches.keys().then((keys) =>
        Promise.all(
          keys
            .filter((k) => k.startsWith('diksha-offline-materials-') || k === 'api-cache')
            .map((k) => caches.delete(k))
        )
      )
    );
  }
});

self.addEventListener('activate', (event) => {
  event.waitUntil(caches.delete('api-cache'));
});

// Web Push notification display hook (Module 25 integration point)
self.addEventListener('push', (event) => {
  if (!event.data) return;
  let payload = {};
  try {
    payload = event.data.json();
  } catch {
    payload = { title: 'DIKSHA Notification', message: event.data.text() };
  }
  const title = payload.title || 'DIKSHA';
  const options = {
    body: payload.message || 'You have a new update.',
    icon: '/icons/icon-192x192.png',
    badge: '/icons/icon-192x192.png',
    data: {
      url: payload.actionUrl || '/dashboard',
      notificationId: payload.notificationId || null,
    },
  };
  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const rawTarget = event.notification?.data?.url || '/dashboard';
  let targetUrl = '/dashboard';
  try {
    const url = new URL(rawTarget, self.location.origin);
    if (url.origin === self.location.origin) targetUrl = url.href;
  } catch { /* keep the dashboard fallback */ }

  event.waitUntil(
    clients.matchAll({ type: 'window', includeUncontrolled: true }).then((windowClients) => {
      for (const client of windowClients) {
        if ('focus' in client) {
          client.navigate(targetUrl).catch(() => {});
          return client.focus();
        }
      }
      if (clients.openWindow) {
        return clients.openWindow(targetUrl);
      }
      return null;
    })
  );
});
