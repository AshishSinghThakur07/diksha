# DIKSHA production release runbook

Use the tested same-origin image with the platform’s approved HTTPS ingress and PostgreSQL provider. Record the release owner, infrastructure owner, commit, image digest, release window, and approval in the deployment record.

## Configure and verify in staging

1. Use Node 24, PostgreSQL 16 for parity with the release drill, and independent settings and credentials for staging and production. Build with `docker build -t diksha-release:candidate .`. Run `bash tools/release-drill.sh` to exercise the image, verified PostgreSQL TLS, the runtime and migration roles, and dump restoration using generated records.
2. Create a database owner for migrations and a separate login role for the API. Point `DIRECT_DATABASE_URL` to the direct owner connection for `node scripts/postgres-migrate.js`. Give the API only `DATABASE_URL` for the runtime connection. Run `server/scripts/runtime-grants.sql` as the schema owner with `psql -v runtime_role=<role>` after migrations. The runtime role can read the migration ledger and append audit events. Both production connections must verify database TLS and its hostname.
3. Set `CLIENT_URL` to the canonical HTTPS origin and generate an independent `JWT_SECRET` of at least 32 characters. Keep parameters in the deployment secret store. Set `TRUST_PROXY` only for the proxy IPs or CIDRs dedicated to the ingress. Preserve the validated original Host header. Configure `DIKSHA_PUBLIC_HOSTS` and `DIKSHA_CUSTOM_DOMAIN_TARGET` before accepting verified institute domains.
4. Serve the SPA and API from the image with `DIKSHA_SERVE_CLIENT=true`. Use `GET /api/live` for process liveness and `GET /api/ready` before routing traffic. Allow at least 30 seconds for termination. Enable `DIKSHA_WORKERS` on one replica and set it to `false` on additional API replicas. Size `PG_POOL_MAX × replica count` within provider connection limits and leave capacity for migrations and backups.
5. Provide the verified support email through `DIKSHA_SUPPORT_EMAIL`. Configure SMTP with all of `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, and `MAIL_FROM` for password recovery. Confirm delivery and TLS in staging. Confirm Cloudinary storage or approved private PostgreSQL file storage capacity. Enable configured payment accounts only after testing signed webhooks, GST details, and reconciliations with non-live credentials.
6. Run `node scripts/bootstrap-platform.js` once against the migrated target using `DIKSHA_BOOTSTRAP_EMAIL` and `DIKSHA_BOOTSTRAP_NAME`. Pipe the initial password from the approved secret store to standard input. The command stops if a platform administrator already exists. Delete the bootstrap variables from the deployment configuration and restrict platform access at the ingress or via the organization’s identity controls. Use a fresh production database without demo accounts.
7. Run lint, the PostgreSQL and browser suites in CI, the dependency and secret scans, and the following read-only smoke command against staging. Validate module 43 provisioning with an actual staging hostname and TLS certificate.

```bash
node server/scripts/smoke-release.js https://staging.example.org
```

## Back up and deploy

1. Confirm the provider backup or point-in-time recovery is current. Record the restore point and verify a restore into an isolated database before the production migration. Keep dumps off the application container and restrict backup access because student and financial records are included.
2. Schedule the migration and release window. Pause writes if the migration or provider requires it and run the migrations as the schema owner against the authorized target. Reapply runtime grants. Keep the previous app version running until the new image passes readiness where the migration compatibility allows it.
3. Deploy the tested image digest using the approved platform mechanism. Check readiness before moving traffic, then run the read-only smoke script on the canonical hostname. Verify allowed origins, TLS, host-only Secure cookies, routing of authenticated pages, and error rates. Repeat a harmless tenant isolation check using approved staging test accounts. Record the live URL, release tag or commit, provider rollout evidence, and operator.

## Recover and respond

- **Bad image or application regression**. Stop the rollout and route traffic to the last approved compatible image. Confirm readiness and check the affected workflow in staging. Check migration compatibility before changing the running version.
- **Migration fails**. Keep the application on the compatible image and inspect the migration logs using the request or rollout identifier. The migration transaction rolls back on error. If production data needs restoration, have the database owner approve and lead recovery to a separate target first. Compare schema versions, row counts, and critical invoices before switching traffic.
- **Increased errors or rate limiting**. Check readiness, available database connections and logs. A platform administrator can read `GET /api/platform/operations` for process uptime, request errors, rate limits and pool pressure. Use request IDs to correlate server errors. Provider alert routing and named on-call ownership must be present before launch.
- **Credential or data incident**. Restrict access, preserve redacted evidence, and have the security owner rotate affected credentials and invalidate sessions. Have the release and privacy owners decide notifications and recovery based on the incident.

Pause launch if CI, live DNS/TLS, actual provider restore, billing configuration, approved support, privacy and terms review, or operator sign-off is outstanding. The acceptance tests use isolated resources and test identities.
