# Platform operations and workspace identity

| Module | Screen | What it covers |
| --- | --- | --- |
| 41 · DIKSHA Super Admin | `/platform/dashboard`, `/platform/audit`, `/platform/configuration` | Open the directory and subscription administration, revoke an institute’s existing sessions, and review administrative history. Configure DNS challenge validity and aggregate usage collection with an audit reason. |
| 42 · Institute Control | `/platform/institutes` | Search and filter institutes. Review lifecycle, owners, usage, and subscription eligibility. Apply plan overrides and change status with an audit reason. |
| 43 · Domain Management | `/dashboard/branding` or institute detail | Register one public subdomain per institute, copy DNS records, renew expired challenges, verify ownership and HTTPS, and disconnect the hostname. |
| 44 · White Label and Branding | `/dashboard/branding` or institute detail | Preview or reset the display name, accent, logo and favicon. Branding appears on the dashboard, verified-host home and sign-in, student and parent payment receipts, and attendance reports. |
| 45 · SaaS Analytics | `/platform/analytics` | Review collections, GST, refunds, subscription mix, recurring revenue, growth, retention, churn, trial conversions and aggregate engagement. Export the monthly financial series as CSV. |

## Access and data

Platform administrators manage institutes and see platform analytics and audit history. Owners on eligible plans can update branding and choose tenant-scoped public images from the file service. Legacy logo URLs continue to work. Platform administrators can help with branding settings while file uploads remain an institute-owner operation. Active logo and favicon references must be detached before their files can be removed. SaaS tax invoices use DIKSHA’s legal seller information.

Suspension, archiving, and explicit revocation invalidate issued institute sessions. Reactivation requires an active owner, an eligible subscription, and usage within effective limits. It leaves previously revoked sessions expired. Module 07 entitlements govern capacity. New batch and plan-storage limits are optional for existing plans. The institute’s configured storage quota still applies. PostgreSQL rejects updates and deletes to audit events.

## Analytics definitions

- **Collections and refunds** use paid SaaS invoices and recorded gateway refund resolutions tied to SaaS invoices. Months and date filters use UTC. Amounts and the monthly financial CSV use INR paise. Student fee payments and refund records are tracked separately.
- **MRR and ARR** use current INR catalog prices for subscriptions in effective active status at active customer institutes. ARR annualizes monthly prices and includes full yearly prices. MRR divides ARR by 12 and rounds to a paise. These are current recurring contract estimates. The collections date filter selects historical activity.
- **Growth and retention** use institute registrations and paid-invoice activity. A returning customer paid before the selected period and again during it. Churn counts prior paying institutes with a recorded expiration or cancellation in the period and without an active period ending on or after the report boundary.
- **Trial conversion** follows trial-start events in the selected period and counts cohort subscriptions with a paid invoice by the period end.
- **Engagement** stores a daily marker per institute and feature for successful authenticated reads in classes, learning, assessments, and fees. It collects no user identifier. Collection is off by default, disabling it clears stored markers, and retention is 90 UTC days. The platform report suppresses results with fewer than five institutes for a feature.

## Custom domain deployment

1. Set `DIKSHA_PUBLIC_HOSTS` to the comma-separated canonical SPA and API hostnames, and `DIKSHA_CUSTOM_DOMAIN_TARGET` to the ingress hostname you operate.
2. Route approved workspace hostnames through that ingress. Serve the SPA and `/api` on the same HTTPS origin, preserve the original validated `Host` header through the reverse proxy, and provision a publicly trusted certificate covering each custom hostname. Configure the ingress to reject unknown hosts. The proxy should honor the API's `Cache-Control: no-store` responses.
3. Ask the institute owner to add the provided `TXT` record at `_diksha-verification.<workspace-host>` and the `CNAME` record pointing the workspace host directly to the configured ingress. After DNS propagation, select **Verify domain**.
4. Open the workspace once it shows **HTTPS ready**. Sessions are host-scoped. A user must belong to the verified institute to sign in on its hostname. Platform admin access uses a canonical DIKSHA host.

An unverified TXT challenge expires after 72 hours by default. Platform settings can change the validity period for newly issued challenges. Use **Renew DNS challenge** after expiration and replace the TXT value before verifying again. DIKSHA periodically rechecks verified hosts and stops serving workspace access if a certificate expires or verification is more than 48 hours old. Ingress configuration and certificate issuance are handled by the deployment’s domain provider.

## Verification

`npm --prefix server run verify:postgres` applies the migrations and verifies the platform tables. With an isolated PostgreSQL server set in `TEST_DATABASE_URL`, `NODE_ENV=test node --test tests/api/platformOperations.test.js` checks access, auditing, domain verification with controlled DNS and TLS responses, branding, and the analytics export.

The reconciliation in commits `442a61f` and `61d86d5` passed all 2,157 backend tests, client and server lint, and the production build. Chromium checks covered six roles, desktop and mobile appearance, session revocation, platform settings, analytics exports, and logo upload and reset. Live DNS and TLS activation requires deployment configuration.

An isolated PostgreSQL report check used 1,200 generated institutes and 7,200 paid invoices. Totals matched the fixture. Across 12 measured runs after warm-up, median report time was 74 ms and the slowest run was 114 ms.
