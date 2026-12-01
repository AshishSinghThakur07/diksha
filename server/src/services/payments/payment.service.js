// server/src/services/payments/payment.service.js
// Core Manual Payment Recording, FIFO/Explicit Installment Allocation, Search & History (Module 37 Sprints 3-4).

const FeeInstallment = require('../../models/FeeInstallment');
const { INSTALLMENT_STATUSES } = FeeInstallment;
const Payment = require('../../models/Payment');
const { PAYMENT_STATUSES } = Payment;
const PaymentAllocation = require('../../models/PaymentAllocation');
const { ALLOCATION_STATUSES } = PaymentAllocation;
const PaymentAuditLog = require('../../models/PaymentAuditLog');
const { PAYMENT_AUDIT_ACTIONS } = PaymentAuditLog;
const PaymentCorrection = require('../../models/PaymentCorrection');
const PaymentRefund = require('../../models/PaymentRefund');
const Student = require('../../models/Student');
const StudentFee = require('../../models/StudentFee');
const { STUDENT_FEE_STATUSES } = StudentFee;
const AppError = require('../../utils/AppError');
const {
  PERMISSIONS,
  toOid,
  requireFeeInstituteContext,
  assertStaffFeeRole,
  assertBranchReadable,
  assertBranchWritable,
  buildBranchReadFilter,
} = require('../fees/feeAccess.service');
const { applyVerifiedPaymentAllocationsToFee } = require('../fees/feePaymentIntegration.service');
const { generateUniqueReceiptNumber } = require('./paymentReceipt.service');

const IMMEDIATE_CONFIRM_METHODS = new Set(['cash', 'card']);

const capturePaymentAuditSnapshot = (p) => ({
  status: p.status,
  amountMinor: p.amountMinor,
  refundedAmountMinor: p.refundedAmountMinor || 0,
  paymentMethod: p.paymentMethod,
  referenceNumber: p.referenceNumber || '',
  receivedAt: p.receivedAt,
  remarks: p.remarks || '',
});

const computeInstallmentAllocationPlan = async ({
  instituteId,
  studentFee,
  amountMinor,
  explicitAllocations = null,
}) => {
  if (amountMinor > (studentFee.outstandingAmountMinor || 0)) {
    throw AppError.conflict(
      `Payment amount (${amountMinor}) exceeds current student fee outstanding balance (${studentFee.outstandingAmountMinor}).`,
      { code: 'OVERPAYMENT_NOT_ALLOWED' }
    );
  }

  const installments = await FeeInstallment.find({
    studentFeeId: studentFee._id,
    archivedAt: null,
    status: { $nin: [INSTALLMENT_STATUSES.CANCELLED, INSTALLMENT_STATUSES.WAIVED] },
  })
    .byTenant(instituteId)
    .sort({ installmentNumber: 1 })
    .lean();

  const instMap = new Map(installments.map((inst) => [String(inst._id), inst]));

  if (Array.isArray(explicitAllocations) && explicitAllocations.length > 0) {
    return explicitAllocations.map((alloc) => {
      const target = instMap.get(String(alloc.installmentId));
      if (!target) {
        throw AppError.badRequest(`Installment ${alloc.installmentId} does not belong to this student fee.`);
      }
      if (alloc.amountMinor > (target.outstandingAmountMinor || 0)) {
        throw AppError.conflict(
          `Allocation (${alloc.amountMinor}) exceeds installment #${target.installmentNumber} outstanding balance (${target.outstandingAmountMinor}).`,
          { code: 'INSTALLMENT_OVERPAYMENT_NOT_ALLOWED' }
        );
      }
      return {
        installmentId: target._id,
        amountMinor: alloc.amountMinor,
      };
    });
  }

  // Deterministic FIFO allocation across earliest unpaid installments
  let remaining = amountMinor;
  const plan = [];
  for (const inst of installments) {
    if (remaining <= 0) break;
    const due = inst.outstandingAmountMinor || 0;
    if (due <= 0) continue;
    const slice = Math.min(due, remaining);
    plan.push({
      installmentId: inst._id,
      amountMinor: slice,
    });
    remaining -= slice;
  }

  if (remaining > 0) {
    throw AppError.conflict(
      'Unable to allocate full payment across eligible installments.',
      { code: 'ALLOCATION_MISMATCH' }
    );
  }

  return plan;
};

