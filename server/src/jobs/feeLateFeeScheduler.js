// server/src/jobs/feeLateFeeScheduler.js
// Tenant-Safe Idempotent Overdue Installment & Late-Fee Evaluator Job (Module 36 Sprint 9).

const Institute = require('../models/Institute');
const FeeInstallment = require('../models/FeeInstallment');
const { INSTALLMENT_STATUSES } = FeeInstallment;
const StudentFee = require('../models/StudentFee');
const { STUDENT_FEE_STATUSES } = StudentFee;
const { evaluateSingleInstallmentLateFee } = require('../services/fees/feeAdjustment.service');
const { recomputeAndSaveStudentFeeBalances } = require('../services/fees/feeInstallment.service');

let intervalHandle = null;

const runOverdueLateFeeSweep = async ({ now = new Date(), batchSize = 100 } = {}) => {
  const stats = { institutesChecked: 0, installmentsMarkedOverdue: 0, lateFeesApplied: 0 };

  const institutes = await Institute.find({
    status: 'active',
    'settings.feesEnabled': { $ne: false },
  })
    .select('_id')
    .lean();

  for (const instDoc of institutes) {
    stats.institutesChecked += 1;
    const instituteId = instDoc._id;

    // 1. Mark newly past-due pending/partial installments as overdue
    const isOverdueCandidate = {
      archivedAt: null,
      dueDate: { $lt: now },
      outstandingAmountMinor: { $gt: 0 },
      status: { $in: [INSTALLMENT_STATUSES.PENDING, INSTALLMENT_STATUSES.PARTIALLY_PAID] },
    };
    const newlyOverdue = await FeeInstallment.find(isOverdueCandidate)
      .byTenant(instituteId)
      .select('_id studentFeeId')
      .limit(batchSize)
      .lean();

    if (newlyOverdue.length > 0) {
      const update = await FeeInstallment.updateMany(
        { ...isOverdueCandidate, _id: { $in: newlyOverdue.map((x) => x._id) } },
        { $set: { status: INSTALLMENT_STATUSES.OVERDUE } }
      ).byTenant(instituteId);
      stats.installmentsMarkedOverdue += update.modifiedCount;

      const touchedFeeIds = [...new Set(newlyOverdue.map((x) => String(x.studentFeeId)))];
      for (const sfId of touchedFeeIds) {
        await recomputeAndSaveStudentFeeBalances({ instituteId, studentFeeId: sfId, now });
      }
    }

    // 2. Idempotently apply late fees past grace period
    const penaltyCandidates = await FeeInstallment.find({
      archivedAt: null,
      lateFeeRuleKey: null,
      outstandingAmountMinor: { $gt: 0 },
      dueDate: { $lt: now },
      status: { $nin: [INSTALLMENT_STATUSES.PAID, INSTALLMENT_STATUSES.WAIVED, INSTALLMENT_STATUSES.CANCELLED] },
    })
      .byTenant(instituteId)
      .limit(batchSize)
      .lean();

    if (penaltyCandidates.length === 0) continue;

    const feeIds = [...new Set(penaltyCandidates.map((c) => String(c.studentFeeId)))];
    const fees = await StudentFee.find({
      _id: { $in: feeIds },
      archivedAt: null,
      status: { $ne: STUDENT_FEE_STATUSES.CANCELLED },
    })
      .byTenant(instituteId)
      .lean();
    const feeMap = new Map(fees.map((f) => [String(f._id), f]));

    for (const inst of penaltyCandidates) {
      const fee = feeMap.get(String(inst.studentFeeId));
      if (!fee) continue;
      const actorId = fee.createdBy || fee.assignedBy;
      const res = await evaluateSingleInstallmentLateFee({
        instituteId,
        actorUserId: actorId,
        installmentId: inst._id,
        now,
      });
      if (res.applied) stats.lateFeesApplied += 1;
    }
  }

  return stats;
};

const startFeeLateFeeScheduler = () => {
  if (intervalHandle || process.env.NODE_ENV === 'test') return;
  intervalHandle = setInterval(() => {
    runOverdueLateFeeSweep().catch(() => {});
  }, 5 * 60 * 1000);
  if (typeof intervalHandle.unref === 'function') intervalHandle.unref();
};

const stopFeeLateFeeScheduler = () => {
  if (intervalHandle) {
    clearInterval(intervalHandle);
    intervalHandle = null;
  }
};

module.exports = {
  runOverdueLateFeeSweep,
  startFeeLateFeeScheduler,
  stopFeeLateFeeScheduler,
};
