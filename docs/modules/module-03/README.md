> **MERN branch (`migration/mern-javascript`):** the documents in this folder describe the original Next.js +
> Supabase design, except [`mern-authentication.md`](./mern-authentication.md), which is the contract for the current
> Express + MongoDB implementation (institute-onboarding signup, response shape, reset-token design, limitations).

# Module 03 — Authentication, Session & Identity Management

## 1. Overview
Module 03 establishes the production-grade authentication, session, and identity foundation for the **DIKSHA Coaching Center SaaS Platform** utilizing **Supabase Auth** and Next.js App Router.

It implements the first three layers of the core identity hierarchy:
```
Supabase Auth (auth.users)
      ↓
Application Profile (public.profiles)
      ↓
Institute Membership (future Module 04 RBAC)
```

## 2. Core Capabilities Implemented
- **Account Registration (`/auth/signup`)**:
  - Full name, email, password, password confirmation.
  - Client and Server-side validation via Zod.
  - Automated `public.profiles` provisioning via Module 02 database trigger `fn_handle_auth_user_created()`.
- **Sign In (`/auth/login`)**:
  - Email and password authentication with sanitized error handling.
  - Automatic redirect to requested destination with Open Redirect prevention.
- **Sign Out (`/auth/logout`)**:
  - Full session termination across Supabase and browser cookie invalidation.
- **Session Management**:
  - Cookie-based session persistence and automatic token refresh via `@supabase/ssr`.
  - Next.js middleware protecting `/account/*` routes.
- **Password Recovery (`/auth/forgot-password` & `/auth/reset-password`)**:
  - Email-driven recovery links with anti-enumeration protection.
- **Email Verification (`/auth/verify-email`)**:
  - User guidance for email confirmation links and exchange handler via `/auth/callback`.
- **Profile & Account Management (`/account/profile`)**:
  - Authenticated management of personal details (`full_name`, `phone`, `preferred_language`, `avatar_url`).

## 3. Scope Restriction
Zero RBAC permissions, student/tutor/batch management, fees, exams, or domain capabilities were created in this module. Module 03 provides the clean identity foundation on top of which Module 04 will construct Role-Based Access Control.
