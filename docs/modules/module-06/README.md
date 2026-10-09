# Module 06 — Branch Management

Adds the Branch domain beneath an Institute: create/list/view/edit branches, lifecycle (active / suspended /
archived), branch membership (branch administrators and tutors), branch settings with inheritance, an
active-branch switcher, and the UI to manage all of it.

**Status: PASS** — 280/280 tests, 20/20 mutation checks caught, lint + build clean. See [`VERIFICATION.md`](./VERIFICATION.md) for the report, the security review and the issue log (including two out-of-scope findings that are tracked separately).

## Documents

| Document | Contents |
| --- | --- |
| [ARCHITECTURE.md](./ARCHITECTURE.md) | Audit of the repo, how the brief maps to MERN, layering, decisions |
| [DATA_MODEL.md](./DATA_MODEL.md) | Branch schema, indexes, lifecycle, settings inheritance, migration |
| [AUTHORIZATION.md](./AUTHORIZATION.md) | Roles, permissions, matrix, status gates, branch selection |
| [API.md](./API.md) | REST endpoints, request/response shapes, error semantics |
| [TESTING.md](./TESTING.md) | How to run tests, what is covered, adversarial scenarios |
| [VERIFICATION.md](./VERIFICATION.md) | Final PASS/FAIL report, issues, known limitations |

## Sprints

| Sprint | Theme |
| --- | --- |
| 01 | Domain audit & architecture (docs) |
| 02 | Branch data model, tenant-scope guard, migration, test infrastructure |
| 03 | RBAC foundation, CRUD & service layer |
| 04 | Profile / address / contact + form component |
| 05 | Status & lifecycle |
| 06 | Branch membership & admin foundation |
| 07 | Settings & inheritance |
| 08 | UI, navigation, switcher |
| 09 | Security, tenant/branch isolation, UX hardening |
| 10 | Full testing, integration, final verification |

## Running

```bash
cd server && npm test        # integration + security tests (spins up an in-memory MongoDB)
cd server && npm run lint
cd client && npm run build
```

Tests need a `mongod` binary. The runner uses a locally installed MongoDB when it finds one (on `PATH`, under `Program Files/MongoDB/Server/*` on Windows, or the path in `MONGOMS_SYSTEM_BINARY`); otherwise `mongodb-memory-server` downloads one on first run (several hundred MB). Set `TEST_MONGODB_URI` to run against an existing MongoDB instead.
