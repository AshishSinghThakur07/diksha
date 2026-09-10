# PWA Architecture

DIKSHA is designed as a Progressive Web Application (PWA) to provide a native-like experience on mobile and desktop devices.

## PWA Requirements

To qualify as a PWA, the platform implements:
- Web App Manifest (`manifest.json`).
- Service Worker.
- Served over HTTPS (handled by Vercel).
- Responsive design.
- Appropriate app icons.

## Web App Manifest Configuration

- Defines the application name, short name, start URL, display mode (`standalone`), background color, and theme color.
- Controls how the app appears when installed on a user's device.

## Service Worker Strategy

- Utilizes `next-pwa` built on top of Google's Workbox.
- Responsible for intercepting network requests, managing caching, and enabling offline capabilities.

## Caching Strategies

- **Network-First**: Used for API requests (`/api/*`). Ensures the freshest data is fetched, falling back to cached data if offline.
- **Cache-First**: Used for static assets (images, fonts, CSS/JS bundles). Maximizes load speed and reduces bandwidth.
- **Stale-While-Revalidate**: Used for certain page routes. Serves cached content instantly while fetching updated content in the background.

## Installation Flow

- Browser automatically prompts eligible users to "Add to Home Screen".
- Custom installation prompts can be implemented for better UX.
- Runs as a standalone app, hiding the browser UI.

## Offline Architecture (Future)

- Core static assets are cached.
- A custom offline fallback page is displayed when network access fails and the requested route is not cached.
- Future goal: Cache critical read-only data (e.g., student schedule) for offline viewing. Data mutation remains strictly server-authoritative and requires a connection.

## App Icons Requirements

- A set of standard icons must be provided in `public/icons/`.
- Required sizes: 72x72, 96x96, 128x128, 144x144, 152x152, 192x192, 384x384, 512x512 pixels.
- Must include maskable icons for Android adaptability.

## Splash Screen Configuration

- Configured via manifest colors and icons. The OS automatically generates a splash screen while the app loads.

## Push Notification Architecture (Future)

- Infrastructure planned for Web Push API integration to send real-time alerts (e.g., class cancellations, fee reminders).

## Update Strategy

- Service worker is configured to automatically update when a new version of the application is deployed.
- Users may be prompted to refresh the page to apply the latest updates.

## Testing PWA

- Validated using Chrome DevTools (Application tab) and Lighthouse audits to ensure compliance with PWA standards.

## Platform-Specific Considerations

- **Android**: Excellent PWA support, seamless installation.
- **iOS**: Limited background sync and push notification support (improving in recent iOS versions). Requires manual "Add to Home Screen" action by the user.
- **Desktop**: Installable via Chrome/Edge for a standalone desktop experience.
