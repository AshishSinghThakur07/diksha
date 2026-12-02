# Platform operations and workspace identity

| Module | Screen | What it covers |
| --- | --- | --- |
| 41 · Institute controls | `/platform/institutes` | Search by institute name or slug, filter by status, review active branches and users, open subscription management, and change workspace access with a reason. |
| 42 · Custom domains | `/dashboard/branding` or institute detail | Register one public subdomain per institute, copy DNS records, verify ownership and HTTPS, and disconnect the hostname. |
| 43 · White-label branding | `/dashboard/branding` or institute detail | Preview and save the institute display name, accent color, and optional HTTPS logo. Branding appears inside the app and on the custom domain’s home and sign-in pages. |
| 44 · SaaS analytics | `/platform/analytics` | Report paid subscription invoices by month with net, GST, and gross collections. The current subscription mix uses Module 07’s effective status. |
| 45 · Audit log | `/platform/audit` | Review lifecycle, custom domain, and branding changes with institute and event filters. Institute details link directly to that institute’s history. |

## Access and data

Platform administrators manage institutes and see platform analytics and audit history. Owners manage their institute’s identity. Signed-in members can read their institute’s branding. A suspended, inactive, pending, or archived institute cannot establish a session or access protected APIs with an existing session. Platform administrators can restore a suspended institute from the main DIKSHA host. Archiving in the directory has no restore action. Status changes include the prior status and a reason. PostgreSQL rejects updates and deletes to individual audit events.

Analytics uses Module 39’s paid subscription invoice records. It reports dates in UTC and amounts in INR. The CSV includes paid invoice counts and values in paise. Student fee transactions from Module 38 are outside the report. The date filter selects collections history. Subscription counts reflect the current state of active institutes.

## Custom domain deployment

1. Set `DIKSHA_PUBLIC_HOSTS` to the comma-separated canonical SPA and API hostnames, and `DIKSHA_CUSTOM_DOMAIN_TARGET` to the ingress hostname you operate.
2. Route approved workspace hostnames through that ingress. Serve the SPA and `/api` on the same HTTPS origin, preserve the original validated `Host` header through the reverse proxy, and provision a publicly trusted certificate covering each custom hostname. Configure the ingress to reject unknown hosts. The proxy should honor the API's `Cache-Control: no-store` responses.
3. Ask the institute owner to add the provided `TXT` record at `_diksha-verification.<workspace-host>` and the `CNAME` record pointing the workspace host directly to the configured ingress. After DNS propagation, select **Verify domain**.
4. Open the workspace once it shows **HTTPS ready**. Sessions are host-scoped. A user must belong to the verified institute to sign in on its hostname. Platform admin access uses a canonical DIKSHA host.

The verification request checks all three requirements. Failed validation shows the current step. DIKSHA periodically rechecks verified hosts, and stops serving workspace access if a certificate expires or verification is more than 48 hours old. Ingress configuration and certificate issuance are handled by the deployment's domain provider.

## Verification

`npm --prefix server run verify:postgres` applies the migrations and verifies the platform tables. With an isolated PostgreSQL server set in `TEST_DATABASE_URL`, `NODE_ENV=test node --test tests/api/platformOperations.test.js` checks access, auditing, domain verification with controlled DNS and TLS responses, branding, and the analytics export.
