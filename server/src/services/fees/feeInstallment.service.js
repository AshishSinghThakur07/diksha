// server/src/services/fees/feeInstallment.service.js
// Installment Schedule Management, Status Sync, Overdue/Upcoming Views & Module 37 Allocation Helper (Module 36 Sprint 5).

const FeeInstallment = require('../../models/FeeInstallment');
const { INSTALLMENT_STATUSES } = FeeInstallment;
const StudentFee = require('../../models/StudentFee');
const { STUDENT_FEE_STATUSES } = StudentFee;
const { computeStudentFeeBalances } = require('../../fees/calculations');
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

const DAY_MS = 24 * 60 * 60 * 1000;

const deriveInstallmentStatus = ({
  amountMinor,
  penaltyMinor = 0,
  waivedPenaltyMinor = 0,
  paidAmountMinor = 0,
  dueDate,
  isWaived = false,
  isCancelled = false,
  now = new Date(),
}) => {
  if (isCancelled) return INSTALLMENT_STATUSES.CANCELLED;
  const totalDue = Math.max(0, Number(amountMinor || 0) + Number(penaltyMinor || 0) - Number(waivedPenaltyMinor || 0));
  const outstanding = Math.max(0, totalDue - Number(paidAmountMinor || 0));

  if (isWaived || (totalDue === 0 && Number(paidAmountMinor || 0) === 0)) {
    return { status: INSTALLMENT_STATUSES.WAIVED, outstandingAmountMinor: 0 };
  }
  if (outstanding === 0) {
    return { status: INSTALLMENT_STATUSES.PAID, outstandingAmountMinor: 0 };
  }
  if (dueDate && new Date(dueDate) < now) {
    return { status: INSTALLMENT_STATUSES.OVERDUE, outstandingAmountMinor: outstanding };
  }
  if (Number(paidAmountMinor || 0) > 0) {
    return { status: INSTALLMENT_STATUSES.PARTIALLY_PAID, outstandingAmountMinor: outstanding };
  }
  return { status: INSTALLMENT_STATUSES.PENDING, outstandingAmountMinor: outstanding };
};

/**
 * Canonical reconciliation helper: recomputes StudentFee balance & status from current fields + installments.
 * Reused across Sprint 5, Sprint 6 concessions/late-fees, and future Module 37 payments.
 */
const recomputeAndSaveStudentFeeBalances = async ({ instituteId, studentFeeId, actorUserId = null, now = new Date() }) => {
  const fee = await StudentFee.findOne({ _id: toOid(studentFeeId), archivedAt: null }).byTenant(instituteId).lean();
  if (!fee) return null;
  if (fee.status === STUDENT_FEE_STATUSES.CANCELLED) return fee;
  const installments = await FeeInstallment.find({ studentFeeId: toOid(studentFeeId), archivedAt: null })
    .byTenant(instituteId)
    .sort({ installmentNumber: 1 })
    .lean();

  let hasOverdueInstallment = false;
  let totalPenaltyMinor = 0;
  let totalWaivedPenaltyMinor = 0;

  for (const inst of installments) {
    totalPenaltyMinor += inst.penaltyMinor || 0;
    totalWaivedPenaltyMinor += inst.waivedPenaltyMinor || 0;
    if ((inst.outstandingAmountMinor || 0) > 0 && (inst.status === 'overdue' || new Date(inst.dueDate) < now)) {
      hasOverdueInstallment = true;
    }
  }

  const penaltyMinor = installments.length > 0 ? totalPenaltyMinor : (fee.penaltyAmountMinor || 0);
  const waivedPenaltyMinor = installments.length > 0 ? totalWaivedPenaltyMinor : (fee.waivedPenaltyMinor || 0);

  const computed = computeStudentFeeBalances({
    originalAmountMinor: fee.originalAmountMinor,
    concessionAmountMinor: fee.concessionAmountMinor,
    penaltyAmountMinor: penaltyMinor,
    waivedPenaltyMinor,
    paidAmountMinor: fee.paidAmountMinor,
    hasOverdueInstallment,
    isCancelled: fee.status === STUDENT_FEE_STATUSES.CANCELLED,
    isArchived: Boolean(fee.archivedAt),
  });

  return StudentFee.findOneAndUpdate(
    { _id: fee._id },
    {
      $set: {
        concessionAmountMinor: computed.concessionAmountMinor,
        penaltyAmountMinor: computed.penaltyAmountMinor,
        waivedPenaltyMinor: computed.waivedPenaltyMinor,
        payableAmountMinor: computed.payableAmountMinor,
        paidAmountMinor: computed.paidAmountMinor,
        outstandingAmountMinor: computed.outstandingAmountMinor,
        status: computed.status,
        ...(actorUserId ? { updatedBy: toOid(actorUserId) } : {}),
      },
    },
    { new: true }
  )
    .byTenant(instituteId)
    .lean();
};

