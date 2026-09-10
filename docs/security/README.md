# Security Architecture Overview

This document outlines the security architecture and principles for the DIKSHA platform.

## Security Principles

- **Defense in Depth**: Multiple layers of security controls (UI, API, Database).
- **Least Privilege**: Users and services operate with the minimum necessary permissions.
- **Server-Side Authority**: The server (Next.js backend and Database) is the absolute authority on state and security; client state is never trusted.
- **Zero Trust Client**: All input from clients (browsers, mobile apps) is considered untrusted and must be validated.

## Security Layers Diagram

```mermaid
flowchart TD
    Client["Client (Browser/PWA)"]
    WAF["WAF / CDN (Vercel Edge)"]
    NextJS["Next.js Application"]
    API["API / Server Actions"]
    Auth["Supabase Auth"]
    DB["PostgreSQL DB (RLS)"]

    Client --> WAF
    WAF --> NextJS
    NextJS --> API
    API <--> Auth
    API --> DB
```

## Authentication Architecture Summary

- Handled via **Supabase Auth**.
- Secure session management using JWTs.
- HttpOnly cookies used for session persistence in the web environment.

## Authorization Architecture Summary

- Role-Based Access Control (RBAC) model.
- Enforced at the API level (Next.js Middleware/Service layer) and Database level (PostgreSQL Row Level Security).

## Multi-Tenant Isolation Summary

- Strong isolation enforced primarily by database RLS policies ensuring data from one `institute_id` cannot be accessed by another.

## Input Validation Strategy

- **Client-side**: HTML5 validation and client-side Zod validation for UX.
- **Server-side**: Authoritative validation using Zod schemas in API routes and Server Actions before any processing.

## Secret Management

- Secrets (API keys, database passwords) are stored securely in Vercel Environment Variables.
- Never commit `.env` files with production secrets to Git.

## API Protection

- All protected routes require a valid authentication token.
- Rate limiting implemented to prevent brute-force and DDoS attacks.
- Strict input validation on every endpoint.

## Error Exposure Rules

- The application must **never** leak stack traces, internal database error messages, or infrastructure details to the client in production.
- Use generic, user-friendly error messages.

## Logging Rules

- **Never log**: Passwords, raw JWTs, PII (Personally Identifiable Information) without masking, or payment details.
- **Do log**: Access attempts, security events, and system errors.

## Dependency Security

- Regular dependency audits (`npm audit`).
- Automated dependency updates and vulnerability scanning (e.g., Dependabot or Snyk).

## Security Checklist for Every New Feature

- [ ] Does it require authentication?
- [ ] Is authorization verified (tenant check, role check)?
- [ ] Is input validated server-side using Zod?
- [ ] Are RLS policies in place for new database tables?
- [ ] Are errors handled gracefully without leaking information?
