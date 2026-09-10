# MODULE_PROMPT_GENERATOR

**Version:** 1.0
**Created Date:** 2026-09-10
**Last Updated:** 2026-09-10
**Applicable Modules:** All Module Plannings
**Dependencies:** MASTER_DEVELOPMENT_PROMPT.md

## 1. Instructions
Use this template to generate the comprehensive prompt for an entire module. Fill in all placeholders. Once generated, this prompt serves as the North Star for the module's 10-sprint lifecycle.

## 2. Template

```markdown
# Module [NUMBER] — [NAME]

**Objective:** [Overall goal of the module]

### 1. Prerequisites
- Required Documents:
- Completed Modules:
- Existing Infrastructure:

### 2. Business Requirements
- [Deliverables to users]

### 3. Technical Requirements
- Architecture:
- DB:
- API:
- Frontend/Backend:

### 4. Database Changes
- New Tables:
- Modified Tables:
- Migrations/RLS Policies:

### 5. API Requirements
- Endpoints (Method, Path, Request, Response):

### 6. Frontend Requirements
- Pages, Routing, Components, State:

### 7. Backend Requirements
- Services, Repositories, Middleware:

### 8. Security Requirements
- Auth, AuthZ, Tenant Isolation:

### 9. PWA Requirements
- Offline support, Caching:

### 10. Sprints Breakdown
- Sprint 1: [Objective/Scope]
...
- Sprint 10: [Objective/Scope]

### 11. Sprint Verification Checklist
- [Standard Checks]

### 12. Integration Requirements
- Integrations / Backward Compatibility:

### 13. Module Verification Checklist
- [Checklist]

### 14. Definition of Done
- [Criteria]

### 15. Boundary Rules
- DO NOT Implement: [Out of scope items]
```

## 3. Example
*(Hypothetical Module 01 — Auth & User Management)*
- **Objective**: Establish auth flows for all 6 roles.
- **Sprints**: 1) Setup Supabase Auth, 2) DB Role tables...

## 4. Rules for AI
- Always respect the `MASTER_DEVELOPMENT_PROMPT.md` constraints.
- Break down tasks granularly to fit precisely 10 logical sprints.
- Maintain strict multi-tenancy focus.
