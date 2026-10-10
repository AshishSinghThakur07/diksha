> **MERN branch (`migration/mern-javascript`):** this document describes the original Supabase design. The
> implementation is now Express + MongoDB with a JWT in an HTTP-only cookie; see
> [`docs/modules/module-03/mern-authentication.md`](../modules/module-03/mern-authentication.md) for the current contract.

# Authentication

Authentication in DIKSHA is powered by Supabase Auth, providing a secure and scalable identity solution.

## Supabase Auth Integration

- Utilizes the `@supabase/ssr` package for Next.js App Router integration.
- Manages secure cookie-based sessions between the client and server.

## Auth Flows

- **Email/Password Signup**: User registers with email and password.
- **Email/Password Login**: Standard authentication flow.
- **Magic Link**: (Future implementation) Passwordless login via email link.
- **OAuth**: (Future implementation) Social login (Google, etc.).

## Session Management

- Sessions are managed via JWT (JSON Web Tokens) issued by Supabase.
- Tokens are stored securely in HTTP-only cookies to prevent XSS attacks.
- Supabase client automatically handles token refresh.

## Auth Middleware Chain

- `middleware.ts` intercepts requests to protected routes.
- Verifies the existence and validity of the Supabase session cookie.
- Redirects unauthenticated users to the `/login` page.

## Protected Routes Pattern

- Explicitly define protected routes in `middleware.ts` (e.g., `/dashboard/:path*`).
- API routes and Server Actions must also independently verify the session using `supabase.auth.getUser()`.

## Auth Callback Handling

- An `/auth/callback` route is required to handle standard OAuth flows or magic link verifications, exchanging an auth code for a session.

## Password Requirements

- Enforced by Supabase Auth configuration (minimum length, character complexity).

## Email Verification Flow

- Users must verify their email address before accessing certain platform features.
- Supabase sends a verification email with a secure link.

## Password Reset Flow

- Secure password recovery mechanism via email link.

## Session Invalidation

- Secure sign-out process clears local cookies and invalidates the session on the Supabase server.

## Multi-Device Considerations

- Supabase handles multiple active sessions per user securely.

## Auth State Management (Client-Side)

- Auth state is primarily server-driven.
- Client components can access the user session via a React Context provider initialized from the server layout.
