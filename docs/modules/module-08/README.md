# Module 08 — Admin Dashboard

Role-aware administrator dashboards built from **real, authorized data**: a platform dashboard (aggregates), an institute dashboard (branches,
subscription and usage, setup checklist, activity) and a branch dashboard (identity, status, configuration, team). No invented metrics, no
placeholders posing as data, no write endpoints.

**Status:** see [`VERIFICATION.md`](./VERIFICATION.md) (written in Sprint 10).

## Documents

| Document | Contents |
| --- | --- |
| [ARCHITECTURE.md](./ARCHITECTURE.md) | audit of what exists, gaps and the minimum change for each, dashboard types, routing, layering, decisions |
| [METRICS.md](./METRICS.md) | every metric: meaning, source, scope, unavailable state, test; the setup-checklist rules |
| [ACCESS_MATRIX.md](./ACCESS_MATRIX.md) | permissions, role → dashboard, what each dashboard may contain, endpoint matrix, ignored inputs |
| API.md · TESTING.md · VERIFICATION.md | added as the sprints land |

## Sprints

| Sprint | Theme |
| --- | --- |
| 01 | Audit and architecture (docs) |
| 02 | Dashboard service layer, permissions, DTOs |
| 03 | Role-aware routing (API resolver, client entry, guards) |
| 04 | Dashboard layout, shared components, navigation honesty |
| 05 | Institute dashboard |
| 06 | Branch dashboard |
| 07 | Platform dashboard |
| 08 | Setup checklist, activity, UX polish |
| 09 | Security, performance, responsive and keyboard verification |
| 10 | Full verification and documentation |
