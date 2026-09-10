# Frontend Architecture

This document outlines the frontend architecture for the DIKSHA platform using Next.js 14+ App Router.

## Next.js App Router Architecture

The platform uses Next.js App Router (`src/app`) for routing, layouts, and data fetching. The architecture leverages Server Components by default for optimal performance and SEO.

## Page/Layout Hierarchy

- `app/layout.tsx`: Root layout (providers, global styles, HTML/body tags).
- `app/(auth)/layout.tsx`: Authentication layouts.
- `app/(dashboard)/layout.tsx`: Main application layouts (sidebar, header).
- `app/(dashboard)/[tenantId]/...`: Tenant-specific routes.

## Component Architecture

1.  **UI Primitives (`src/components/ui`)**: Basic reusable components (buttons, inputs, dialogs) - mostly Client Components or simple Server Components.
2.  **Common Composites (`src/components/common`)**: More complex components built from primitives (data tables, form fields).
3.  **Feature Components (`src/features/[featureName]/components`)**: Components specific to a business feature (e.g., `BatchList`, `StudentProfile`).
4.  **Page Components (`src/app/.../page.tsx`)**: The top-level components that compose features into a view.

## State Management Strategy

- **Server State**: Managed via Supabase (source of truth).
- **Client State**: Minimal client state (e.g., UI toggles) managed using React context or `useState`.
- **URL State**: Used for shareable state (e.g., pagination, search filters).

## Data Fetching Patterns

- **Reads**: Server Components fetch data directly from the service layer/database.
- **Mutations**: Server Actions (for simple forms) or Route Handlers (for complex operations) are used to mutate data.

## Client/Server Component Boundary Rules

- Default to Server Components (`use server`).
- Use Client Components (`use client`) only when necessary for interactivity (hooks, event listeners, browser APIs).
- Keep Client Components as leaf nodes in the component tree to maximize Server Component usage.

## PWA Integration Architecture

- Integrated using `next-pwa` to provide offline capabilities, app installation, and caching.
- Service worker configured to cache static assets and provide a fallback offline page.

## Routing Conventions

- Route groups `(folderName)` for logical organization without affecting the URL.
- Dynamic segments `[param]` for dynamic routing.
- Catch-all segments `[...param]` for flexible routing.

## Error Boundaries

- `error.tsx` files placed at strategic levels to catch and display graceful error states.
- Global error boundary `app/global-error.tsx` for unhandled exceptions.

## Loading States (Suspense)

- `loading.tsx` files provide instant feedback while route segments load.
- `React.Suspense` used for granular loading states within components.

## Internationalization (i18n) Integration Points

- English-first platform.
- Hindi support for parent-facing views.
- Future implementation planned using standard i18n libraries (e.g., `next-intl`).
