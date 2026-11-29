# Module 36 — Fee Management System Architecture

## 1. Domain Scope & Separation of Concerns

- **Module 36 Scope:** Institute-level student fees (`FeeStructure`, `StudentFee`, `FeeInstallment`, `FeeAdjustment`), assignment workflows, installment schedules, concessions/scholarships with approval trails, and deterministic idempotent late-fee evaluation & waivers.
- **Strict Boundaries:**
  - **Module 37 Boundary:** Manual/offline payment recording, payment receipts, payment allocations, refunds, and reversals belong strictly to Module 37. Module 36 exposes clean integration helper methods (`recomputeStudentFeeTotals`, `applyPaymentCreditsToInstallments`) and tracks `paidAmountMinor` / `outstandingAmountMinor` initialized at `0` / `payableAmountMinor` without duplicating payment tables.
  - **Modules 39–40 Separation:** DIKSHA SaaS subscription billing uses Module 07 (`Plan`, `Subscription`) and never mixes with institute student fee ledgers.

---

## 2. Integer Minor-Unit Monetary Strategy

All monetary values are persisted and computed exclusively in **integer minor units** (e.g., paise for `INR` where `10000 = INR 100.00`, `Math.round` / integer division with remainder allocated cleanly to installments so `sum(installment.amountMinor) === fee.originalAmountMinor` at all times):
- Zero IEEE-754 floating-point drift.
- Percentage calculations (concessions, late fees) store integer basis points (`percentageBps`, where `1000` bps = `10.00%`) or validated percentage values converted via exact integer rounding (`Math.round((baseMinor * pct) / 100)`), capped strictly so `concessionAmountMinor <= originalAmountMinor`.

---

## 3. Data Models (Tenant-Scoped via `tenantScope`)

1. **`FeeStructure`** (`fee_structures`):
   - `instituteId` (immutable), `branchId` (optional `null` = institute-wide), `academicSessionId` (required), `name`, `structureCode` (unique per institute when active/draft/inactive), `description`.
   - `applicableCourseIds[]`, `applicableBatchIds[]`, `frequency` (`one_time | recurring`), `recurrenceInterval` (`null | monthly | quarterly | half_yearly | annual`).
   - `components[]`: `{ componentType: 'registration'|'admission'|'tuition'|'examination'|'laboratory'|'transport'|'miscellaneous', label, amountMinor, isOptional }`.
   - `totalAmountMinor` (sum of mandatory + optional or configured total), `mandatoryAmountMinor` (computed sum of non-optional components), `currency` (default from `Institute.settings.currency` `'INR'`).
   - `installmentConfig`: `{ enabled, count, dueDates[], splitRatios[], lateFeePolicy: { enabled, feeType: 'fixed'|'percentage', amountMinor, percentage, graceDays } }`.
   - `status`: `'draft' | 'active' | 'inactive' | 'archived'`, `version`, audit fields.

2. **`StudentFee`** (`student_fees`):
   - `instituteId`, `branchId`, `studentId`, `academicSessionId`, `batchId`, `feeStructureId`.
   - `feeSnapshot`: Immutable frozen snapshot taken at assignment time (`name`, `structureCode`, `version`, `frequency`, `components[]`, `lateFeePolicy`) so subsequent edits to `FeeStructure` NEVER mutate historical student obligations.
   - `currency`, `originalAmountMinor`, `concessionAmountMinor`, `penaltyAmountMinor`, `payableAmountMinor` (`original - concession + penalty`), `paidAmountMinor` (default `0`), `outstandingAmountMinor` (`max(0, payable - paid)`).
   - `status`: `'pending' | 'partially_paid' | 'paid' | 'overdue' | 'waived' | 'cancelled' | 'archived'`.
   - Unique partial index `{ instituteId: 1, studentId: 1, feeStructureId: 1, academicSessionId: 1 }` (`partialFilterExpression: { archivedAt: null, status: { $nin: ['cancelled', 'archived'] } }`) to enforce duplicate-assignment prevention even under concurrent requests.

3. **`FeeInstallment`** (`fee_installments`):
   - `instituteId`, `branchId`, `studentFeeId`, `studentId`, `installmentNumber`, `label`.
   - `amountMinor`, `penaltyMinor`, `waivedPenaltyMinor`, `paidAmountMinor`, `outstandingAmountMinor` (`max(0, amountMinor + penaltyMinor - waivedPenaltyMinor - paidAmountMinor)`).
   - `dueDate`, `graceEndsAt`, `status` (`'pending' | 'partially_paid' | 'paid' | 'overdue' | 'waived' | 'cancelled'`).
   - `lateFeeRuleKey` / `lateFeeAppliedAt` ensuring deterministic, single-application idempotency per installment cycle.

