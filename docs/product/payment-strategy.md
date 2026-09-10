# Payment & Subscription Strategy

> **Note:** This is a conceptual architecture. NOT implemented in Module 00.

## SaaS Model
- The Platform charges Institutes (B2B). End users (students/parents) do not pay the platform directly.

## Plan Tiers
1. **Free:** Limited features, limited students.
2. **Starter:** Basic features for small centers.
3. **Professional:** Advanced features, increased limits.
4. **Enterprise:** Custom limits, dedicated support, custom domain.

## Feature Gating
- `plan_id` resides on the `institutes` table.
- Feature flags are resolved and checked server-side to prevent unauthorized access.

## Payment Considerations for India
- **Gateway:** Razorpay (Recommended).
- **Methods supported:** UPI, Net Banking, Credit/Debit Cards.
- **Compliance:** GST compliance is mandatory for all invoices.

## Subscription Management
- Support for plan selection, upgrade/downgrade, renewal, and cancellation.
- Billing cycles: Monthly and Annual options.
- Grace period mechanisms for failed recurring payments.

## Invoice Generation
- Generated monthly or annually.
- Downloadable as PDF.
- Must include GSTIN and valid tax breakdowns.

## Usage Tracking
- Track metrics mapped to plan limits: Student count, Storage used, SMS/API calls.

## Data Retention
- Define policies for data retention after a subscription ends or is cancelled.

## Database Design Hints
Required tables for the future:
- `plans`
- `subscriptions`
- `invoices`
- `usage_records`
