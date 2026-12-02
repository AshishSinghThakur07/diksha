# Module 38 — Online student fee collection

Students and linked guardians can pay an assigned fee in INR from **Fees**. The server takes the amount from the current Module 36 balance and creates a 30-minute Razorpay Payment Link for the full amount. Checkout can be resumed with the same link while it is active. Razorpay hosts the payment form.

Payment changes the balance after a verified `payment_link.paid` webhook. Settlement uses the Module 37 receipt counter, payment records, and FIFO allocation across Module 36 installments. The payment, allocations, balances, receipt, and audit record commit together. The portal shows recent confirmed receipts. Manual collections and adjustments use the same PostgreSQL ledger locks as online settlement.

The online checkout and capture tables record the provider reference, captured amount, status, and any reconciliation reason. They hold no card, bank, or UPI credentials. If an order becomes stale and the full capture cannot be applied, the institute owner can find it under **Fees → Online Payments**. After a full refund is processed in the institute's Razorpay dashboard, the owner records its refund ID. DIKSHA verifies the processed refund against the original payment before closing the exception.

## Configuration

Set `RAZORPAY_FEE_ACCOUNTS` in server secrets to a JSON object keyed by the institute's 24-character ID. Each value has `accountId`, `keyId`, `keySecret`, and `webhookSecret`. Use the institute's own merchant account, distinct keys, and a distinct webhook secret. Validate credentials using Razorpay Test Mode before switching to live credentials. Keep webhook credentials in place until old links and webhook retries have cleared.

Register `payment_link.paid` for that account on `POST /api/payment-webhooks/razorpay/fees/:instituteId`. Razorpay signs the original JSON bytes in `X-Razorpay-Signature`. The API verifies the account, signature, checkout reference, link ID, and amounts. A given provider capture changes a ledger at most once. [Razorpay Payment Link webhook format](https://razorpay.com/docs/webhooks/payment-links/)

## API

| Route | Access and payload |
| --- | --- |
| `POST /api/fee-checkouts/:feeId/checkout` | Student for their own fee with `{}`. Guardian sends `{ "studentId": "…" }` for a linked child. Returns a hosted URL, expiry, and server-derived quote. |
| `GET /api/fee-checkouts/review` | Institute owner reads up to 100 latest unresolved captures for the institute. |
| `POST /api/fee-checkouts/review/:checkoutId/:paymentReference/refund` | Institute owner submits `{ "refundReference": "rfnd_…" }` for an unmatched capture. |

Payment links apply to the full quoted balance. Use Module 37 for manual installment payments. Refund verification here covers unmatched captures that have never credited the student ledger.
