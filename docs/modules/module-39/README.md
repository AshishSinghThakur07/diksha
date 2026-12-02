# Module 39 — SaaS billing and invoices

Institute owners can prepare a renewal invoice from **Subscription → Subscription billing**. The platform administrator can prepare and inspect invoices for an institute from its platform subscription page. Invoice creation reads the current Module 07 subscription and paid INR plan. It snapshots the plan, billing cycle, amount, buyer, supplier, tax components, and the period being renewed.

One open or paid invoice can exist for each subscription, plan, and quoted period. Repeated issuance returns the existing invoice. A platform administrator can void an open invoice once its live checkout and reconciliation exceptions have cleared. Module 40 issues the sequential tax invoice number and service dates when a verified payment renews the subscription. Paid invoices are downloadable as PDFs.

Set the server's `DIKSHA_BILLING_NAME`, `DIKSHA_BILLING_ADDRESS`, `DIKSHA_BILLING_GSTIN`, `DIKSHA_BILLING_SAC`, and `DIKSHA_BILLING_GST_BPS` for the supplier. The GST rate is in basis points, so 18% is `1800`. Estimates use half-up rounding in paise for each applicable tax component. The billing state and supplier registration determine whether the invoice displays CGST with SGST or UTGST, or IGST.

Domestic INR renewals use `saas_invoices` and `saas_invoice_sequences`. Student fee collections stay in the institute fee and receipt ledger. Free plans, trials, and plan changes use Module 07's existing workflows.

| Route | Access |
| --- | --- |
| `GET /api/saas-billing/invoices` | Institute owner or platform administrator. Up to 50 recent invoices. |
| `POST /api/saas-billing/invoices` | Institute owner or platform administrator. Body contains billing `address`, `stateCode`, and optional `gstin`. |
| `GET /api/saas-billing/invoices/:id` | Institute owner or platform administrator. |
| `GET /api/saas-billing/invoices/:id/pdf` | Institute owner or platform administrator. Paid invoices only. |
| `POST /api/saas-billing/invoices/:id/void` | Platform administrator. Open invoices only. |

Platform requests use the existing `X-Institute-Id` selection. Institute owners are scoped to their own institute regardless of that header.
