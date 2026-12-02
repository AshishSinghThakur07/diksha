// server/src/services/fees/feeAdjustment.service.js
// Concessions, Scholarships, Maker-Checker Approvals, Deterministic Idempotent Late Fees & Waivers (Module 36 Sprint 6).

const FeeAdjustment = require('../../models/FeeAdjustment');
const { ADJUSTMENT_TYPES, CONCESSION_ADJUSTMENT_TYPES, APPROVAL_STATUSES } = FeeAdjustment;
const FeeInstallment = require('../../models/FeeInstallment');
const { INSTALLMENT_STATUSES } = FeeInstallment;
const StudentFee = require('../../models/StudentFee');
const { STUDENT_FEE_STATUSES } = StudentFee;
const { computeLateFeeMinor, computePercentageMinor } = require('../../fees/calculations');
const AppError = require('../../utils/AppError');
const {
  PERMISSIONS,
  toOid,
  withFeeLedgerLock,
  requireFeeInstituteContext,
  assertStaffFeeRole,
  assertBranchWritable,
  buildBranchReadFilter,
} = require('./feeAccess.service');
const { loadScopedStudentFee } = require('./studentFeeAssignment.service');
const { deriveInstallmentStatus, recomputeAndSaveStudentFeeBalances } = require('./feeInstallment.service');

const captureFeeSnapshotState = (fee) => ({
  originalAmountMinor: fee.originalAmountMinor,
  concessionAmountMinor: fee.concessionAmountMinor,
  penaltyAmountMinor: fee.penaltyAmountMinor,
  waivedPenaltyMinor: fee.waivedPenaltyMinor,
  payableAmountMinor: fee.payableAmountMinor,
  paidAmountMinor: fee.paidAmountMinor,
  outstandingAmountMinor: fee.outstandingAmountMinor,
  status: fee.status,
});

const requestConcession = async ({ access, studentFeeId, rawBody }) => {
  assertStaffFeeRole(access, PERMISSIONS.FEE_CONCESSION_REQUEST);
  const { instituteId } = await requireFeeInstituteContext(access, PERMISSIONS.FEE_CONCESSION_REQUEST);

  const fee = await loadScopedStudentFee({ access, instituteId, studentFeeId, forWrite: true });
  if (fee.status === STUDENT_FEE_STATUSES.CANCELLED) {
    throw AppError.conflict('Cannot apply concession to a cancelled student fee.');
  }

  const remainingPrincipal = Math.max(
    0,
    (fee.originalAmountMinor || 0) - (fee.concessionAmountMinor || 0) - (fee.paidAmountMinor || 0)
  );
  if (remainingPrincipal <= 0) {
    throw AppError.conflict('No unpaid fee principal remains for concession.', {
      code: 'NO_ELIGIBLE_PRINCIPAL',
    });
  }

  let requestedMinor = 0;
  let percentage = null;
  if (rawBody.adjustmentType === ADJUSTMENT_TYPES.CONCESSION_PERCENTAGE) {
    percentage = Number(rawBody.percentage);
    requestedMinor = computePercentageMinor(fee.originalAmountMinor, percentage, { capAtBase: true });
    requestedMinor = Math.min(requestedMinor, remainingPrincipal);
  } else {
    requestedMinor = Number(rawBody.amountMinor);
  }

  if (requestedMinor <= 0 || requestedMinor > remainingPrincipal) {
    throw AppError.badRequest(
      `Concession amount (${requestedMinor}) cannot exceed remaining eligible principal (${remainingPrincipal}).`,
      { code: 'CONCESSION_EXCEEDS_PAYABLE' }
    );
  }

  const actorId = toOid(access.userId);
  const studentId = fee.studentId?._id ? fee.studentId._id : fee.studentId;

  const adjustment = await FeeAdjustment.create({
    instituteId,
    branchId: fee.branchId || null,
    studentFeeId: fee._id,
    studentId,
    adjustmentType: rawBody.adjustmentType,
    percentage,
    amountMinor: requestedMinor,
    reason: rawBody.reason,
    approvalStatus: APPROVAL_STATUSES.PENDING,
    beforeSnapshot: captureFeeSnapshotState(fee),
    requestedBy: actorId,
    createdBy: actorId,
  });

  return adjustment.toObject();
};

