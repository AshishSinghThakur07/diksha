# Session Management & Route Protection

This document outlines the session lifecycle, cookie handling, token refreshing, and protected route architecture in DIKSHA.

## 1. Cookie-Based Session Architecture
Sessions are managed using `@supabase/ssr`, storing access and refresh tokens in HTTP-only, secure, `SameSite=Lax` cookies:
- Tokens cannot be read by browser scripts, preventing token theft via XSS.
- Chunks (`sb-<ref>-auth-token.0`, `sb-<ref>-auth-token.1`) accommodate browser cookie size constraints.

## 2. Session Refresh in Middleware
Next.js `src/middleware.ts` intercepts all application requests (excluding static files, images, and fonts):
```text
Client Request
      ↓
src/middleware.ts
      ↓
src/lib/supabase/middleware.ts (updateSession)
      ↓
supabase.auth.getUser()
      ├── Valid Session → Refresh cookies if nearing expiration
      └── Stale / Invalid → Terminate cookies
```

## 3. Protected Route Redirection
Routes prefixed with `/account` (`/account`, `/account/profile`, etc.) are protected:
- If unauthenticated, `middleware.ts` redirects to `/auth/login?redirect=${pathname}`.
- Whitelisting ensures `redirect` parameters only contain relative application paths (e.g. `/account/profile`) and rejects malicious protocols or external domains (`//attacker.com`).
- Authenticated users visiting public auth entrypoints (`/auth/login`, `/auth/signup`) are automatically forwarded to `/account/profile`.

## 4. Server-Side Session Validation
Server Components and Server Actions must never trust client headers. They invoke `requireAuth()` from `@server/middleware/auth`, which calls `supabase.auth.getUser()` against the Supabase Auth server before serving protected data or processing mutations.
