# Password Recovery Architecture

This document describes the password recovery and reset workflow for DIKSHA.

## 1. Workflow Diagram

```mermaid
sequenceDiagram
    autonumber
    actor User
    participant Browser
    participant Action as forgotPasswordAction / resetPasswordAction
    participant Auth as Supabase Auth

    User->>Browser: Enters email at /auth/forgot-password
    Browser->>Action: POST forgotPasswordAction(email)
    Action->>Auth: supabase.auth.resetPasswordForEmail(email, { redirectTo: /auth/reset-password })
    Auth-->>Action: Success / Rate Limited
    Action-->>Browser: Generic confirmation: "If an account exists, a link was sent."
    
    Note over User,Auth: User receives recovery email with secure token link
    
    User->>Browser: Clicks link → Navigates to /auth/reset-password
    User->>Browser: Enters new password + confirmation
    Browser->>Action: POST resetPasswordAction(newPassword)
    Action->>Auth: supabase.auth.updateUser({ password: newPassword })
    Auth-->>Action: Password updated
    Action-->>Browser: Redirect to /auth/login?reset=success
    Browser-->>User: Success notification displayed; ready to sign in
```

## 2. Anti-Enumeration Protections
When requesting a password reset at `/auth/forgot-password`:
- The response message is identical whether the email exists in the database or not.
- Prevents attackers from harvesting valid student/teacher email addresses via timing or status differentiation.

## 3. Recovery Link Expiration & Reuse Defense
- Password reset tokens expire after 1 hour (3600 seconds).
- Tokens are single-use; once consumed, any subsequent attempt redirects to the login screen with an expiration alert.