const applyConcessionAcrossInstallments = async ({ instituteId, studentFeeId, concessionMinor, actorId, now }) => {
  const installments = await FeeInstallment.find({
    studentFeeId: toOid(studentFeeId),
    archivedAt: null,
    status: { $ne: INSTALLMENT_STATUSES.CANCELLED },
  })
    .byTenant(instituteId)
    .sort({ installmentNumber: -1 }) // Apply reductions backwards from latest installment first
    .lean();

  let remainingToReduce = concessionMinor;
  for (const inst of installments) {
    if (remainingToReduce <= 0) break;
    const paidMinor = inst.paidAmountMinor || 0;
    const netPenalty = Math.max(0, (inst.penaltyMinor || 0) - (inst.waivedPenaltyMinor || 0));
    // Paid money may cover penalty first, ensure principal >= max(0, paidMinor - netPenalty)
    const minPrincipalFloor = Math.max(0, paidMinor - netPenalty);
    const reducible = Math.max(0, (inst.amountMinor || 0) - minPrincipalFloor);
    if (reducible <= 0) continue;

    const delta = Math.min(reducible, remainingToReduce);
    const nextAmountMinor = inst.amountMinor - delta;
    const derived = deriveInstallmentStatus({
      amountMinor: nextAmountMinor,
      penaltyMinor: inst.penaltyMinor,
      waivedPenaltyMinor: inst.waivedPenaltyMinor,
      paidAmountMinor: paidMinor,
      dueDate: inst.dueDate,
      isWaived: nextAmountMinor === 0 && netPenalty === 0 && paidMinor === 0,
      now,
    });

    await FeeInstallment.updateOne(
      { _id: inst._id },
      {
        $set: {
          amountMinor: nextAmountMinor,
          outstandingAmountMinor: derived.outstandingAmountMinor,
          status: derived.status,
          updatedBy: toOid(actorId),
        },
      }
    ).byTenant(instituteId);

    remainingToReduce -= delta;
  }
};

const approveConcession = async ({ access, adjustmentId }) => {
  assertStaffFeeRole(access, PERMISSIONS.FEE_CONCESSION_APPROVE);
  const { instituteId } = await requireFeeInstituteContext(access, PERMISSIONS.FEE_CONCESSION_APPROVE);

  const existing = await FeeAdjustment.findOne({ _id: toOid(adjustmentId) })
    .byTenant(instituteId)
    .lean();
  if (!existing) {
    throw AppError.notFound('Fee adjustment not found.');
  }
  if (!CONCESSION_ADJUSTMENT_TYPES.includes(existing.adjustmentType)) {
    throw AppError.badRequest('Only concession/scholarship requests support approval transitions.');
  }

  const fee = await loadScopedStudentFee({
    access,
    instituteId,
    studentFeeId: existing.studentFeeId,
    forWrite: true,
  });
  if (fee.status === STUDENT_FEE_STATUSES.CANCELLED) throw AppError.conflict('Cannot apply concession to a cancelled student fee.');

  const remainingPrincipal = Math.max(
    0,
    (fee.originalAmountMinor || 0) - (fee.concessionAmountMinor || 0) - (fee.paidAmountMinor || 0)
  );
  if (existing.amountMinor > remainingPrincipal) {
    throw AppError.conflict(
      `Approved concession (${existing.amountMinor}) exceeds current remaining principal (${remainingPrincipal}).`,
      { code: 'CONCESSION_EXCEEDS_PAYABLE' }
    );
  }

  const now = new Date();
  const actorId = toOid(access.userId);
  const claimed = await FeeAdjustment.findOneAndUpdate(
    { _id: existing._id, approvalStatus: APPROVAL_STATUSES.PENDING },
    {
      $set: {
        approvalStatus: APPROVAL_STATUSES.APPROVED,
        approvedBy: actorId,
        approvedAt: now,
      },
    },
    { new: true }
  )
    .byTenant(instituteId)
    .lean();

  if (!claimed) {
    throw AppError.conflict('This concession request has already been processed.', {
      code: 'ADJUSTMENT_ALREADY_PROCESSED',
    });
  }

  await StudentFee.updateOne(
    { _id: fee._id },
    {
      $inc: { concessionAmountMinor: existing.amountMinor },
      $set: { updatedBy: actorId },
    }
  ).byTenant(instituteId);

  await applyConcessionAcrossInstallments({
    instituteId,
    studentFeeId: fee._id,
    concessionMinor: existing.amountMinor,
    actorId,
    now,
  });

  const updatedFee = await recomputeAndSaveStudentFeeBalances({
    instituteId,
    studentFeeId: fee._id,
    actorUserId: actorId,
    now,
  });

  const finalizedAdjustment = await FeeAdjustment.findOneAndUpdate(
    { _id: existing._id },
    {
      $set: {
        beforeSnapshot: captureFeeSnapshotState(fee),
        afterSnapshot: captureFeeSnapshotState(updatedFee),
      },
    },
    { new: true }
  )
    .byTenant(instituteId)
    .lean();

  return {
    adjustment: finalizedAdjustment,
    studentFee: updatedFee,
  };
};

