# Module 08 — Admin Dashboard

Role-aware administrator dashboards built from **real, authorized data**: a platform dashboard (aggregates), an institute dashboard (branches,
subscription and usage, setup checklist, activity) and a branch dashboard (identity, status, configuration, team). No invented metrics, no
placeholders posing as data, no write endpoints.

**Status:** see [`VERIFICATION.md`](./VERIFICATION.md).

## What a user sees

| Role | Lands on | Contains |
| --- | --- | --- |
| Platform administrator (`SUPER_ADMIN`) | `/platform/dashboard` | institute, branch and subscription **counts** (by status and by plan), what needs attention (past due / lapsed / paused, trials ending, institutes with no subscription), shortcuts. No institute is named. |
| Institute administrator (`owner`) | `/institute/dashboard` | branch counts and overview, institute profile, subscription and plan usage (Module 07 services — no price), setup checklist, recent activity, shortcuts. May open any branch's dashboard. |
| Branch administrator (`admin`) | `/branch/dashboard` | their branch: status, team size, identity and contact, effective settings and where each comes from, activity, shortcuts. Nothing institute-wide. |
| Tutor / student / parent | `/dashboard` | the existing placeholder — no administrator dashboard, no data |

`/dashboard` is the entry: it asks the server which dashboard applies and navigates there. A dashboard that is not for the caller shows a plain
"not for your role" explanation with a link back — never a redirect, so routing cannot loop.

## Documents

| Document | Contents |
| --- | --- |
| [ARCHITECTURE.md](./ARCHITECTURE.md) | audit of what exists, gaps and the minimum change for each, dashboard types, routing, layering, decisions, and **§9 as built** (files, states, what testing changed) |
| [METRICS.md](./METRICS.md) | every metric: meaning, source, scope, unavailable state, test; the setup-checklist rules |
| [ACCESS_MATRIX.md](./ACCESS_MATRIX.md) | permissions, role → dashboard, what each dashboard may contain, endpoint matrix, ignored inputs, isolation guarantees and their tests |
| [API.md](./API.md) | the four `GET` endpoints, every DTO, status codes, what the server never does |
| [TESTING.md](./TESTING.md) | the test inventory by layer, how to run it, the mutation check, the browser verification procedure |
| [VERIFICATION.md](./VERIFICATION.md) | evidence per area (PASS / FAIL / NOT IMPLEMENTED), commands and results, follow-ups outside this module |

## Sprints

| Sprint | Theme | Commit |
| --- | --- | --- |
| 01 | Audit and architecture (docs) | `79500f3` |
| 02 | Dashboard service layer, permissions, DTOs | `c770e71` |
| 03 | Role-aware routing (API resolver, client entry, guards) | `3a7141d` |
| 04 | Dashboard layout kit, shared components, navigation honesty | `72d5e7d` |
| 05 | Institute dashboard | `deb59ee` |
| 06 | Branch dashboard | `50a0cf5` |
| 07 | Platform dashboard | `537c9a7` |
| 08 | Refresh control, honest states, accessibility fixes | `2618299` |
| 09 | Security, performance, mutation and browser verification; typed DTOs; PWA rule | `5a8e835` |
| 10 | Full verification and documentation | see `git log` |

Two small fixes to **shared** code that the Sprint 09 security suite surfaced were handled in separate sessions and merged afterwards: a
disallowed CORS origin is now a `403` (was `500`), and the JWT handling rejects a not-yet-valid token (`401`, was `500`) and a token whose id
claim is not a string ObjectId.

## Not in this module

Student / tutor / parent / batch management, attendance, fees, exams, analytics, notifications, charts, an institute-profile editor, an
institutes list screen, and an audit-log service. Where a dashboard would point at one of them, the shortcut is shown disabled with the reason.
