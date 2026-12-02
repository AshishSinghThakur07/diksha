// server/src/services/fees/feePaymentIntegration.service.js
// Clean Integration Boundary Reserved for Module 37 (Payment Records System).
// Keeps Fee obligation ledgers synchronized in integer minor units without duplicating payment storage in Module 36.

const FeeInstallment = require('../../models/FeeInstallment');
const { INSTALLMENT_STATUSES } = FeeInstallment;
const StudentFee = require('../../models/StudentFee');
const { STUDENT_FEE_STATUSES } = StudentFee;
const AppError = require('../../utils/AppError');
const { assertSafeNonNegativeInt } = require('../../fees/calculations');
const { toOid, withFeeLedgerLock } = require('./feeAccess.service');
const { deriveInstallmentStatus, recomputeAndSaveStudentFeeBalances } = require('./feeInstallment.service');

/**
 * Apply confirmed payment allocations (minor units) against specific FeeInstallment rows and reconcile StudentFee.
 * Intended strictly for Module 37 payment verification/recording workflows.
 */
const applyVerifiedPaymentAllocationsToFee = async ({
  instituteId,
  studentFeeId,
  allocations = [],
  actorUserId = null,
  now = new Date(),
}) => {
  if (!instituteId || !studentFeeId) {
    throw AppError.badRequest('instituteId and studentFeeId are required.');
  }
  const instId = toOid(instituteId);
  const feeId = toOid(studentFeeId);

  const fee = await StudentFee.findOne({ _id: feeId, archivedAt: null }).byTenant(instId).lean();
  if (!fee) {
    throw AppError.notFound('Target student fee not found.');
  }
  if (fee.status === STUDENT_FEE_STATUSES.CANCELLED) {
    throw AppError.conflict('Cannot apply payment allocation to a cancelled fee.');
  }

  let totalNewPaymentMinor = 0;
  for (const alloc of allocations) {
    const amountMinor = assertSafeNonNegativeInt(alloc?.amountMinor, 'Allocation amountMinor');
    if (amountMinor <= 0) {
      throw AppError.badRequest('Each payment allocation must be greater than zero minor units.');
    }
    totalNewPaymentMinor += amountMinor;
  }

  if (totalNewPaymentMinor > (fee.outstandingAmountMinor || 0)) {
    throw AppError.conflict(
      `Allocated payment (${totalNewPaymentMinor}) exceeds outstanding fee balance (${fee.outstandingAmountMinor}).`,
      { code: 'OVERPAYMENT_NOT_ALLOWED' }
    );
  }

  for (const alloc of allocations) {
    const installmentId = toOid(alloc.installmentId);
    const amountMinor = assertSafeNonNegativeInt(alloc.amountMinor, 'Allocation amountMinor');

    const inst = await FeeInstallment.findOne({
      _id: installmentId,
      studentFeeId: feeId,
      archivedAt: null,
    })
      .byTenant(instId)
      .lean();
    if (!inst) {
      throw AppError.notFound(`Fee installment ${String(installmentId)} not found for this fee.`);
    }
    if (amountMinor > (inst.outstandingAmountMinor || 0)) {
      throw AppError.conflict(
        `Allocation (${amountMinor}) exceeds installment #${inst.installmentNumber} outstanding balance (${inst.outstandingAmountMinor}).`,
        { code: 'INSTALLMENT_OVERPAYMENT_NOT_ALLOWED' }
      );
    }

    const nextPaid = (inst.paidAmountMinor || 0) + amountMinor;
    const derived = deriveInstallmentStatus({
      amountMinor: inst.amountMinor,
      penaltyMinor: inst.penaltyMinor,
      waivedPenaltyMinor: inst.waivedPenaltyMinor,
      paidAmountMinor: nextPaid,
      dueDate: inst.dueDate,
      now,
    });

    const updatedInst = await FeeInstallment.findOneAndUpdate(
      { _id: inst._id, paidAmountMinor: inst.paidAmountMinor },
      {
        $set: {
          paidAmountMinor: nextPaid,
          outstandingAmountMinor: derived.outstandingAmountMinor,
          status: derived.status,
          ...(actorUserId ? { updatedBy: toOid(actorUserId) } : {}),
        },
      },
      { new: true }
    )
      .byTenant(instId)
      .lean();

    if (!updatedInst) {
      throw AppError.conflict('Concurrent payment allocation conflict on installment.');
    }
  }

  const nextFeePaid = (fee.paidAmountMinor || 0) + totalNewPaymentMinor;
  await StudentFee.updateOne(
    { _id: feeId },
    {
      $set: {
        paidAmountMinor: nextFeePaid,
        ...(actorUserId ? { updatedBy: toOid(actorUserId) } : {}),
      },
    }
  ).byTenant(instId);

  return recomputeAndSaveStudentFeeBalances({
    instituteId: instId,
    studentFeeId: feeId,
    actorUserId,
    now,
  });
};

/**
 * Reverse previously allocated payment credits upon payment reversal or refund in Module 37.
 */