const recordPayment = async ({ access, rawBody }) => {
  assertStaffFeeRole(access, PERMISSIONS.PAYMENT_RECORD);
  const { instituteId, currency } = await requireFeeInstituteContext(access, PERMISSIONS.PAYMENT_RECORD);

  // Replay guard for idempotencyKey
  if (rawBody.idempotencyKey) {
    const existing = await Payment.findOne({ idempotencyKey: rawBody.idempotencyKey })
      .byTenant(instituteId)
      .lean();
    if (existing) {
      assertBranchReadable(access, existing.branchId, { allowInstituteWideNull: false });
      const detail = await getPaymentById({ access, paymentId: existing._id });
      return { ...detail, idempotentReplay: true };
    }
  }

  const student = await Student.findOne({ _id: toOid(rawBody.studentId), archivedAt: null })
    .byTenant(instituteId)
    .select('_id branchId firstName lastName admissionNumber')
    .lean();
  if (!student) {
    throw AppError.notFound('Student not found.');
  }
  assertBranchWritable(access, student.branchId);

  const studentFee = await StudentFee.findOne({ _id: toOid(rawBody.studentFeeId), archivedAt: null })
    .byTenant(instituteId)
    .lean();
  if (!studentFee) {
    throw AppError.notFound('Student fee record not found.');
  }
  if (String(studentFee.studentId) !== String(student._id)) {
    throw AppError.badRequest('Student fee does not belong to the specified student.');
  }
  if (studentFee.status === STUDENT_FEE_STATUSES.CANCELLED) {
    throw AppError.conflict('Cannot record a payment against a cancelled student fee.');
  }

  const feeBranchId = studentFee.branchId || student.branchId || null;
  assertBranchWritable(access, feeBranchId);

  const allocationPlan = await computeInstallmentAllocationPlan({
    instituteId,
    studentFee,
    amountMinor: rawBody.amountMinor,
    explicitAllocations: rawBody.allocations || null,
  });

  const now = new Date();
  const receivedAt = rawBody.receivedAt ? new Date(rawBody.receivedAt) : now;
  const actorId = toOid(access.userId);
  const { receiptNumber, periodKey } = await generateUniqueReceiptNumber({ instituteId, receivedAt: now });

  const isImmediatelyConfirmed = IMMEDIATE_CONFIRM_METHODS.has(rawBody.paymentMethod);
  const initialStatus = isImmediatelyConfirmed
    ? PAYMENT_STATUSES.CONFIRMED
    : PAYMENT_STATUSES.PENDING_VERIFICATION;

  let payment;
  try {
    payment = await Payment.create({
      instituteId,
      branchId: feeBranchId,
      studentId: student._id,
      studentFeeId: studentFee._id,
      academicSessionId: studentFee.academicSessionId || null,
      batchId: studentFee.batchId || null,
      receiptNumber,
      receiptPeriodKey: periodKey,
      amountMinor: rawBody.amountMinor,
      refundedAmountMinor: 0,
      currency: studentFee.currency || currency,
      paymentMethod: rawBody.paymentMethod,
      receivedAt,
      recordedAt: now,
      referenceNumber: rawBody.referenceNumber || '',
      remarks: rawBody.remarks || '',
      internalNotes: rawBody.internalNotes || '',
      status: initialStatus,
      collectedBy: actorId,
      ...(isImmediatelyConfirmed ? { verifiedBy: actorId, verifiedAt: now } : {}),
      ...(rawBody.idempotencyKey ? { idempotencyKey: rawBody.idempotencyKey } : {}),
      createdBy: actorId,
      updatedBy: actorId,
    });
  } catch (err) {
    if (err?.code === 11000 && rawBody.idempotencyKey) {
      const raced = await Payment.findOne({ idempotencyKey: rawBody.idempotencyKey }).byTenant(instituteId).lean();
      if (raced) {
        const detail = await getPaymentById({ access, paymentId: raced._id });
        return { ...detail, idempotentReplay: true };
      }
    }
    throw err;
  }

  const allocStatus = isImmediatelyConfirmed ? ALLOCATION_STATUSES.APPLIED : ALLOCATION_STATUSES.PENDING;
  await PaymentAllocation.insertMany(
    allocationPlan.map((a) => ({
      instituteId,
      paymentId: payment._id,
      studentFeeId: studentFee._id,
      installmentId: a.installmentId,
      amountMinor: a.amountMinor,
      status: allocStatus,
      createdBy: actorId,
      updatedBy: actorId,
    }))
  );

  if (isImmediatelyConfirmed) {
    try {
      await applyVerifiedPaymentAllocationsToFee({
        instituteId,
        studentFeeId: studentFee._id,
        allocations: allocationPlan,
        actorUserId: actorId,
        now,
      });
    } catch (err) {
      // Safe rollback if concurrent modification invalidated outstanding balance between pre-check and write
      await PaymentAllocation.updateMany(
        { paymentId: payment._id },
        { $set: { status: ALLOCATION_STATUSES.CANCELLED, updatedBy: actorId } }
      ).byTenant(instituteId);
      await Payment.updateOne(
        { _id: payment._id },
        {
          $set: {
            status: PAYMENT_STATUSES.REJECTED,
            rejectedBy: actorId,
            rejectedAt: now,
            rejectionReason: 'Allocation conflict detected during confirmation.',
          },
        }
      ).byTenant(instituteId);
      throw err;
    }
  }

  await PaymentAuditLog.create({
    instituteId,
    paymentId: payment._id,
    actorId,
    action: PAYMENT_AUDIT_ACTIONS.PAYMENT_RECORDED,
    beforeSnapshot: null,
    afterSnapshot: capturePaymentAuditSnapshot(payment),
    reason: rawBody.remarks || `Recorded ${rawBody.paymentMethod} payment`,
    occurredAt: now,
  });

  const result = await getPaymentById({ access, paymentId: payment._id });
  return { ...result, idempotentReplay: false };
};

