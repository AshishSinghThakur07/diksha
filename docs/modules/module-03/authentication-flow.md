# Authentication Flows

This document details the user registration, login, and authentication flows in DIKSHA.

## 1. Sign-Up Flow

```mermaid
sequenceDiagram
    autonumber
    actor User
    participant Browser as Browser Client
    participant Action as Server Action (signupAction)
    participant Auth as Supabase Auth (auth.users)
    participant DB as PostgreSQL (public.profiles)

    User->>Browser: Enters Full Name, Email, Password
    Browser->>Browser: Client Zod validation (matching passwords, complexity)
    Browser->>Action: Form POST (Server Action)
    Action->>Action: Server Zod validation
    Action->>Auth: supabase.auth.signUp(email, password, { full_name })
    Auth->>DB: Trigger: fn_handle_auth_user_created()
    DB-->>Auth: Profile created in public.profiles
    Auth-->>Action: User created (Session or Verification Required)
    alt Email confirmation required
        Action-->>Browser: Return { needsVerification: true }
        Browser-->>User: Display Verification Notice
    else Immediate session
        Action-->>Browser: Redirect to /account/profile
    end
```

## 2. Sign-In Flow

```mermaid
sequenceDiagram
    autonumber
    actor User
    participant Browser as Browser Client
    participant Action as Server Action (loginAction)
    participant Auth as Supabase Auth

    User->>Browser: Enters Email & Password
    Browser->>Action: Form POST (Server Action)
    Action->>Action: Server Zod validation
    Action->>Auth: supabase.auth.signInWithPassword(email, password)
    alt Invalid credentials
        Auth-->>Action: AuthApiError
        Action-->>Browser: Sanitized error: "Invalid email or password"
    else Success
        Auth-->>Action: JWT Session + Refresh Token
        Action->>Action: Sanitize redirect URL (prevent open redirects)
        Action-->>Browser: Set HTTP-Only cookies & Redirect
    end
```

## 3. Sign-Out Flow
1. User clicks "Sign Out" from `/account/profile` or navigation bar.
2. Form submits to `signoutAction` or requests `/auth/logout`.
3. Server executes `supabase.auth.signOut()`.
4. Browser cookies (`sb-*-auth-token`) are cleared.
5. User is redirected to `/auth/login`.