const rejectConcession = async ({ access, adjustmentId, reason }) => {
  assertStaffFeeRole(access, PERMISSIONS.FEE_CONCESSION_APPROVE);
  const { instituteId } = await requireFeeInstituteContext(access, PERMISSIONS.FEE_CONCESSION_APPROVE);

  const existing = await FeeAdjustment.findOne({ _id: toOid(adjustmentId) })
    .byTenant(instituteId)
    .lean();
  if (!existing) {
    throw AppError.notFound('Fee adjustment not found.');
  }
  await loadScopedStudentFee({
    access,
    instituteId,
    studentFeeId: existing.studentFeeId,
    forWrite: true,
  });

  const claimed = await FeeAdjustment.findOneAndUpdate(
    { _id: existing._id, approvalStatus: APPROVAL_STATUSES.PENDING },
    {
      $set: {
        approvalStatus: APPROVAL_STATUSES.REJECTED,
        rejectedBy: toOid(access.userId),
        rejectedAt: new Date(),
        rejectionReason: reason,
      },
    },
    { new: true }
  )
    .byTenant(instituteId)
    .lean();

  if (!claimed) {
    throw AppError.conflict('This concession request has already been processed.', {
      code: 'ADJUSTMENT_ALREADY_PROCESSED',
    });
  }

  return claimed;
};

const evaluateLockedLateFee = async ({
  instituteId,
  actorUserId,
  installment,
  fee,
  now = new Date(),
}) => {
  const policy = fee?.feeSnapshot?.lateFeePolicy || {};
  if (!policy.enabled) {
    return { applied: false, reason: 'late_fee_disabled' };
  }
  if (!installment || installment.status === INSTALLMENT_STATUSES.CANCELLED || installment.status === INSTALLMENT_STATUSES.PAID || installment.status === INSTALLMENT_STATUSES.WAIVED) {
    return { applied: false, reason: 'installment_settled_or_cancelled' };
  }
  if ((installment.outstandingAmountMinor || 0) <= 0) {
    return { applied: false, reason: 'zero_outstanding' };
  }

  const graceEndsAt = installment.graceEndsAt
    ? new Date(installment.graceEndsAt)
    : new Date(new Date(installment.dueDate).getTime() + Number(policy.graceDays || 0) * 86400000);
  if (now <= graceEndsAt) {
    return { applied: false, reason: 'within_grace_period' };
  }

  const ruleKey = `late_fee:${String(fee._id)}:${installment.installmentNumber}`;
  if (installment.lateFeeRuleKey === ruleKey) {
    return { applied: false, reason: 'already_applied' };
  }

  const baseForPenalty = Math.max(0, (installment.amountMinor || 0) - (installment.paidAmountMinor || 0));
  const penaltyMinor = computeLateFeeMinor({ baseAmountMinor: baseForPenalty, policy });
  if (penaltyMinor <= 0) {
    return { applied: false, reason: 'zero_penalty_computed' };
  }

  // Atomic lock preventing duplicate application under concurrent invocations
  const updatedInst = await FeeInstallment.findOneAndUpdate(
    {
      _id: installment._id,
      lateFeeRuleKey: null,
      outstandingAmountMinor: { $gt: 0 },
      archivedAt: null,
    },
    {
      $set: {
        lateFeeRuleKey: ruleKey,
        lateFeeEvaluatedAt: now,
        status: INSTALLMENT_STATUSES.OVERDUE,
        updatedBy: toOid(actorUserId),
      },
      $inc: {
        penaltyMinor,
        outstandingAmountMinor: penaltyMinor,
      },
    },
    { new: true }
  )
    .byTenant(instituteId)
    .lean();

  if (!updatedInst) {
    return { applied: false, reason: 'already_applied' };
  }

  const updatedFee = await recomputeAndSaveStudentFeeBalances({
    instituteId,
    studentFeeId: fee._id,
    actorUserId,
    now,
  });

  await FeeAdjustment.create({
      instituteId,
      branchId: fee.branchId || null,
      studentFeeId: fee._id,
      installmentId: updatedInst._id,
      studentId: updatedInst.studentId,
      adjustmentType: ADJUSTMENT_TYPES.LATE_FEE,
      percentage: policy.feeType === 'percentage' ? policy.percentage : null,
      amountMinor: penaltyMinor,
      reason: `Automated late fee applied past grace deadline (${graceEndsAt.toISOString().slice(0, 10)})`,
      approvalStatus: APPROVAL_STATUSES.APPLIED,
      idempotencyKey: ruleKey,
      beforeSnapshot: captureFeeSnapshotState(fee),
      afterSnapshot: updatedFee ? captureFeeSnapshotState(updatedFee) : null,
      requestedBy: toOid(actorUserId),
      approvedBy: toOid(actorUserId),
      approvedAt: now,
      createdBy: toOid(actorUserId),
  });

  return {
    applied: true,
    penaltyMinor,
    installment: updatedInst,
    studentFee: updatedFee,
  };
};

