# VERIFICATION_PROMPT_GENERATOR

**Version:** 1.0
**Created Date:** 2026-09-10
**Last Updated:** 2026-09-10
**Applicable Modules:** All
**Dependencies:** None

Provide these templates to the AI to conduct rigorous verification phases.

## 1. Sprint Verification Prompt
**Instructions for AI:** Verify the following and output a table: `Requirement | Status (PASS/FAIL/BLOCKED/NA) | Notes`
- Verify all sprint deliverables exist.
- Verify code quality (lint, type-check).
- Verify tests pass.
- Verify security requirements met.
- Verify responsive design.
- Verify accessibility.
- Verify documentation updated.
**Output Fix Instructions for FAILed items.**

## 2. Module Verification Prompt
**Instructions for AI:**
- Verify all 10 sprints are verified.
- Verify module integration.
- Verify all DB changes (Migrations, RLS) applied.
- Verify API endpoints.
- Verify UI flows & Error states.
- Security review.
- Performance review.
- PWA verification.
- Documentation complete.
- DoD met.

## 3. Integration Verification Prompt
**Instructions for AI:**
- Backward compatibility verified.
- No regression in existing modules.
- Cross-module data flow verified.
- Auth/AuthZ still works.
- Multi-tenant isolation maintained.
- DB integrity maintained.

## 4. Security Verification Prompt
**Instructions for AI:**
- Test Auth bypass attempts.
- Test AuthZ bypass attempts.
- Verify Tenant isolation.
- Verify RLS policies.
- Input validation check.
- Secret exposure check.
- Error info leakage check.

## 5. Database Verification Prompt
**Instructions for AI:**
- Schema integrity.
- RLS policies on ALL tenant-scoped tables.
- Indexes present.
- FKs present.
- Constraints present.
- Migration reversibility.

## 6. PWA Verification Prompt
**Instructions for AI:**
- Manifest valid.
- Service worker registered.
- Installable.
- Responsive.
- Icons present.
- HTTPS ready.
- Offline architecture prepared.

## 7. UI/UX Verification Prompt
**Instructions for AI:**
- Design principles followed.
- Responsive across all breakpoints.
- A11y standards met.
- Standardized states implemented.
- Consistent with UI constitution.
