# System Architecture Overview

This document provides a high-level overview of the DIKSHA coaching SaaS platform architecture.

## High-Level Architecture Diagram

```mermaid
flowchart TD
    %% Client Layer
    subgraph Client ["Client Layer (Next.js & PWA)"]
        Browser["Web Browser"]
        Mobile["Mobile PWA"]
    end

    %% Presentation Layer
    subgraph Presentation ["Presentation Layer (Next.js App Router)"]
        Pages["Pages (Server Components)"]
        Components["UI Components (Client/Server)"]
    end

    %% Application Layer
    subgraph Application ["Application Layer"]
        ServerActions["Server Actions (Mutations)"]
        RouteHandlers["Route Handlers (API /api/v1/*)"]
        Middleware["Next.js Middleware (Auth & Tenant Context)"]
    end

    %% Service Layer
    subgraph Services ["Service Layer (Business Logic)"]
        AuthService["Auth Service"]
        TenantService["Tenant Service"]
        DomainServices["Domain Services (User, Batch, etc.)"]
    end

    %% Infrastructure & Data Layer
    subgraph Infrastructure ["Infrastructure & Data Layer"]
        Repositories["Repository Layer (Supabase Client)"]
        SupabaseAuth["Supabase Auth (JWT)"]
        SupabaseDB[("PostgreSQL via Supabase (RLS)")]
        SupabaseStorage[("Supabase Storage")]
    end

    %% Connections
    Browser <--> Presentation
    Mobile <--> Presentation
    
    Pages --> Application
    Components --> Application
    
    ServerActions --> Middleware
    RouteHandlers --> Middleware
    
    Middleware --> Services
    
    Services --> Repositories
    
    Repositories --> SupabaseAuth
    Repositories --> SupabaseDB
    Repositories --> SupabaseStorage
```

## Architecture Principles

- **Separation of Concerns:** Clear boundaries between presentation, business logic, and data access layers.
- **Server-Side Authority:** The server is the ultimate source of truth for all data, validation, and authorization.
- **Mobile-First:** The platform is designed for mobile devices first, with progressive enhancement for larger screens.
- **Multi-Tenant by Default:** Every query and action is scoped by tenant (institute) context to ensure data isolation.

## Technology Stack

| Layer | Technology |
|---|---|
| **Frontend/Framework** | Next.js 14+ (App Router), React, TypeScript |
| **Styling** | Tailwind CSS |
| **Database** | PostgreSQL (via Supabase) |
| **Authentication** | Supabase Auth (JWT) |
| **Storage** | Supabase Storage |
| **Deployment** | Vercel (Frontend & API) + Supabase (Backend) |
| **PWA** | next-pwa, Workbox |

## Logical Architecture Layers

1.  **Presentation (`src/app`, `src/components`)**: UI components, pages, layouts.
2.  **Application (`src/features`, `src/services`, `server/services`)**: Business logic, features, domain services.
3.  **Domain (`shared/types`, `shared/schemas`)**: Shared types, Zod schemas, domain models.
4.  **Infrastructure (`src/lib`, `server/repositories`, `database/`)**: Database access, third-party integrations, utility functions.

## Deployment Architecture

- **Frontend & API**: Deployed on Vercel for global edge network performance.
- **Backend & Database**: Managed by Supabase (PostgreSQL, Auth, Storage) for scalable backend services.

## Key Architectural Decisions

- **Next.js App Router**: Chosen for its server-first approach and performance benefits.
- **Supabase**: Chosen for its PostgreSQL foundation, built-in Auth, and real-time capabilities.
- **Tailwind CSS**: Chosen for rapid UI development and consistent styling.
- **Multi-Tenancy via RLS**: Chosen for robust data isolation at the database level.