const evaluateSingleInstallmentLateFee = ({ instituteId, actorUserId, installmentId, now }) => withFeeLedgerLock(async () => {
  const installment = await FeeInstallment.findOne({ _id: installmentId, archivedAt: null }).byTenant(instituteId).lean();
  if (!installment) return { applied: false, reason: 'installment_settled_or_cancelled' };
  const fee = await StudentFee.findOne({ _id: installment.studentFeeId, archivedAt: null, status: { $ne: STUDENT_FEE_STATUSES.CANCELLED } })
    .byTenant(instituteId).lean();
  if (!fee) return { applied: false, reason: 'student_fee_unavailable' };
  return evaluateLockedLateFee({ instituteId, actorUserId, installment, fee, now });
});

const triggerLateFeeEvaluationForInstallment = async ({ access, installmentId }) => {
  assertStaffFeeRole(access, PERMISSIONS.FEE_LATE_FEE_MANAGE);
  const { instituteId } = await requireFeeInstituteContext(access, PERMISSIONS.FEE_LATE_FEE_MANAGE);

  const inst = await FeeInstallment.findOne({ _id: toOid(installmentId), archivedAt: null })
    .byTenant(instituteId)
    .lean();
  if (!inst) {
    throw AppError.notFound('Fee installment not found.');
  }
  assertBranchWritable(access, inst.branchId);

  return evaluateSingleInstallmentLateFee({
    instituteId,
    actorUserId: access.userId,
    installmentId: inst._id,
    now: new Date(),
  });
};

const evaluateBatchLateFeesForInstitute = async ({ access }) => {
  assertStaffFeeRole(access, PERMISSIONS.FEE_LATE_FEE_MANAGE);
  const { instituteId } = await requireFeeInstituteContext(access, PERMISSIONS.FEE_LATE_FEE_MANAGE);

  const now = new Date();
  const branchFilter = buildBranchReadFilter(access, null, { includeInstituteWide: false });
  const candidates = await FeeInstallment.find({
    ...branchFilter,
    archivedAt: null,
    lateFeeRuleKey: null,
    outstandingAmountMinor: { $gt: 0 },
    dueDate: { $lt: now },
    status: { $nin: [INSTALLMENT_STATUSES.PAID, INSTALLMENT_STATUSES.WAIVED, INSTALLMENT_STATUSES.CANCELLED] },
  })
    .byTenant(instituteId)
    .limit(500)
    .lean();

  let evaluatedCount = 0;
  let appliedCount = 0;
  let totalPenaltyMinor = 0;

  for (const inst of candidates) {
    evaluatedCount += 1;
    const outcome = await evaluateSingleInstallmentLateFee({
      instituteId,
      actorUserId: access.userId,
      installmentId: inst._id,
      now,
    });
    if (outcome.applied) {
      appliedCount += 1;
      totalPenaltyMinor += outcome.penaltyMinor;
    }
  }

  return { evaluatedCount, appliedCount, totalPenaltyMinor };
};

