# Modules 46–50 release plan

Baseline `f48bfe5` has local verification through Module 45. The archive’s implementation requirements guide this release. DIKSHA uses a same-origin React/Vite PWA and Express API backed by PostgreSQL.

| Module | Implementation | Acceptance evidence |
| --- | --- | --- |
| 46 · Security hardening | Review browser, session, tenant, file, billing, and PostgreSQL boundaries. Add shared authentication rate limits, explicit origin checks, response headers, and production log redaction. Audit dependencies and tracked credential patterns. | Focused HTTP tests, dependency audit, and the existing RBAC, billing, file and PWA regressions. |
| 47 · Performance optimization | Measure the compiled JavaScript served with the landing page. Split authenticated routes, set an entry graph budget, bound PostgreSQL pool/timeouts, and use indexed queries for maintenance tasks. | Compare baseline and release builds, exercise route loading and offline access, and verify the query/latency checks. |
| 48 · Reliability and DevOps | Validate production configuration, use a separate migration invocation and read-only startup schema check, expose liveness/readiness and role-protected operational status, recover scheduler execution, and make shutdown bounded. Extend CI and document recovery. | Start the production entry point against isolated infrastructure, verify migrations and health, and perform an isolated database restore drill. |
| 49 · Testing and QA | Tie risk areas to existing suites and add focused tests for the release changes. Exercise six browser roles, responsive themes, keyboard access, and installed PWA/offline data boundaries. | Full PostgreSQL suite, lint, build, release checks, and Chromium evidence. |
| 50 · Production launch and deployment | Provide a same-origin deployment package, canonical public metadata and crawler rules, public support information, legal drafts for review, release notes, and smoke, deployment and recovery procedures. | Candidate boot and smoke results in isolation. Live infrastructure, DNS/TLS, backup policy, payment accounts, and legal approval require release-owner evidence. |

Work starts with security controls and the release server foundation so the full regression can run against the final database migration. Client optimization and launch surfaces follow. Release verification will record results and the live launch gates in this document.

## Trust boundaries and regression coverage

| Boundary | Release control | Where it is checked |
| --- | --- | --- |
| Browser to API and identity (01–06, 08) | Same-origin application, canonical-origin CORS, cross-site mutation guard, host-only Secure production cookies, signed sessions, atomic password reset, and hashed PostgreSQL throttle buckets | `tests/integration/auth.*`, `tests/security/cors.origin.test.js`, `tests/api/releaseReadiness.test.js` |
| Institute, branch, student and guardian records (07–18, 41–44) | Server-resolved identity, role and object-level checks, PostgreSQL tenant foreign keys, private cache policy, verified host routing, and suspension/password/session revocation | RBAC and tenant-isolation suites, `tests/security/subscription.rls.test.js`, `tests/api/platformOperations.test.js` |
| Files, communications, learning and personal browser storage (19–25) | File policy and signed access, account-scoped saved PDFs, network-only APIs, and cleanup across logout and service-worker upgrades | File and PWA security suites, `tests/e2e/release.cjs` |
| Assessments, grading, results and reports (26–35) | Tenant-scoped scheduled writes, due-work indexes, mutation concurrency checks, and protected reports | Assessment/attempt/evaluation/result APIs and the scheduling smoke test |
| Institute fees and DIKSHA billing (36–40, 45) | Separate ledgers, exact minor units, signed webhooks, idempotent capture, and guarded installment status updates | Fees, payments, checkout and platform analytics suites |
| Runtime, data and release (46–50) | Bounded PostgreSQL pool, verified TLS, separate migration/runtime roles, private operational metrics, health probes, response headers, and a tested recovery procedure | `tools/release-drill.sh`, `server/scripts/smoke-release.js`, GitHub CI |

The cross-institute background sweeps are read-side worker entry points for due announcements, assessments, assignments, attempts, evaluations and study materials. Each transition carries the candidate’s institute ID into a tenant-scoped write. The maintained guard allowlist covers those six worker files and continues to reject unlisted bypasses.

The historical secret scan records four reviewed false positives as exact fingerprints. They are a test sentinel, a public application-server key, a mock subscription string and a source comment. The ignore file does not suppress future occurrences in other commits or files.

## Release candidate evidence

| Check | Isolated result |
| --- | --- |
| PostgreSQL regression | `npm --prefix server test` exited 0 with 2,162 passed, zero failed and zero skipped. |
| Schema and source | `npm run lint`, `npm --prefix client run lint`, `npm --prefix server run verify:postgres` and `git diff --check` exited 0. The schema verifier checked 85 domain tables. |
| Dependencies | The server and client npm audits each reported zero known vulnerabilities at verification time. |
| Browser build | `npm --prefix client run build` and `node tools/check-release-assets.cjs` exited 0. The landing page's 16 static JavaScript chunks totaled 235,889 bytes gzipped against a 307,200-byte budget. The Module 45 entry file alone was 454.64 kB gzipped. The current entry file is 50.47 kB gzipped. |
| Read-only performance sample | In the local seeded demo, the due-announcement query used `release_announcements_schedule` and executed in 0.030 ms. After one warm-up, 20 serial loopback requests per route measured p95 of 2.2 ms for `/api/live`, 1.2 ms for `/api/ready` and 2.3 ms for `/`. |
| Chromium | `tests/e2e/release.cjs` exited 0 for owner, branch admin, tutor, student, parent and platform admin. The test covered 390, 834 and 1,440 px landing widths, Light/Dark/System, automated WCAG AA rules, keyboard navigation, service-worker-controlled offline navigation, PDF viewing from the offline cache and cleanup on sign-out. |
| Production-mode image and restore | The image built successfully. Running its extracted app files with Node 24 and PostgreSQL 16.16 verified hostname-checked database TLS, separate database roles, startup, the HTTP smoke suite, platform bootstrap and Secure session cookies, graceful shutdown, and restoration of a fixture and the migration ledger. The workspace's Docker VFS storage exhausted disk space during the combined-container drill. CI runs the full `tools/release-drill.sh` against the image and PostgreSQL containers. |

The implementation is recorded in `076b071`, `1bd958a` and `84a0c14` with consolidated Git history across the five modules. The local tag `v1.0.0-rc.1` identifies the release candidate and its verification record. The landing page retains a colorful product showcase. The authenticated UI uses neutral surfaces with understated status and navigation accents. The new `/support` page and public metadata are part of the candidate.

## Live launch gates

| Evidence | Status |
| --- | --- |
| Hosted staging and production, canonical domain and ingress, provider PostgreSQL/stored-file capacity, and verified custom-host certificate | Requires the selected infrastructure and operator access |
| Recovery email, approved support contact, enabled storage and payment account credentials, staging delivery/reconciliation and production legal review | Requires the provider accounts and release-owner approval |
| Provider backup retention, a recorded production backup and isolated provider restore, monitoring destinations, approved release window and rollback authority | Requires the infrastructure and release owners |
| Combined-container CI check and realistic concurrent attendance, assessment and billing workloads | Requires a GitHub Actions result and an authorized staging environment with representative data |
| Read-only smoke against the live HTTPS hostname and the recorded rollout | Follows authorized deployment |

See `docs/deployment/production-release.md` for the actions and `docs/deployment/privacy-terms-draft.md` for legal review.
