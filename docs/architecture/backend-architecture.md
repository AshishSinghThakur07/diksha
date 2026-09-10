# Backend Architecture

This document details the server-side architecture within the Next.js application for DIKSHA.

## Server-Side Architecture within Next.js

The backend logic resides within the Next.js environment, utilizing API Route Handlers and Server Actions to interact with the database and external services.

## API Route Handlers (`server/api/`)

- RESTful API design principles applied to Next.js Route Handlers (`app/api/v1/...`).
- Used for complex operations, webhooks, or endpoints consumed by external clients.

## Server Actions

- Used primarily for form mutations and simple interactions directly from Server Components.
- Provides a seamless developer experience without creating separate API endpoints.

## Service Layer (`server/services/`)

- Encapsulates business logic.
- Acts as an intermediary between the API/Server Actions and the database repositories.
- Responsible for complex orchestrations, validations, and calling multiple repositories.

## Repository Layer (`server/repositories/`)

- Handles direct database access using the Supabase client.
- Abstracts raw database queries (Supabase SDK calls) away from the service layer.
- Ensures consistent data access patterns.

## Middleware Chain

Requests pass through a robust middleware chain (`middleware.ts`):

1.  **Auth**: Verifies JWT and user session.
2.  **Tenant Context**: Resolves the current tenant (institute/branch) from the route or session.
3.  **Rate Limiting**: Protects against abuse (future enhancement).
4.  **Validation**: Basic route-level validation.

## Server-Side Validation with Zod

- All incoming data (API requests, Server Actions) must be validated using Zod schemas (`shared/schemas/`).
- Ensures data integrity before it reaches the service layer.

## Error Handling Strategy

- Centralized error handling utility to format errors consistently.
- Differentiates between known operational errors (e.g., validation failed) and unknown programming errors.
- Never exposes internal stack traces or database errors to the client.

## Logging Approach

- Structured logging for important events (authentication, authorization failures, critical mutations).
- Sensitive information (secrets, tokens, PII) must be scrubbed before logging.

## Configuration Management

- Environment variables managed securely (Vercel settings, `.env.local` for development).
- Configuration constants defined in a central configuration file.
