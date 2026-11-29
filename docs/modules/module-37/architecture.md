# Module 37 — Payment Records System Architecture

## 1. Scope & Strict Architecture Boundaries
- **Scope:** Manual/offline payment recording (`cash`, `upi`, `bank_transfer`, `cheque`, `card`, `other`), multi-installment allocations, unique server-generated printable receipts, verification queue (`pending_verification` -> `confirmed` / `rejected`), reversals, maker-checker corrections, full/partial refunds, reconciliation, search & formula-safe exports.
- **No Online Gateway Simulation:** Never integrates Stripe/Razorpay or simulates online settlements. Bank transfers, cheques, and manual reference submissions explicitly enter `pending_verification` and do NOT credit fee balances until confirmed by authorized staff!
- **SaaS Separation:** Completely isolated from DIKSHA platform SaaS subscription billing (Modules 39–40).

---

## 2. Payment Verification & Financial Consistency Rules

| Payment Method | Initial Status | Balance Credited Immediately? | Verification Rule |
|---|---|---|---|
| `cash`, `card` (in-person POS counter) | `confirmed` | **Yes** (`applyVerifiedPaymentAllocationsToFee`) | Direct counter collection by authorized staff |
| `upi`, `bank_transfer`, `cheque`, `other` | `pending_verification` (unless explicitly confirmed by `payment.verify` holder for counter verified entry? **No**: require explicit verification step for `bank_transfer` and `cheque` cleanly, and support `pending_verification` -> `confirm` for `upi`/`other` too!) | **No** (outstanding balance stays unchanged until verified!) | Staff holding `payment.verify` confirms or rejects (`rejected` leaves fee untouched) |

- **Allocations Integrity:**
  - Every `Payment` targets a single `StudentFee` within the same `instituteId` and `studentId` (server verified).
  - Supports explicit installment allocation array OR deterministic FIFO allocation across unpaid installments (by `installmentNumber` ascending).
  - Strictly blocks overpayment (`totalAllocatedMinor <= studentFee.outstandingAmountMinor` & per-installment `amountMinor <= installment.outstandingAmountMinor`).
  - Pending payments reserve NO balance mutation until confirmed; on `confirm`, allocations re-validate remaining `outstandingAmountMinor` against concurrent payments so two simultaneous pending payments cannot over-allocate!

---

## 3. Data Models (Tenant-Scoped via `tenantScope`)

1. **`Payment`** (`payments`):
   - `instituteId` (immutable), `branchId`, `studentId` (immutable), `studentFeeId` (immutable), `academicSessionId`, `batchId`.
   - `receiptNumber` (`RCP-YYYYMM-NNNNNN`, server-generated atomically via `PaymentReceiptCounter`, unique per `(instituteId, receiptNumber)`).
   - `amountMinor` (safe integer > 0), `refundedAmountMinor` (default 0), `currency` (default `'INR'`).
   - `paymentMethod`: `'cash' | 'upi' | 'bank_transfer' | 'cheque' | 'card' | 'other'`.
   - `receivedAt`, `recordedAt`, `referenceNumber`, `remarks`, `internalNotes`.
   - `status`: `'recorded' | 'pending_verification' | 'confirmed' | 'rejected' | 'reversed' | 'refunded' | 'partially_refunded'`.
   - `collectedBy`, `verifiedBy`, `verifiedAt`, `rejectedBy`, `rejectedAt`, `rejectionReason`, `reversedBy`, `reversedAt`, `reversalReason`, `replacesPaymentId`, `idempotencyKey` (sparse unique per institute!).
2. **`PaymentAllocation`** (`payment_allocations`):
   - `instituteId`, `paymentId`, `studentFeeId`, `installmentId`, `amountMinor`, `status` (`'pending' | 'applied' | 'reversed' | 'cancelled'`).
3. **`PaymentRefund`** (`payment_refunds`):
   - `instituteId`, `branchId`, `paymentId`, `studentFeeId`, `studentId`, `amountMinor`, `refundMethod`, `reason`, `status` (`'requested' | 'approved' | 'rejected' | 'processed'`), `requestedBy`, `approvedBy`, `approvedAt`, `rejectedBy`, `rejectedAt`, `rejectionReason`, `processedBy`, `processedAt`, `refundReference`, `manualTransferNotice`.
4. **`PaymentAuditLog`** (`payment_audit_logs`):
   - Immutable append-only audit log (`action`: `'PAYMENT_RECORDED' | 'PAYMENT_CONFIRMED' | 'PAYMENT_REJECTED' | 'PAYMENT_REVERSED' | 'CORRECTION_REQUESTED' | 'CORRECTION_APPROVED' | 'CORRECTION_REJECTED' | 'REFUND_REQUESTED' | 'REFUND_APPROVED' | 'REFUND_REJECTED' | 'REFUND_PROCESSED' | 'RECEIPT_REPRINTED'`, `beforeSnapshot`, `afterSnapshot`, `reason`, `actorId`, `occurredAt`).
5. **`PaymentReceiptCounter`** (`payment_receipt_counters`):
   - Atomic sequence counter keyed on `(instituteId, periodKey: 'YYYYMM')` using `findOneAndUpdate(..., { $inc: { seq: 1 } }, { upsert: true, new: true })`.

---

## 4. RBAC & Permissions (`PAYMENT_*`)

- **`INSTITUTE_ADMIN` (`owner`):** All payment permissions (`payment.record`, `payment.read`, `payment.verify`, `payment.reverse`, `payment.correct_request`, `payment.correct_approve`, `payment.refund_request`, `payment.refund_approve`, `payment.refund_process`, `payment.export`, `payment.reconcile`).
- **`BRANCH_ADMIN` (`admin`):** Scoped to `branchGrants` (`payment.record`, `payment.read`, `payment.verify`, `payment.correct_request`, `payment.refund_request`, `payment.export`, `payment.reconcile`). Approval of corrections/refunds & reversals stay at `INSTITUTE_ADMIN` level (maker-checker separation!).
- **`TUTOR` (`teacher`) & `SUPER_ADMIN`:** Zero student payment access (`403`).
- **`STUDENT` / `PARENT`:** `payment.read_own` ONLY (`/api/payments/me`, `/api/payments/children/:studentId`, printable receipt view for own/child payments, zero `internalNotes`).

---

## 5. REST API Surface (`/api/payments`)
- Recording & Queries: `POST /`, `GET /`, `GET /:id`, `GET /students/:studentId/history`, `GET /me`, `GET /children/:studentId`, `GET /export`
- Receipts: `GET /:id/receipt`, `POST /:id/receipt/reprint`
- Verification, Reversal & Corrections: `POST /:id/confirm`, `POST /:id/reject`, `POST /:id/reverse`, `POST /:id/corrections`, `GET /corrections`, `POST /corrections/:correctionId/approve`, `POST /corrections/:correctionId/reject`
- Refunds: `POST /:id/refunds`, `GET /refunds`, `POST /refunds/:refundId/approve`, `POST /refunds/:refundId/reject`, `POST /refunds/:refundId/process`
- Reconciliation: `GET /reconciliation`
