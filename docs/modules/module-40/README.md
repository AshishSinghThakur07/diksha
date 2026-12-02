# Module 40 — SaaS checkout and subscription renewal

An institute owner pays the current Module 39 renewal invoice using a hosted Razorpay Payment Link. The SaaS checkout uses DIKSHA's merchant credentials. The order amount comes from the saved invoice, including GST.

A signed capture for the expected amount settles the invoice and renews its Module 07 subscription for one quoted monthly or yearly interval. An early payment extends the existing period and a late payment within the renewal window restarts it at capture. Renewal, the `SUBSCRIPTION_RENEWED` event, invoice numbering, and capture settlement commit in one PostgreSQL transaction. A cancel request, plan change, or conflicting renewal that makes the quote stale routes any capture to platform review. Repeated webhook deliveries are idempotent.

Set `RAZORPAY_SAAS_ACCOUNT` in server secrets to a single JSON object with `accountId`, `keyId`, `keySecret`, and `webhookSecret`. Use a separate DIKSHA merchant account and secret from all fee accounts. Configure that account to send `payment_link.paid` to `POST /api/payment-webhooks/razorpay/saas`. Check both flows in Razorpay Test Mode before enabling live payment.

| Route | Access |
| --- | --- |
| `POST /api/saas-billing/invoices/:id/checkout` | Institute owner or platform administrator. Starts or resumes payment for the currently renewable invoice. |
| `GET /api/saas-billing/review` | Platform administrator. Up to 100 latest unmatched SaaS captures for the selected institute. |
| `POST /api/saas-billing/review/:checkoutId/:paymentReference/refund` | Platform administrator verifies a processed `refundReference` for an unmatched payment. |

Use the platform institute subscription page to reconcile an unmatched capture. Process the refund in the DIKSHA Razorpay account, then verify its refund ID in the app. This flow renews an existing paid subscription per invoice. Recurring card or UPI mandates and refunds for already-settled SaaS renewals are outside this workflow.

Run `npm --prefix server test -- billing.checkout` with `TEST_DATABASE_URL` set to a dedicated test database. The tests cover real PostgreSQL and HTTP routes with a simulated Razorpay API and signed webhooks.
