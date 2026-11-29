# Module 36 — Fee Management System

Module 36 provides institute-isolated student fee configuration, cohort fee assignment with frozen snapshots, custom/multi-part installment schedules, maker-checker concessions, deterministic idempotent late fees, and role-scoped admin/student/parent dashboards.

## Core Design Principles

1. **Integer Minor Units Only:** All monetary amounts are validated, persisted, and summed strictly as non-negative safe integers in minor units (`*Minor`, e.g., paise for `INR` where `10000 = INR 100.00`) inside `server/src/fees/calculations.js`.
2. **Immutable Historical Snapshots:** When a `FeeStructure` is assigned to a student (`StudentFee`), a frozen `feeSnapshot` captures the assigned version, components, and late-fee policy. Later edits to the `FeeStructure` bump `version` without rewriting existing student obligations.
3. **Maker-Checker Financial Governance:**
   - `INSTITUTE_ADMIN` (`owner`) holds full institute fee operations including `fee.concession_approve`.
   - `BRANCH_ADMIN` (`admin`) manages granted-branch fee assignments, installment schedules, late-fee waivers, and concession requests (`fee.concession_request`), but cannot approve concessions (`403`).
   - `TUTOR` (`teacher`) and `SUPER_ADMIN` hold zero access to student fee ledgers (`403`).
   - `STUDENT` (`/api/fees/me`) and active linked `PARENT` (`/api/fees/children/:studentId`) hold `fee.read_own` read access only.
4. **Deterministic Late-Fee Idempotency:** Late fees use atomic conditional updates keyed by `lateFeeRuleKey = "late_fee:<studentFeeId>:<installmentNumber>"` and sparse unique `(instituteId, idempotencyKey)` inside `FeeAdjustment` so neither concurrent API triggers nor repeated scheduler sweeps (`feeLateFeeScheduler.js`) double-charge penalties.
5. **Strict Domain Boundary:** Modules 36 handles institute fee obligations cleanly and exposes `feePaymentIntegration.service.js` (`applyVerifiedPaymentAllocationsToFee`, `reversePaymentAllocationsFromFee`, `getFeeReconciliationState`) for **Module 37 Payment Records**, never mixing institute student fees with DIKSHA SaaS subscription revenue (Modules 39–40).

## REST API Surface (`/api/fees`)

- **Structures:** `POST /structures`, `GET /structures`, `GET /structures/:id`, `PATCH /structures/:id`, `POST /structures/:id/activate`, `POST /structures/:id/deactivate`, `POST /structures/:id/archive`
- **Assignments & Ledgers:** `POST /assignments`, `POST /assignments/preview`, `POST /assignments/bulk`, `GET /student-fees`, `GET /student-fees/:id`, `GET /students/:studentId/summary`, `PATCH /student-fees/:id`, `POST /student-fees/:id/cancel`
- **Installments:** `GET /installments`, `GET /installments/overdue`, `GET /installments/upcoming`, `PUT /student-fees/:id/installments`, `PATCH /installments/:id/due-date`
- **Concessions & Late Fees:** `POST /student-fees/:id/concessions`, `POST /adjustments/:id/approve`, `POST /adjustments/:id/reject`, `GET /adjustments`, `GET /student-fees/:id/adjustments`, `POST /installments/evaluate-late-fees`, `POST /installments/:id/evaluate-late-fee`, `POST /installments/:id/waive-late-fee`
- **Student / Parent Portal:** `GET /me`, `GET /children/:studentId`

## Known Limitations

- Bulk student assignment targets up to `500` students per request to bound single-request execution cleanly.
- Payment records, receipt generation, and refund workflows reside in **Module 37**; prior to Module 37 completion, `paidAmountMinor` initializes to `0` and `recentPayments` returns `[]`.
