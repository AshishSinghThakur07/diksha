# Email Verification Architecture

This document specifies email verification handling and account states in DIKSHA.

## 1. Verification Flow

```mermaid
sequenceDiagram
    autonumber
    actor User
    participant Browser
    participant Action as signupAction
    participant Callback as /auth/callback Route Handler
    participant Auth as Supabase Auth

    User->>Browser: Submits registration at /auth/signup
    Browser->>Action: POST signupAction
    Action->>Auth: supabase.auth.signUp(email, password)
    Auth-->>Action: User created (Unconfirmed)
    Action-->>Browser: Redirect/Render /auth/verify-email notice
    
    Note over User,Auth: Supabase dispatches confirmation email with PKCE/Auth code link
    
    User->>Browser: Clicks verification link in email
    Browser->>Callback: GET /auth/callback?code=AUTH_CODE
    Callback->>Auth: supabase.auth.exchangeCodeForSession(code)
    Auth-->>Callback: Session created, email marked confirmed
    Callback-->>Browser: 302 Redirect to /account/profile?verified=true
    Browser-->>User: Active session established; confirmation toast displayed
```

## 2. Unverified Account Safeguards
- In environments where email confirmation is mandatory, `supabase.auth.signInWithPassword()` returns an error if the user attempts to sign in before confirming their email.
- The UI catches this state and provides guidance to check spam or re-request a verification email.

## 3. Dedicated Verification Route
- `/auth/verify-email`: Static, accessible landing page explaining verification steps, tips on spam folders, and links back to the sign-in portal.
