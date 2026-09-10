# MASTER_DEVELOPMENT_PROMPT

**Version:** 1.0
**Created Date:** 2026-09-10
**Last Updated:** 2026-09-10
**Applicable Modules:** Module 00 → Final Module
**Dependencies:** AI_PROJECT_CONTEXT.md

## 1. Product Context
DIKSHA (दीक्षा) is a multi-tenant coaching SaaS platform for India. It serves 6 roles (`SUPER_ADMIN`, `INSTITUTE_ADMIN`, `BRANCH_ADMIN`, `TUTOR`, `STUDENT`, `PARENT`) across an organizational hierarchy (Platform → Institute → Branch → Batch). Future capabilities: Attendance, Timetable, Assignments, Tests, Results, Study Material, Fees, Payments, AI, etc.

## 2. Product Vision
Scalable, Secure, Mobile-first, Responsive, Fast, Accessible, Maintainable, Modular, Multi-tenant, India-focused, Cost-efficient, Production-ready.

## 3. Technology Stack
- Next.js 14+ (App Router), React 18, TypeScript, Tailwind CSS, Supabase (PostgreSQL, Auth, Storage), Vercel.

## 4. Architecture
Single Next.js app with distinct boundaries: Client (`src/`), Server (`server/`), Shared schemas (`shared/`), and Database (`database/`). All data access via Supabase clients (Admin/Server/Browser). 

## 5. Folder Structure
- `src/` (Client code)
- `server/` (Backend code)
- `shared/` (Shared types/Zod schemas)
- `database/` (Migrations, policies)
- `tests/` (Vitest, Playwright)
- `docs/` (System definitions)

## 6. Coding Standards
- PascalCase for components, camelCase for functions/vars, UPPER_SNAKE_CASE for constants.
- Prefer Server Components. Keep Client Components thin.
- Strict typings. No `any`. Zod for boundaries.

## 7. UI/UX Standards
- 3 UX Tiers: Admin (Info-dense), Student/Tutor (Modern SaaS), Parent (Simple, Hindi/English).
- Mobile-first breakpoints: xs(375), sm(640), md(768), lg(1024), xl(1280), 2xl(1536).
- Unified Color System, Standardized spacing.

## 8. Database Standards
- PostgreSQL via Supabase. UUID v4 Primary Keys. `snake_case` naming.
- Plural table names (e.g., `users`, `institutes`). Include `created_at` / `updated_at`.
- Strict FK constraints, indexes for lookups. Migrations in `.sql` files.

## 9. Security Rules
- Authentication via Supabase Auth (JWT).
- Input validation on both client and server (Zod).
- NEVER trust client IDs; infer user/tenant from JWT.
- NEVER expose secrets.

## 10. Authentication Rules
- Auth middleware protects routes. Redirection on unauthenticated access. 
- Use `@supabase/ssr` to manage cookies safely.

## 11. Authorization Rules
- RBAC model enforced on API endpoints and UI renders.
- RLS enforced on database tables based on JWT claims (role, institute_id).

## 12. Multi-Tenancy Rules
- Institute isolation is paramount. Every tenant-scoped query must filter by `institute_id`.
- RLS policies MUST enforce `institute_id = auth.jwt() ->> 'institute_id'`.

## 13. PWA Requirements
- `next-pwa`, valid manifest, service worker caching static assets, offline ready, standalone display.

## 14. API Conventions
- Route Handlers `/api/v1/`. RESTful paths. Standardized JSON `{"data": ..., "error": ...}`.
- Standard HTTP status codes (200, 201, 400, 401, 403, 404, 500).

## 15. Testing Standards
- Vitest for Unit/Integration. Playwright for E2E.
- Cover all core business logic and API endpoints.

## 16. Git Conventions
- Branches: `main`, `develop`, `feature/*`, `fix/*`, `hotfix/*`.
- Conventional Commits: `feat:`, `fix:`, `docs:`, `chore:`, etc.

## 17. Documentation Standards
- Keep `docs/` updated. Create ADRs for significant architectural shifts.

## 18. Error Handling Standards
- 8 UI States: Loading, Empty, Error, Success, Unauthorized, Forbidden, Not Found, Offline.
- Graceful error boundaries.

## 19. Development Workflow
- Module → 10 Sprints → Verification lifecycle.

## 20. Definition of Done
- Complete: UI + Logic + DB Migrations + Validation + Auth + AuthZ + UI Error States + Loading + Responsive + Unit/E2E Testing + Docs.

## 21. Module/Sprint Lifecycle
- Do not jump sprints. Complete, Verify, Merge.

## 22. Internationalization (i18n)
- English-first, Hindi for parents. Use centralized translation catalogs in `src/locales/`.

## 23. Responsive Design
- Start styling for `xs`, progressively enhance for larger screens.

## 24. Accessibility
- WCAG 2.1 AA. Semantic HTML tags. ARIA roles where needed. Keyboard navigability.

## 25. Free-First Policy
- Exploit free tiers. No paid tools unless architecturally necessary and vetted.
