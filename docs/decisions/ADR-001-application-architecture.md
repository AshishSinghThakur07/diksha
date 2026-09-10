# ADR-001: Single Next.js Application with Logical Separation

## Status
Accepted

## Date
2026-09-10

## Context
We are starting the development of DIKSHA, a multi-tenant coaching center SaaS. We need to decide on the structural architecture of the application. 
The choice is between:
- **Option A:** Single Next.js application with logical directory separation.
- **Option B:** Physically separate client (e.g., React SPA) and server (e.g., Node/Express API) applications.

## Decision
We have selected **Option A — Single Next.js application with logical directory separation**.

## Rationale
- **Simpler Deployment:** A single Vercel project handles the entire stack.
- **No CORS Complexity:** API and frontend live on the same domain.
- **Shared Types:** Easy to share TypeScript interfaces and schemas without needing a private monorepo or package management setup.
- **Next.js Ecosystem:** Next.js is explicitly designed for full-stack workflows using Route Handlers, Server Actions, and middleware.
- **Cost:** Reduced initial infrastructure cost (free-first policy).
- **DX:** Easier developer experience with a unified repository.
- **Future Proofing:** Logic can be extracted to separate services later if scaling demands it.

## Consequences
- **Positive:** Fast time-to-market, low operational overhead, excellent DX.
- **Negative:** Requires strict discipline to maintain logical separation. Server code must never leak into client bundles.
- **Mitigation:** Strict enforcement of directory boundaries:
  - `src/` for client
  - `server/` for server logic
  - `shared/` for shared code

## Alternatives Considered
- **Option B (Separate Deployments):** Rejected due to unnecessary complexity at this stage, higher maintenance cost, and overhead in managing API schemas and CORS.