const buildPaymentFilter = async ({ access, instituteId, query = {} }) => {
  const branchFilter = buildBranchReadFilter(access, query.branchId || null, { includeInstituteWide: false });
  const filter = { archivedAt: null, ...branchFilter };

  if (query.studentId) filter.studentId = toOid(query.studentId);
  if (query.studentFeeId) filter.studentFeeId = toOid(query.studentFeeId);
  if (query.batchId) filter.batchId = toOid(query.batchId);
  if (query.academicSessionId) filter.academicSessionId = toOid(query.academicSessionId);
  if (query.collectedBy) filter.collectedBy = toOid(query.collectedBy);
  if (query.paymentMethod) filter.paymentMethod = query.paymentMethod;
  if (query.status) filter.status = query.status;
  if (query.receiptNumber) filter.receiptNumber = String(query.receiptNumber).trim().toUpperCase();

  if (query.dateFrom || query.dateTo) {
    filter.receivedAt = {};
    if (query.dateFrom) filter.receivedAt.$gte = new Date(query.dateFrom);
    if (query.dateTo) {
      const end = new Date(query.dateTo);
      end.setUTCHours(23, 59, 59, 999);
      filter.receivedAt.$lte = end;
    }
  }

  if (query.minAmountMinor !== undefined || query.maxAmountMinor !== undefined) {
    filter.amountMinor = {};
    if (query.minAmountMinor !== undefined) filter.amountMinor.$gte = Number(query.minAmountMinor);
    if (query.maxAmountMinor !== undefined) filter.amountMinor.$lte = Number(query.maxAmountMinor);
  }

  if (query.search) {
    const escaped = query.search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const matchedStudents = await Student.find({
      archivedAt: null,
      $or: [
        { firstName: { $regex: escaped, $options: 'i' } },
        { lastName: { $regex: escaped, $options: 'i' } },
        { admissionNumber: { $regex: escaped, $options: 'i' } },
      ],
    })
      .byTenant(instituteId)
      .select('_id')
      .limit(200)
      .lean();
    const stuIds = matchedStudents.map((s) => s._id);
    filter.$or = [
      { receiptNumber: { $regex: escaped, $options: 'i' } },
      { referenceNumber: { $regex: escaped, $options: 'i' } },
      ...(stuIds.length > 0 ? [{ studentId: { $in: stuIds } }] : []),
    ];
  }

  return filter;
};