const reversePaymentAllocationsFromFee = async ({
  instituteId,
  studentFeeId,
  allocations = [],
  actorUserId = null,
  now = new Date(),
}) => {
  const instId = toOid(instituteId);
  const feeId = toOid(studentFeeId);

  const fee = await StudentFee.findOne({ _id: feeId, archivedAt: null }).byTenant(instId).lean();
  if (!fee) {
    throw AppError.notFound('Target student fee not found.');
  }

  let totalReversedMinor = 0;
  for (const alloc of allocations) {
    const amountMinor = assertSafeNonNegativeInt(alloc?.amountMinor, 'Reversal amountMinor');
    if (amountMinor <= 0) continue;
    const installmentId = toOid(alloc.installmentId);

    const inst = await FeeInstallment.findOne({
      _id: installmentId,
      studentFeeId: feeId,
      archivedAt: null,
    })
      .byTenant(instId)
      .lean();
    if (!inst) {
      throw AppError.notFound(`Fee installment ${String(installmentId)} not found.`);
    }
    if (amountMinor > (inst.paidAmountMinor || 0)) {
      throw AppError.conflict('Reversal exceeds paid amount on installment.');
    }

    const nextPaid = inst.paidAmountMinor - amountMinor;
    const derived = deriveInstallmentStatus({
      amountMinor: inst.amountMinor,
      penaltyMinor: inst.penaltyMinor,
      waivedPenaltyMinor: inst.waivedPenaltyMinor,
      paidAmountMinor: nextPaid,
      dueDate: inst.dueDate,
      now,
    });

    await FeeInstallment.updateOne(
      { _id: inst._id },
      {
        $set: {
          paidAmountMinor: nextPaid,
          outstandingAmountMinor: derived.outstandingAmountMinor,
          status: derived.status,
          ...(actorUserId ? { updatedBy: toOid(actorUserId) } : {}),
        },
      }
    ).byTenant(instId);

    totalReversedMinor += amountMinor;
  }

  const nextFeePaid = Math.max(0, (fee.paidAmountMinor || 0) - totalReversedMinor);
  await StudentFee.updateOne(
    { _id: feeId },
    {
      $set: {
        paidAmountMinor: nextFeePaid,
        ...(actorUserId ? { updatedBy: toOid(actorUserId) } : {}),
      },
    }
  ).byTenant(instId);

  return recomputeAndSaveStudentFeeBalances({
    instituteId: instId,
    studentFeeId: feeId,
    actorUserId,
    now,
  });
};

const getFeeReconciliationState = async ({ instituteId, studentFeeId }) => {
  const instId = toOid(instituteId);
  const feeId = toOid(studentFeeId);
  const [fee, installments] = await Promise.all([
    StudentFee.findOne({ _id: feeId }).byTenant(instId).lean(),
    FeeInstallment.find({ studentFeeId: feeId, archivedAt: null, status: { $ne: INSTALLMENT_STATUSES.CANCELLED } })
      .byTenant(instId)
      .lean(),
  ]);
  if (!fee) throw AppError.notFound('Student fee not found.');

  const sumPrincipal = installments.reduce((s, i) => s + (i.amountMinor || 0), 0);
  const sumPenalty = installments.reduce((s, i) => s + (i.penaltyMinor || 0), 0);
  const sumWaived = installments.reduce((s, i) => s + (i.waivedPenaltyMinor || 0), 0);
  const sumPaid = installments.reduce((s, i) => s + (i.paidAmountMinor || 0), 0);
  const sumOutstanding = installments.reduce((s, i) => s + (i.outstandingAmountMinor || 0), 0);

  const expectedNetPrincipal = Math.max(0, (fee.originalAmountMinor || 0) - (fee.concessionAmountMinor || 0));
  const isPrincipalConsistent = fee.status === STUDENT_FEE_STATUSES.CANCELLED || sumPrincipal === expectedNetPrincipal;
  const isBalanceConsistent =
    fee.status === STUDENT_FEE_STATUSES.CANCELLED ||
    (sumPenalty === fee.penaltyAmountMinor &&
      sumWaived === fee.waivedPenaltyMinor &&
      sumPaid === fee.paidAmountMinor &&
      sumOutstanding === fee.outstandingAmountMinor);

  return {
    studentFeeId: String(fee._id),
    status: fee.status,
    isConsistent: isPrincipalConsistent && isBalanceConsistent,
    expectedNetPrincipal,
    sumPrincipal,
    feeOutstandingMinor: fee.outstandingAmountMinor,
    installmentsOutstandingMinor: sumOutstanding,
  };
};

module.exports = {
  applyVerifiedPaymentAllocationsToFee: (input) => withFeeLedgerLock(() => applyVerifiedPaymentAllocationsToFee(input)),
  reversePaymentAllocationsFromFee: (input) => withFeeLedgerLock(() => reversePaymentAllocationsFromFee(input)),
  getFeeReconciliationState,
};