const replaceStudentFeeInstallments = async ({ access, studentFeeId, installmentsInput = [] }) => {
  assertStaffFeeRole(access, PERMISSIONS.FEE_MANAGE_INSTALLMENTS);
  const { instituteId } = await requireFeeInstituteContext(access, PERMISSIONS.FEE_MANAGE_INSTALLMENTS);

  const fee = await loadScopedStudentFee({ access, instituteId, studentFeeId, forWrite: true });
  if (fee.status === STUDENT_FEE_STATUSES.CANCELLED) {
    throw AppError.conflict('Cannot configure installments for a cancelled student fee.');
  }
  if ((fee.paidAmountMinor || 0) > 0) {
    throw AppError.conflict('Cannot replace the installment schedule after payments have been recorded.', {
      code: 'INSTALLMENT_SCHEDULE_LOCKED',
    });
  }
  if ((fee.penaltyAmountMinor || 0) > 0) {
    throw AppError.conflict('Cannot replace the installment schedule after late-fee penalties have been assessed.', {
      code: 'INSTALLMENT_PENALTIES_PRESENT',
    });
  }

  const expectedPrincipal = Math.max(0, (fee.originalAmountMinor || 0) - (fee.concessionAmountMinor || 0));
  const suppliedSum = installmentsInput.reduce((acc, item) => acc + Number(item.amountMinor || 0), 0);
  if (suppliedSum !== expectedPrincipal) {
    throw AppError.badRequest(
      `Installment total (${suppliedSum}) must exactly equal the net fee obligation (${expectedPrincipal}).`,
      { code: 'INSTALLMENT_SUM_MISMATCH' }
    );
  }

  const graceDays = Number(fee.feeSnapshot?.lateFeePolicy?.graceDays || 0);
  const actorId = toOid(access.userId);
  const now = new Date();

  await FeeInstallment.updateMany(
    { studentFeeId: fee._id, archivedAt: null },
    { $set: { archivedAt: now, status: INSTALLMENT_STATUSES.CANCELLED, updatedBy: actorId } }
  ).byTenant(instituteId);

  const docs = installmentsInput.map((item, idx) => {
    const dueDate = new Date(item.dueDate);
    const graceEndsAt = new Date(dueDate.getTime() + graceDays * DAY_MS);
    const derived = deriveInstallmentStatus({
      amountMinor: item.amountMinor,
      dueDate,
      now,
    });
    return {
      instituteId,
      branchId: fee.branchId || null,
      studentFeeId: fee._id,
      studentId: fee.studentId?._id ? fee.studentId._id : fee.studentId,
      installmentNumber: idx + 1,
      label: item.label || `Installment ${idx + 1}`,
      amountMinor: item.amountMinor,
      penaltyMinor: 0,
      waivedPenaltyMinor: 0,
      paidAmountMinor: 0,
      outstandingAmountMinor: derived.outstandingAmountMinor,
      dueDate,
      graceEndsAt,
      status: derived.status,
      createdBy: actorId,
      updatedBy: actorId,
    };
  });

  const inserted = await FeeInstallment.insertMany(docs);
  await recomputeAndSaveStudentFeeBalances({ instituteId, studentFeeId: fee._id, actorUserId: actorId, now });

  return {
    studentFeeId: String(fee._id),
    installments: inserted,
  };
};

