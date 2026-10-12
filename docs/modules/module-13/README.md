# Module 13 — Course & Subject Management

A reusable academic catalog for DIKSHA: Course and Subject definitions owned by an institute, linked through a many-to-many
Course ↔ Subject relationship with per-course ordering. This is a **catalog**, not a running offering — no dates, batch,
tutor or enrolled-student concept lives here. Those belong to Modules 11 (Tutor), 12 (Batch) and 14 (Academic Session), which
are **not implemented yet** (see [INTEGRATION_STATUS.md](./INTEGRATION_STATUS.md)) and are therefore not referenced by this
module's data model.

**Status:** core module (catalog CRUD, relationship management, authorization, tenant isolation) complete and independently
verified — PASS on its own merits. Cross-module integration with 11/12/14 is BLOCKED because those modules do not exist yet.
See [FINAL_STATUS.md](./FINAL_STATUS.md) for the full verdict and [INTEGRATION_STATUS.md](./INTEGRATION_STATUS.md) for the
dependency table.

## Documents

| Document | Contents |
| --- | --- |
| [ARCHITECTURE.md](./ARCHITECTURE.md) | audit of what exists, scope decisions, domain model, sprint plan |
| [DATA_MODEL.md](./DATA_MODEL.md) | collections, fields, indexes, status lifecycle, ownership decisions |
| [AUTHORIZATION.md](./AUTHORIZATION.md) | permissions, role matrix, scope rules, order of checks |
| [INTEGRATION_STATUS.md](./INTEGRATION_STATUS.md) | dependency table (01-04, 05, 06, 09, 11, 12, 14), the Module 14 direction note, contracts Modules 12/14 should consume |
| [FINAL_STATUS.md](./FINAL_STATUS.md) | sprint table, test/lint results, security results, final commit, merge-eligibility verdict |

## Scope

Built now: Course model, Subject model, CourseSubject relationship (ordering + metadata + soft archival), full CRUD,
validation, authorization (tenant-scoped, reusing the existing access-context middleware), search/filter/sort/pagination,
a details view, and a client UI (list/create/edit for both, assignment + ordering for the relationship).

Explicitly **not** built: student-course enrollment (Module 09 is in progress, not final — keeping this separate per the
spec's own separation-of-concerns requirement), tutor-course association (Module 11 is an empty stub), batch-course
association (Module 12 does not exist), and session-specific course offerings (Module 14 does not exist).

## Sprints

| Sprint | Theme |
| --- | --- |
| 01 | Inspection, dependency audit, models, permissions |
| 02 | Services, validators, controllers, routes for Course and Subject |
| 03 | Course ↔ Subject relationship service and routes |
| 04 | Tests (API, negative/security) and fixes |
| 05 | Client UI (service layer, list/create/edit pages, assignment & ordering screen) |
| 06 | Documentation and final verification |
