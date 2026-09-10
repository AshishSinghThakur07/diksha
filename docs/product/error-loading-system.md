# Error and Loading System

## Standardized UI States

### 1. LOADING
- **Pattern:** Skeleton screens are preferred over spinners.
- **Implementation:** Use React Suspense boundaries.
- **Consistency:** Use standardized skeleton components across the app.

### 2. EMPTY
- **Pattern:** Friendly illustration + clear message + Call to Action (CTA).
- **Context:** Must be contextual to the feature (e.g., "No students found in this batch" with a "Add Student" button).

### 3. ERROR
- **Pattern:** User-friendly message + Retry option + Error code (for support).
- **Rule:** Never show raw stack traces to the user.

### 4. SUCCESS
- **Pattern:** Toast notification for transient actions, inline confirmation for form submissions, or redirection.

### 5. UNAUTHORIZED (401)
- **Pattern:** Redirect to the login page with a "Session expired" message.

### 6. FORBIDDEN (403)
- **Pattern:** Show a "You don't have permission" message with a CTA to contact the admin.

### 7. NOT_FOUND (404)
- **Pattern:** Friendly 404 page with search suggestion and "Back to Home" CTA.

### 8. OFFLINE
- **Pattern:** Banner or toast indicating no connection. Cached data remains accessible. Retry actions automatically upon reconnection.

## Component Hierarchy for Error Boundaries
- **Global Error Boundary:** Catches unhandled application-wide errors (Next.js `error.tsx` at the root).
- **Layout/Route Error Boundary:** Catches errors in specific routes (Next.js `error.tsx` in segments).
- **Component Level Boundary:** For isolated, non-critical components to prevent the whole page from crashing.

## Toast/Notification System
- Use a centralized toast provider.
- Success toasts should auto-dismiss.
- Error toasts should require manual dismissal if critical.
