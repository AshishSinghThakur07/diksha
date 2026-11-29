// server/src/fees/calculations.js
// Pure deterministic integer minor-unit calculations for Module 36 (Fee Management System).
// All monetary math operates exclusively in integer minor units (e.g., paise for INR).

const assertSafeNonNegativeInt = (value, label = 'Amount') => {
  const num = Number(value);
  if (!Number.isSafeInteger(num) || num < 0) {
    throw new RangeError(`${label} must be a non-negative safe integer in minor units.`);
  }
  return num;
};

/** Convert major decimal currency (e.g. 1250.5) cleanly to integer minor units (125050). */
const toMinorUnits = (majorAmount) => {
  const num = Number(majorAmount);
  if (!Number.isFinite(num) || num < 0) {
    throw new RangeError('Major amount must be a non-negative finite number.');
  }
  return Math.round(num * 100);
};

/** Convert integer minor units to 2-decimal display number / formatted string without altering ledgers. */
const fromMinorUnits = (minorAmount) => {
  const num = Number(minorAmount || 0);
  if (!Number.isFinite(num)) return 0;
  return Number((num / 100).toFixed(2));
};

const formatCurrencyMinor = (minorAmount, currency = 'INR') => {
  const major = fromMinorUnits(minorAmount);
  try {
    return new Intl.NumberFormat('en-IN', {
      style: 'currency',
      currency: currency || 'INR',
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(major);
  } catch {
    return `${currency || 'INR'} ${major.toFixed(2)}`;
  }
};

/**
 * Sum fee structure component amounts cleanly in integer minor units.
 * Returns both totalAmountMinor (all components) and mandatoryAmountMinor (non-optional components).
 */
const summarizeFeeComponents = (components = []) => {
  let totalAmountMinor = 0;
  let mandatoryAmountMinor = 0;

  for (const comp of components) {
    const amt = assertSafeNonNegativeInt(comp?.amountMinor ?? 0, 'Component amount');
    totalAmountMinor += amt;
    if (!comp?.isOptional) {
      mandatoryAmountMinor += amt;
    }
  }

  return { totalAmountMinor, mandatoryAmountMinor };
};

/**
 * Split `totalMinor` into `count` integer minor-unit shares whose exact sum equals `totalMinor`.
 * Remainder paise distribute 1 unit each across the earliest installments deterministically.
 */
const allocateEqualInstallments = (totalMinor, count) => {
  const total = assertSafeNonNegativeInt(totalMinor, 'Total minor amount');
  const n = Number(count);
  if (!Number.isInteger(n) || n < 1 || n > 60) {
    throw new RangeError('Installment count must be an integer between 1 and 60.');
  }
  const base = Math.floor(total / n);
  const remainder = total % n;
  const shares = [];
  for (let i = 0; i < n; i += 1) {
    shares.push(base + (i < remainder ? 1 : 0));
  }
  return shares;
};

/** Compute percentage-based discount or fee safely in integer minor units, capped at baseMinor when requested. */
const computePercentageMinor = (baseMinor, percentage, { capAtBase = false } = {}) => {
  const base = assertSafeNonNegativeInt(baseMinor, 'Base minor amount');
  const pct = Number(percentage);
  if (!Number.isFinite(pct) || pct < 0 || pct > 100) {
    throw new RangeError('Percentage must be between 0 and 100.');
  }
  const raw = Math.round((base * pct) / 100);
  return capAtBase ? Math.min(base, raw) : raw;
};

/** Deterministic late-fee calculator respecting fixed or percentage policy & outstanding installment balance. */
const computeLateFeeMinor = ({ baseAmountMinor, policy = {} }) => {
  const base = assertSafeNonNegativeInt(baseAmountMinor, 'Installment outstanding minor amount');
  if (!policy || !policy.enabled || base <= 0) return 0;
  if (policy.feeType === 'fixed') {
    return assertSafeNonNegativeInt(policy.amountMinor ?? 0, 'Fixed late fee');
  }
  if (policy.feeType === 'percentage') {
    return computePercentageMinor(base, Number(policy.percentage ?? 0), { capAtBase: false });
  }
  return 0;
};

/** Compute canonical StudentFee balance & derived status from integer fields. */
const computeStudentFeeBalances = ({
  originalAmountMinor = 0,
  concessionAmountMinor = 0,
  penaltyAmountMinor = 0,
  waivedPenaltyMinor = 0,
  paidAmountMinor = 0,
  hasOverdueInstallment = false,
  isCancelled = false,
  isArchived = false,
}) => {
  const orig = assertSafeNonNegativeInt(originalAmountMinor, 'originalAmountMinor');
  const conc = Math.min(orig, assertSafeNonNegativeInt(concessionAmountMinor, 'concessionAmountMinor'));
  const pen = assertSafeNonNegativeInt(penaltyAmountMinor, 'penaltyAmountMinor');
  const waived = Math.min(pen, assertSafeNonNegativeInt(waivedPenaltyMinor, 'waivedPenaltyMinor'));
  const paid = assertSafeNonNegativeInt(paidAmountMinor, 'paidAmountMinor');

  const netPenaltyMinor = pen - waived;
  const payableAmountMinor = Math.max(0, orig - conc + netPenaltyMinor);
  const outstandingAmountMinor = Math.max(0, payableAmountMinor - paid);

  let status = 'pending';
  if (isArchived) {
    status = 'archived';
  } else if (isCancelled) {
    status = 'cancelled';
  } else if (payableAmountMinor === 0 && orig > 0 && conc >= orig) {
    status = 'waived';
  } else if (outstandingAmountMinor === 0 && payableAmountMinor >= 0) {
    status = payableAmountMinor === 0 ? 'waived' : 'paid';
  } else if (hasOverdueInstallment) {
    status = 'overdue';
  } else if (paid > 0 && outstandingAmountMinor > 0) {
    status = 'partially_paid';
  }

  return {
    originalAmountMinor: orig,
    concessionAmountMinor: conc,
    penaltyAmountMinor: pen,
    waivedPenaltyMinor: waived,
    netPenaltyMinor,
    payableAmountMinor,
    paidAmountMinor: paid,
    outstandingAmountMinor,
    status,
  };
};

module.exports = {
  assertSafeNonNegativeInt,
  toMinorUnits,
  fromMinorUnits,
  formatCurrencyMinor,
  summarizeFeeComponents,
  allocateEqualInstallments,
  computePercentageMinor,
  computeLateFeeMinor,
  computeStudentFeeBalances,
};
