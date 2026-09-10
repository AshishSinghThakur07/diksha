# Module 00 Architecture Decisions

## Application Architecture
- **ADR-001:** Single Next.js app with logical separation (Option A) has been selected.

## Technology Stack Selection
- **Frontend:** Next.js 14+ (App Router), React, TypeScript, Tailwind CSS
- **Backend:** Next.js Server Actions / API Routes
- **Database:** PostgreSQL via Supabase (BaaS)
- **Authentication:** Supabase Auth
- **PWA:** next-pwa for installable web app experience
- **Deployment:** Vercel

## Multi-Tenant Model
Hierarchy defined as:
**Platform → Institute → Branch → Batch → Users**

## Database Architecture
- Relational mapping using PostgreSQL via Supabase.
- Strict Row Level Security (RLS) policies.
- UUID primary keys used globally.

## User Roles
Defined roles: SUPER_ADMIN, INSTITUTE_ADMIN, BRANCH_ADMIN, TUTOR, STUDENT, PARENT