4. **`FeeAdjustment`** (`fee_adjustments`):
   - `instituteId`, `branchId`, `studentFeeId`, `installmentId` (optional), `studentId`.
   - `adjustmentType`: `'concession_fixed' | 'concession_percentage' | 'scholarship' | 'discount' | 'special_adjustment' | 'late_fee' | 'late_fee_waiver'`.
   - `percentage` (when percentage-based), `amountMinor`, `reason`, `approvalStatus`: `'pending' | 'approved' | 'rejected' | 'applied'`.
   - `beforeSnapshot`, `afterSnapshot`, `idempotencyKey` (sparse unique per institute for late-fee idempotency), `requestedBy`, `approvedBy`, `approvedAt`, `rejectedBy`, `rejectedAt`, `rejectionReason`.

---

## 4. RBAC & Object-Level Authorization Matrix

| Role | Fee Permissions & Scope |
|---|---|
| `INSTITUTE_ADMIN` (`owner`) | All institute fee permissions: `fee_structure.manage`, `fee_structure.read`, `fee.assign`, `fee.read`, `fee.manage_installments`, `fee.concession_request`, `fee.concession_approve`, `fee.late_fee_manage`. |
| `BRANCH_ADMIN` (`admin`) | Same operations strictly restricted to `branchGrants` (`branchId` in granted branches or institute-wide structure reads). Concession approval restricted unless granted; Wait — `BRANCH_ADMIN` may hold `fee.concession_request` and branch-scoped `fee.assign`/`fee.manage_installments` while `fee.concession_approve` stays `INSTITUTE_ADMIN` & `BRANCH_ADMIN` (configurable approval separation: creator cannot self-approve pending requests when two-person rule enforced or explicitly documented!). Let's give `BRANCH_ADMIN` branch-scoped fee ops (`fee.concession_request`, `fee.late_fee_manage`, `fee.assign`, `fee.manage_installments`, `fee_structure.manage`, `fee.read`) and keep `fee.concession_approve` for `INSTITUTE_ADMIN` so maker-checker governance is cleanly testable! Wait — let's double check requirement D & G: "Owner: Full authorized institute financial access. Admin: Manage fee structures and assignments according to permissions." Having `fee.concession_approve` held by `INSTITUTE_ADMIN` (and requester cannot approve their own pending request or admin requests -> owner approves) is awesome maker-checker security! |
| `TUTOR` (`teacher`) | **Zero** fee permissions by default (no fee navigation link, `403` on all `/api/fees/*` endpoints). |
| `STUDENT` | `fee.read_own` ONLY (`/api/fees/me`, own summary & installments; never other students). |
| `PARENT` | `fee.read_own` ONLY (`/api/fees/children/:studentId`, active `StudentGuardian` verified; `404` on unlinked/peer). |
| `SUPER_ADMIN` | **Zero** access to private institute student fee ledgers (`403`). |

---

## 5. REST API Surface (`/api/fees`)

- **Fee Structures:** `POST /structures`, `GET /structures`, `GET /structures/:id`, `PATCH /structures/:id`, `POST /structures/:id/activate`, `POST /structures/:id/deactivate`, `POST /structures/:id/archive`
- **Student Fees & Assignment:** `POST /assignments`, `POST /assignments/preview`, `POST /assignments/bulk`, `GET /student-fees`, `GET /student-fees/:id`, `GET /students/:studentId/summary`, `PATCH /student-fees/:id` (permitted metadata/due adjustments), `POST /student-fees/:id/cancel`
- **Installments & Late Fees:** `GET /installments`, `GET /installments/overdue`, `GET /installments/upcoming`, `PUT /student-fees/:id/installments`, `POST /installments/:installmentId/evaluate-late-fee`, `POST /installments/evaluate-late-fees`
- **Concessions & Adjustments:** `POST /student-fees/:id/concessions`, `POST /adjustments/:adjustmentId/approve`, `POST /adjustments/:adjustmentId/reject`, `POST /student-fees/:id/late-fee-waivers`, `GET /student-fees/:id/adjustments`
- **Student / Parent Self-Service:** `GET /me`, `GET /children/:studentId`

---

## 6. 10-Sprint Development Plan (Module 36)

1. Pre-development audit & workflow architecture (`docs/audits/module-01-to-35-audit.md`, `docs/modules/module-36/architecture.md`)
2. Mongoose models, minor-unit math utilities, indexes & 4-file RBAC sync
3. Fee structure backend validators, CRUD/lifecycle service & APIs
4. Student fee assignment, preview, duplicate protection & snapshot creation APIs
5. Installment customization, scheduling, upcoming & overdue query APIs
6. Concessions/scholarships approval workflow & idempotent late-fee / waiver logic
7. Admin Fee Management frontend dashboard, structure editor, bulk assign preview & concession queue
8. Student & Parent fee dashboards (`/dashboard/fees`)
9. RBAC hardening, `parentPortal` activation, Module 37 integration boundary & security test suite
10. Scale/accuracy integration tests, documentation & Verification Sprint + Architecture Audit