const updateInstallmentDueDate = async ({ access, installmentId, dueDate }) => {
  assertStaffFeeRole(access, PERMISSIONS.FEE_MANAGE_INSTALLMENTS);
  const { instituteId } = await requireFeeInstituteContext(access, PERMISSIONS.FEE_MANAGE_INSTALLMENTS);

  const inst = await FeeInstallment.findOne({ _id: toOid(installmentId), archivedAt: null })
    .byTenant(instituteId)
    .lean();
  if (!inst) {
    throw AppError.notFound('Fee installment not found.');
  }
  assertBranchWritable(access, inst.branchId);
  if (inst.status === INSTALLMENT_STATUSES.PAID || inst.status === INSTALLMENT_STATUSES.CANCELLED) {
    throw AppError.conflict(`Cannot update due date for an installment with status "${inst.status}".`);
  }

  const fee = await StudentFee.findOne({ _id: inst.studentFeeId }).byTenant(instituteId).select('feeSnapshot').lean();
  const graceDays = Number(fee?.feeSnapshot?.lateFeePolicy?.graceDays || 0);
  const nextDue = new Date(dueDate);
  const nextGraceEnds = new Date(nextDue.getTime() + graceDays * DAY_MS);
  const now = new Date();
  const derived = deriveInstallmentStatus({
    amountMinor: inst.amountMinor,
    penaltyMinor: inst.penaltyMinor,
    waivedPenaltyMinor: inst.waivedPenaltyMinor,
    paidAmountMinor: inst.paidAmountMinor,
    dueDate: nextDue,
    now,
  });

  const updated = await FeeInstallment.findOneAndUpdate(
    { _id: inst._id, archivedAt: null },
    {
      $set: {
        dueDate: nextDue,
        graceEndsAt: nextGraceEnds,
        status: derived.status,
        outstandingAmountMinor: derived.outstandingAmountMinor,
        updatedBy: toOid(access.userId),
      },
    },
    { new: true }
  )
    .byTenant(instituteId)
    .lean();

  await recomputeAndSaveStudentFeeBalances({
    instituteId,
    studentFeeId: inst.studentFeeId,
    actorUserId: access.userId,
    now,
  });

  return updated;
};

const listInstallments = async ({ access, query = {}, mode = 'all' }) => {
  assertStaffFeeRole(access, PERMISSIONS.FEE_READ);
  const { instituteId } = await requireFeeInstituteContext(access, PERMISSIONS.FEE_READ);

  const branchFilter = buildBranchReadFilter(access, query.branchId || null, { includeInstituteWide: false });
  const filter = { archivedAt: null, ...branchFilter };

  if (query.studentId) filter.studentId = toOid(query.studentId);
  if (query.studentFeeId) filter.studentFeeId = toOid(query.studentFeeId);

  const now = new Date();
  if (mode === 'overdue') {
    filter.outstandingAmountMinor = { $gt: 0 };
    filter.status = { $nin: [INSTALLMENT_STATUSES.CANCELLED, INSTALLMENT_STATUSES.PAID, INSTALLMENT_STATUSES.WAIVED] };
    filter.dueDate = { $lt: now };
  } else if (mode === 'upcoming') {
    const windowDays = Math.max(1, Number(query.days) || 30);
    const horizon = new Date(now.getTime() + windowDays * DAY_MS);
    filter.outstandingAmountMinor = { $gt: 0 };
    filter.status = { $nin: [INSTALLMENT_STATUSES.CANCELLED, INSTALLMENT_STATUSES.PAID, INSTALLMENT_STATUSES.WAIVED] };
    filter.dueDate = { $gte: now, $lte: horizon };
  } else {
    if (query.status) filter.status = query.status;
    if (query.dueBefore || query.dueAfter) {
      filter.dueDate = {};
      if (query.dueAfter) filter.dueDate.$gte = new Date(query.dueAfter);
      if (query.dueBefore) filter.dueDate.$lte = new Date(query.dueBefore);
    }
  }

  const page = Math.max(1, Number(query.page) || 1);
  const limit = Math.max(1, Math.min(100, Number(query.limit) || 20));
  const skip = (page - 1) * limit;

  const [items, total] = await Promise.all([
    FeeInstallment.find(filter)
      .byTenant(instituteId)
      .populate({ path: 'studentId', select: '_id firstName lastName admissionNumber rollNumber branchId', options: { tenantId: instituteId } })
      .populate({ path: 'studentFeeId', select: '_id feeSnapshot.name feeSnapshot.structureCode currency status', options: { tenantId: instituteId } })
      .sort({ dueDate: 1, installmentNumber: 1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    FeeInstallment.countDocuments(filter).byTenant(instituteId),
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
  deriveInstallmentStatus,
  recomputeAndSaveStudentFeeBalances,
  replaceStudentFeeInstallments: (input) => withFeeLedgerLock(() => replaceStudentFeeInstallments(input)),
  updateInstallmentDueDate: (input) => withFeeLedgerLock(() => updateInstallmentDueDate(input)),
  listInstallments,
};
