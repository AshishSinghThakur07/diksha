# Account & Identity Management

This document outlines user account identity, profile synchronization, and personal settings management.

## 1. Identity Hierarchy

```text
Supabase Auth (auth.users)
      │  (auth_user_id)
      ▼
Application Profile (public.profiles)
      │  (profile_id)
      ▼
Institute Membership (public.institute_memberships) [Module 04]
      │
      ▼
Role & Permissions [Module 04]
```

## 2. Decoupled Identity Model
- **`auth.users`**: Manages email, encrypted password hash, JWT session tokens, and multi-factor auth (if enabled).
- **`public.profiles`**: Contains application-level user information (`full_name`, `phone`, `preferred_language`, `avatar_url`).
- When a user signs up, the PostgreSQL trigger `fn_handle_auth_user_created()` automatically populates the `profiles` table row linked via `auth_user_id`.

## 3. Account Settings (`/account/profile`)
Authenticated users can manage their personal information:
- **Full Name**: Editable with validation (min 2 chars, max 100 chars).
- **Email**: Read-only display. Changing primary authentication emails requires Supabase secure email change flow.
- **Phone Number**: Optional contact number with format validation.
- **Preferred Language**: Supports `'en'` (English) and `'hi'` (Hindi) to support the platform's multi-lingual parent/tutor strategy.
- **Avatar URL**: Optional public image link for user avatar.

## 4. RLS Policy Enforcement
Profile mutations are strictly limited by Row Level Security:
```sql
CREATE POLICY policy_profiles_update ON public.profiles
    FOR UPDATE
    TO authenticated
    USING (auth_user_id = auth.uid())
    WITH CHECK (auth_user_id = auth.uid());
```
Users cannot modify or overwrite another user's profile information.