const waiveInstallmentLateFee = async ({ access, installmentId, rawBody }) => {
  assertStaffFeeRole(access, PERMISSIONS.FEE_LATE_FEE_MANAGE);
  const { instituteId } = await requireFeeInstituteContext(access, PERMISSIONS.FEE_LATE_FEE_MANAGE);

  const inst = await FeeInstallment.findOne({ _id: toOid(installmentId), archivedAt: null })
    .byTenant(instituteId)
    .lean();
  if (!inst) {
    throw AppError.notFound('Fee installment not found.');
  }
  assertBranchWritable(access, inst.branchId);

  const remainingPenalty = Math.max(0, (inst.penaltyMinor || 0) - (inst.waivedPenaltyMinor || 0));
  if (remainingPenalty <= 0) {
    throw AppError.conflict('No active late-fee penalty remains to waive on this installment.');
  }

  const waiveMinor = rawBody.amountMinor ? Number(rawBody.amountMinor) : remainingPenalty;
  if (waiveMinor <= 0 || waiveMinor > remainingPenalty) {
    throw AppError.badRequest(
      `Waiver amount (${waiveMinor}) cannot exceed net penalty balance (${remainingPenalty}).`,
      { code: 'WAIVER_EXCEEDS_PENALTY' }
    );
  }
  if (waiveMinor > inst.outstandingAmountMinor) {
    throw AppError.conflict('This penalty has already been paid. Review the payment before waiving it.', { code: 'PENALTY_ALREADY_PAID' });
  }

  const feeBefore = await loadScopedStudentFee({
    access,
    instituteId,
    studentFeeId: inst.studentFeeId,
    forWrite: true,
  });

  const now = new Date();
  const actorId = toOid(access.userId);
  const nextWaivedPenalty = (inst.waivedPenaltyMinor || 0) + waiveMinor;
  const derived = deriveInstallmentStatus({
    amountMinor: inst.amountMinor,
    penaltyMinor: inst.penaltyMinor,
    waivedPenaltyMinor: nextWaivedPenalty,
    paidAmountMinor: inst.paidAmountMinor,
    dueDate: inst.dueDate,
    now,
  });

  const updatedInst = await FeeInstallment.findOneAndUpdate(
    { _id: inst._id, waivedPenaltyMinor: inst.waivedPenaltyMinor },
    {
      $set: {
        waivedPenaltyMinor: nextWaivedPenalty,
        outstandingAmountMinor: derived.outstandingAmountMinor,
        status: derived.status,
        updatedBy: actorId,
      },
    },
    { new: true }
  )
    .byTenant(instituteId)
    .lean();

  if (!updatedInst) {
    throw AppError.conflict('Concurrent modification detected while waiving penalty.');
  }

  const updatedFee = await recomputeAndSaveStudentFeeBalances({
    instituteId,
    studentFeeId: feeBefore._id,
    actorUserId: actorId,
    now,
  });

  const adjustment = await FeeAdjustment.create({
    instituteId,
    branchId: feeBefore.branchId || null,
    studentFeeId: feeBefore._id,
    installmentId: updatedInst._id,
    studentId: updatedInst.studentId,
    adjustmentType: ADJUSTMENT_TYPES.LATE_FEE_WAIVER,
    amountMinor: waiveMinor,
    reason: rawBody.reason,
    approvalStatus: APPROVAL_STATUSES.APPLIED,
    beforeSnapshot: captureFeeSnapshotState(feeBefore),
    afterSnapshot: updatedFee ? captureFeeSnapshotState(updatedFee) : null,
    requestedBy: actorId,
    approvedBy: actorId,
    approvedAt: now,
    createdBy: actorId,
  });

  return {
    installment: updatedInst,
    studentFee: updatedFee,
    adjustment: adjustment.toObject(),
  };
};

const listFeeAdjustments = async ({ access, query = {}, studentFeeId = null }) => {
  assertStaffFeeRole(access, PERMISSIONS.FEE_READ);
  const { instituteId } = await requireFeeInstituteContext(access, PERMISSIONS.FEE_READ);

  const branchFilter = buildBranchReadFilter(access, query.branchId || null, { includeInstituteWide: false });
  const filter = { ...branchFilter };
  if (studentFeeId) filter.studentFeeId = toOid(studentFeeId);
  else if (query.studentFeeId) filter.studentFeeId = toOid(query.studentFeeId);
  if (query.studentId) filter.studentId = toOid(query.studentId);
  if (query.approvalStatus) filter.approvalStatus = query.approvalStatus;
  if (query.adjustmentType) filter.adjustmentType = query.adjustmentType;

  const page = Math.max(1, Number(query.page) || 1);
  const limit = Math.max(1, Math.min(100, Number(query.limit) || 20));
  const skip = (page - 1) * limit;

  const [items, total] = await Promise.all([
    FeeAdjustment.find(filter)
      .byTenant(instituteId)
      .populate({ path: 'studentId', select: '_id firstName lastName admissionNumber branchId', options: { tenantId: instituteId } })
      .populate({ path: 'studentFeeId', select: '_id feeSnapshot.name feeSnapshot.structureCode currency', options: { tenantId: instituteId } })
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    FeeAdjustment.countDocuments(filter).byTenant(instituteId),
  ]);

  return {
    items,
    pagination: {
      page,
      limit,
      totalItems: total,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    },
  };
};

module.exports = {
  requestConcession,
  approveConcession: (input) => withFeeLedgerLock(() => approveConcession(input)),
  rejectConcession,
  evaluateSingleInstallmentLateFee,
  triggerLateFeeEvaluationForInstallment,
  evaluateBatchLateFeesForInstitute,
  waiveInstallmentLateFee: (input) => withFeeLedgerLock(() => waiveInstallmentLateFee(input)),
  listFeeAdjustments,
};