const listPayments = async ({ access, query = {} }) => {
  assertStaffFeeRole(access, PERMISSIONS.PAYMENT_READ);
  const { instituteId } = await requireFeeInstituteContext(access, PERMISSIONS.PAYMENT_READ);

  const filter = await buildPaymentFilter({ access, instituteId, query });
  const page = Math.max(1, Number(query.page) || 1);
  const limit = Math.max(1, Math.min(100, Number(query.limit) || 20));
  const skip = (page - 1) * limit;

  const [items, total] = await Promise.all([
    Payment.find(filter)
      .byTenant(instituteId)
      .populate({ path: 'studentId', select: '_id firstName lastName admissionNumber rollNumber branchId', options: { tenantId: instituteId } })
      .populate({ path: 'studentFeeId', select: '_id feeSnapshot.name feeSnapshot.structureCode outstandingAmountMinor status', options: { tenantId: instituteId } })
      .populate({ path: 'collectedBy', select: '_id name role', options: { tenantId: instituteId } })
      .sort({ receivedAt: -1, createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    Payment.countDocuments(filter).byTenant(instituteId),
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

const loadScopedPayment = async ({ access, instituteId, paymentId, forWrite = false }) => {
  const payment = await Payment.findOne({ _id: toOid(paymentId), archivedAt: null })
    .byTenant(instituteId)
    .populate({ path: 'studentId', select: '_id firstName lastName admissionNumber rollNumber branchId', options: { tenantId: instituteId } })
    .populate({ path: 'studentFeeId', select: '_id feeSnapshot originalAmountMinor payableAmountMinor paidAmountMinor outstandingAmountMinor status currency', options: { tenantId: instituteId } })
    .populate({ path: 'collectedBy', select: '_id name role', options: { tenantId: instituteId } })
    .populate({ path: 'verifiedBy', select: '_id name role', options: { tenantId: instituteId } })
    .lean();
  if (!payment) {
    throw AppError.notFound('Payment record not found.');
  }
  const branchId = payment.branchId || payment.studentId?.branchId || null;
  if (forWrite) assertBranchWritable(access, branchId);
  else assertBranchReadable(access, branchId, { allowInstituteWideNull: false });
  return payment;
};

const getPaymentById = async ({ access, paymentId }) => {
  assertStaffFeeRole(access, PERMISSIONS.PAYMENT_READ);
  const { instituteId } = await requireFeeInstituteContext(access, PERMISSIONS.PAYMENT_READ);

  const payment = await loadScopedPayment({ access, instituteId, paymentId, forWrite: false });
  const [allocations, refunds, corrections, auditLogs] = await Promise.all([
    PaymentAllocation.find({ paymentId: payment._id })
      .byTenant(instituteId)
      .populate({ path: 'installmentId', select: '_id installmentNumber label dueDate amountMinor outstandingAmountMinor status', options: { tenantId: instituteId } })
      .lean(),
    PaymentRefund.find({ paymentId: payment._id }).byTenant(instituteId).sort({ createdAt: -1 }).lean(),
    PaymentCorrection.find({ paymentId: payment._id }).byTenant(instituteId).sort({ createdAt: -1 }).lean(),
    PaymentAuditLog.find({ paymentId: payment._id })
      .byTenant(instituteId)
      .populate({ path: 'actorId', select: '_id name role', options: { tenantId: instituteId } })
      .sort({ occurredAt: -1 })
      .lean(),
  ]);

  return {
    ...payment,
    allocations,
    refunds,
    corrections,
    auditLogs,
  };
};

const getStudentPaymentHistoryForStaff = async ({ access, studentId }) => {
  assertStaffFeeRole(access, PERMISSIONS.PAYMENT_READ);
  const { instituteId } = await requireFeeInstituteContext(access, PERMISSIONS.PAYMENT_READ);

  const student = await Student.findOne({ _id: toOid(studentId), archivedAt: null })
    .byTenant(instituteId)
    .select('_id branchId firstName lastName admissionNumber')
    .lean();
  if (!student) throw AppError.notFound('Student not found.');
  assertBranchReadable(access, student.branchId, { allowInstituteWideNull: false });

  const payments = await Payment.find({ studentId: student._id, archivedAt: null })
    .byTenant(instituteId)
    .populate({ path: 'studentFeeId', select: '_id feeSnapshot.name feeSnapshot.structureCode', options: { tenantId: instituteId } })
    .sort({ receivedAt: -1, createdAt: -1 })
    .limit(200)
    .lean();

  return { student, payments };
};

module.exports = {
  IMMEDIATE_CONFIRM_METHODS,
  capturePaymentAuditSnapshot,
  computeInstallmentAllocationPlan,
  recordPayment,
  buildPaymentFilter,
  listPayments,
  loadScopedPayment,
  getPaymentById,
  getStudentPaymentHistoryForStaff,
};
