# Module 03 — Authentication Audit & Architecture Baseline

## Executive Summary
This document establishes the technical audit of authentication infrastructure prior to implementing Module 03 for the DIKSHA Coaching Center SaaS Platform.

## 1. Audit Findings

| Component | Existing State | Module 03 Requirement | Status / Action |
| :--- | :--- | :--- | :--- |
| **Supabase SSR Client** | `src/lib/supabase/client.ts` uses `@supabase/ssr` `createBrowserClient`. | Retain browser client for client-side queries; centralize auth operations in Server Actions & Auth Service. | **Existing & Verified** |
| **Supabase Server Client** | `src/lib/supabase/server.ts` uses `createServerClient` with `next/headers` cookies. | Ensure cookie manipulation handles Next.js App Router Server Component & Server Action contexts. | **Existing & Ready** |
| **Session Middleware** | `src/lib/supabase/middleware.ts` updates session via `getUser()`. | Upgrade to enforce protected route boundaries (`/account/*`), open-redirect defense, and redirect authenticated users away from auth pages. | **Needs Enhancement** |
| **Database Profile Trigger** | Migration `00005` contains `fn_handle_auth_user_created()` on `auth.users`. | Validated: Automatically provisions `public.profiles` upon signup with `full_name`, `email`, and `preferred_language`. | **Existing & Integrated** |
| **Auth Routes & Pages** | None exist (`/auth/login`, `/auth/signup`, `/auth/forgot-password`, `/auth/reset-password`, `/auth/verify-email`). | Implement dedicated, accessible, mobile-first pages with client & server validation. | **Missing — To Implement** |
| **Auth Callback Handler** | None exists. | Implement `src/app/auth/callback/route.ts` to securely exchange OAuth/Email confirmation code for session. | **Missing — To Implement** |
| **Validation Schemas** | General schemas in `shared/schemas/index.ts`. | Create specialized auth Zod schemas in `shared/schemas/auth.ts` with password complexity & matching rules. | **Missing — To Implement** |
| **Account Management** | None exists. | Implement `/account/profile` protected page and `updateProfileAction` Server Action. | **Missing — To Implement** |
| **Server Auth Guards** | `server/middleware/auth.ts` is a stub. | Implement `requireAuth()` helper to retrieve validated user identity for Server Actions & Route Handlers. | **Needs Implementation** |

## 2. Identified Security Risks & Mitigations

1. **Open Redirect Vulnerability**:
   - *Risk*: An attacker crafts a link like `/auth/login?redirect=https://evil.com`, tricking the user into phishing after login.
   - *Mitigation*: Whitelist relative redirect paths (`/^[a-zA-Z0-9_\-\/]+$/`) and disallow protocol-relative URLs (`//evil.com`) or external domains. Default fallback to `/account/profile`.
2. **User Enumeration**:
   - *Risk*: Auth forms reveal whether an email address exists in the system via differing error messages.
   - *Mitigation*: Use generic authentication failure messages ("Invalid email or password") and generic recovery responses ("If an account exists with this email, a recovery link has been sent").
3. **Client-Side Authorization Leakage**:
   - *Risk*: Front-end routes hide UI elements without server-authoritative token validation.
   - *Mitigation*: Enforce authentication in Next.js `middleware.ts` and in Server Actions via `supabase.auth.getUser()`. Never rely on client state alone.
4. **Session Synchronization**:
   - *Risk*: Stale or expired tokens in cookies causing desync between client and server.
   - *Mitigation*: Continuous session refresh in `middleware.ts` using `@supabase/ssr`.

## 3. Conclusion & Baseline Approval
The underlying database foundation (Module 02 `profiles` schema and trigger) is sound. Module 03 will construct the user interface, server actions, route protection, and security hardening on top of this verified foundation.
