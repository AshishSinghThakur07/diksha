# API Architecture

This document describes the API design and conventions for DIKSHA.

## API Style

- The platform implements a RESTful API utilizing Next.js Route Handlers (`app/api/...`).
- Internally, Server Actions act as RPC-style endpoints for tight frontend-backend coupling.

## Base Path

- External/Public API routes: `/api/v1/`

## Standard Response Format

All API responses follow a consistent JSON structure:

```json
{
  "data": { ... } // Payload on success
  "error": null,
  "meta": {
    "pagination": { ... } // Optional metadata
  }
}
```

## HTTP Methods

- `GET`: Retrieve a resource or collection.
- `POST`: Create a new resource.
- `PUT`: Fully replace a resource.
- `PATCH`: Partially update a resource.
- `DELETE`: Remove a resource.

## Status Codes

| Code | Meaning | Usage |
|---|---|---|
| 200 | OK | Successful GET, PUT, PATCH |
| 201 | Created | Successful POST |
| 204 | No Content | Successful DELETE |
| 400 | Bad Request | Validation failure, malformed request |
| 401 | Unauthorized | Missing or invalid authentication |
| 403 | Forbidden | Authenticated, but insufficient permissions |
| 404 | Not Found | Resource does not exist |
| 429 | Too Many Requests | Rate limit exceeded |
| 500 | Internal Server Error | Unhandled server exception |

## Error Response Format

```json
{
  "data": null,
  "error": {
    "code": "validation_error",
    "message": "Invalid input data provided.",
    "details": [
      { "field": "email", "issue": "Invalid email format" }
    ]
  },
  "meta": null
}
```

## Error Codes Catalog

- `auth_required`: Authentication is missing.
- `forbidden`: User lacks necessary permissions.
- `not_found`: Requested resource not found.
- `validation_error`: Payload failed validation.
- `rate_limited`: Too many requests.
- `internal_error`: Unexpected server error.

## Pagination

- APIs returning collections must support pagination.
- Default to Offset-based pagination (`page`, `per_page`).
- Support sorting (`sort_by`, `sort_order`).

## Filtering Conventions

- Query parameters are used for filtering (e.g., `?status=active&branch_id=123`).

## Rate Limiting Strategy

- Implementation planned to restrict requests per-user and per-IP to prevent abuse.

## API Versioning Strategy

- URL-based versioning (e.g., `/api/v1/...`) to allow for breaking changes in the future without disrupting existing clients.

## Request Validation with Zod

- Every endpoint must validate its request body and query parameters using Zod schemas before processing.

## CORS Configuration

- Properly configured to only allow requests from authorized domains (the frontend application).

## File Upload Endpoints Conventions

- Use pre-signed URLs from Supabase Storage for direct-to-cloud uploads where possible, reducing load on the Next.js API.
