# Module 09 — Student Management

Secure student records for DIKSHA: identity and admission numbers, enrollment, branch association, a controlled status lifecycle, search and
profiles — built on the existing authentication, RBAC, institute, branch, subscription and dashboard foundations. A student **record** is not a
login **account**.

**Status:** in progress — see [`VERIFICATION.md`](./VERIFICATION.md) (written in Sprint 10).

## Documents

| Document | Contents |
| --- | --- |
| [ARCHITECTURE.md](./ARCHITECTURE.md) | audit of what exists, how the brief maps to this stack, domain model, identity, enrollment and atomicity, decisions, sprint plan |
| [DATA_MODEL.md](./DATA_MODEL.md) | collections, fields, indexes, status lifecycle, derived values, integrity, retention |
| [AUTHORIZATION.md](./AUTHORIZATION.md) | permissions, role matrix, scope rules, order of checks, ignored inputs |
| ENROLLMENT.md · API.md · PRIVACY.md · TESTING.md · VERIFICATION.md | added as the sprints land |

## Sprints

| Sprint | Theme |
| --- | --- |
| 01 | Domain audit and architecture (docs) |
| 02 | Database foundation |
| 03 | Service layer |
| 04 | Enrollment and admission numbers |
| 05 | List, search, filters, pagination |
| 06 | Profile and editing |
| 07 | Enrollment history; document and guardian boundaries |
| 08 | Subscription, authorization and UI integration |
| 09 | Security, privacy and performance |
| 10 | Complete verification and final audit |
