# Authentication Configuration

This document specifies the required Supabase Auth configuration, environment variables, redirect URIs, and password policies for DIKSHA.

## 1. Environment Variables

The application relies on the following environment variables (defined in `.env.example`):

| Variable | Scope | Description |
| :--- | :--- | :--- |
| `NEXT_PUBLIC_APP_URL` | Public / Client & Server | Base URL of the application (e.g. `http://localhost:3000` in dev, `https://diksha.app` in prod). |
| `NEXT_PUBLIC_SUPABASE_URL` | Public / Client & Server | Supabase project API gateway URL (`https://<project-ref>.supabase.co`). |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Public / Client & Server | Safe client-side API key for Supabase Auth and RLS-governed queries. |
| `SUPABASE_SERVICE_ROLE_KEY` | Private / Server-Only | High-privilege administrative key. **NEVER expose to browser client or commit to git.** |
| `NEXT_PUBLIC_AUTH_REDIRECT_URL` | Public / Client & Server | Redirect endpoint for OAuth and email verification: `${NEXT_PUBLIC_APP_URL}/auth/callback`. |

## 2. Supabase Dashboard Settings

When provisioning Supabase in staging or production, the following dashboard configurations are mandatory:

### 2.1 Site URL & Redirect Whitelist
- **Site URL**: `https://diksha.app` (or your staging domain)
- **Additional Redirect URLs**:
  - `http://localhost:3000/auth/callback` (Local Development)
  - `https://*.vercel.app/auth/callback` (Preview Environments)
  - `https://diksha.app/auth/callback` (Production)
  - `https://diksha.app/auth/reset-password` (Password Reset)

### 2.2 Password Policy
- **Minimum Password Length**: 8 characters
- **Complexity Requirements**:
  - At least 1 lowercase letter (`[a-z]`)
  - At least 1 uppercase letter (`[A-Z]`)
  - At least 1 numeric digit (`[0-9]`)
- **Leaked Password Protection**: Enabled via HaveIBeenPwned API check (in Supabase Auth settings).

### 2.3 Email Auth Settings
- **Enable Email Provider**: ON
- **Confirm Email**: Enabled in production; can be toggled in local dev.
- **Secure Email Change**: Enabled (requires verification of both old and new addresses).
- **Mailer OTP Expiry**: 3600 seconds (1 hour).

### 2.4 Session Security
- **Session Duration**: 7 days (604,800 seconds).
- **JWT Expiry**: 3600 seconds (1 hour) with automatic refresh handled by `@supabase/ssr` cookies.
- **Refresh Token Rotation**: Enabled with 10-second reuse interval.
- **Single Session per Device / Concurrent Sessions**: Permitted across devices.

## 3. Cookie Storage Specification
Tokens are saved in HTTP-only, secure, `SameSite=Lax` cookies partitioned by `@supabase/ssr`:
- `sb-<ref>-auth-token` (Chunked for cookie size limits)
- Client JavaScript cannot directly read the token, mitigating XSS token theft.
