# PRE_REQ_DOCUMENT_GENERATOR

**Version:** 1.0
**Created Date:** 2026-09-10
**Last Updated:** 2026-09-10
**Applicable Modules:** All Module Pre-planning
**Dependencies:** None

## 1. Purpose
Determine what architecture, data, and decisions must exist BEFORE a new module can begin implementation.

## 2. Prerequisite Categories
- **Architecture**: ADRs, framework decisions.
- **Database**: Schemas, tables, relations.
- **API**: Endpoints available for consumption.
- **UI**: Components, layouts, design tokens.
- **Security**: Auth infrastructure, Roles.
- **Module**: Previous modules that must be complete.
- **Documentation**: Required reference docs.

## 3. Prerequisite Determination Template
**Module**: [Name]

**Question Checklist:**
1. What data does this module read? -> Which tables must exist?
2. What data does this module write? -> Which tables must be created?
3. What APIs does this module call? -> Which endpoints must exist?
4. What APIs does this module expose? -> What API docs are needed?
5. What UI does this module present? -> What components are needed?
6. What roles can access this module? -> Is Auth/AuthZ ready?
7. What modules must be complete? -> Dependency chain.
8. What architecture decisions affect this module? -> ADRs needed.

## 4. Output Format
Generate a list mapping Document Name -> Status (EXISTS / NEEDED / IN_PROGRESS).

## 5. Document Generation Instructions
For each `NEEDED` prerequisite, generate an AI prompt designed to output that specific prerequisite document.

## 6. Example (Module 01 - Auth)
- **DB Needed**: `docs/database/01_auth_schema.md` (NEEDED)
- **UI Needed**: `docs/ui/01_auth_flow.md` (NEEDED)

## 7. Document Inventory Template
| Category | Document Name | Status | Location |
|---|---|---|---|
| DB | User Schema | EXISTS | `/docs/database/users.md` |
| Security | Auth ADR | NEEDED | `/docs/decisions/adr-002.md` |
