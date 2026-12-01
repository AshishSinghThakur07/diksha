// server/src/services/payments/paymentReceipt.service.js
// Atomic Per-Institute Receipt Numbering & Printable Receipt Generation Service (Module 37).

const Institute = require('../../models/Institute');
const Payment = require('../../models/Payment');
const { PAYMENT_STATUSES } = Payment;
const PaymentAllocation = require('../../models/PaymentAllocation');
const PaymentAuditLog = require('../../models/PaymentAuditLog');
const { PAYMENT_AUDIT_ACTIONS } = PaymentAuditLog;
const PaymentReceiptCounter = require('../../models/PaymentReceiptCounter');
const AppError = require('../../utils/AppError');
const { formatCurrencyMinor, fromMinorUnits } = require('../../fees/calculations');
const { PERMISSIONS, toOid, requireFeeInstituteContext, assertStaffFeeRole, assertBranchReadable } = require('../fees/feeAccess.service');

const formatPeriodKey = (date = new Date()) => {
  const d = new Date(date);
  const yyyy = d.getUTCFullYear();
  const mm = String(d.getUTCMonth() + 1).padStart(2, '0');
  return `${yyyy}${mm}`;
};

const generateUniqueReceiptNumber = async ({ instituteId, receivedAt = new Date() }) => {
  const instOid = toOid(instituteId);
  const periodKey = formatPeriodKey(receivedAt);
  const counter = await PaymentReceiptCounter.findOneAndUpdate(
    { periodKey },
    {
      $inc: { seq: 1 },
      $setOnInsert: { instituteId: instOid, periodKey },
    },
    { upsert: true, new: true }
  )
    .byTenant(instOid)
    .lean();

  const padded = String(counter.seq).padStart(6, '0');
  return {
    periodKey,
    receiptNumber: `RCP-${periodKey}-${padded}`,
  };
};

const buildPrintableReceiptDTO = async ({ instituteId, payment, isReprint = false }) => {
  const [institute, populatedPayment, allocations] = await Promise.all([
    Institute.findById(instituteId).select('name email phone address settings.currency').lean(),
    Payment.findOne({ _id: payment._id })
      .byTenant(instituteId)
      .populate({ path: 'studentId', select: '_id firstName lastName admissionNumber rollNumber branchId', options: { tenantId: instituteId } })
      .populate({
        path: 'studentFeeId',
        select: '_id feeSnapshot originalAmountMinor concessionAmountMinor penaltyAmountMinor waivedPenaltyMinor payableAmountMinor paidAmountMinor outstandingAmountMinor status currency',
        options: { tenantId: instituteId },
      })
      .populate({ path: 'collectedBy', select: '_id name role', options: { tenantId: instituteId } })
      .populate({ path: 'verifiedBy', select: '_id name role', options: { tenantId: instituteId } })
      .populate({ path: 'branchId', select: '_id name code', options: { tenantId: instituteId } })
      .lean(),
    PaymentAllocation.find({ paymentId: payment._id })
      .byTenant(instituteId)
      .populate({ path: 'installmentId', select: '_id installmentNumber label dueDate amountMinor outstandingAmountMinor status', options: { tenantId: instituteId } })
      .lean(),
  ]);

  if (!populatedPayment) {
    throw AppError.notFound('Payment receipt not found.');
  }

  const fee = populatedPayment.studentFeeId || {};
  const student = populatedPayment.studentId || {};
  const currency = populatedPayment.currency || institute?.settings?.currency || 'INR';

  const receiptStatusLabel = populatedPayment.status === PAYMENT_STATUSES.REVERSED
    ? 'REVERSED (VOID)'
    : populatedPayment.status === PAYMENT_STATUSES.REJECTED
      ? 'REJECTED (NOT CREDITED)'
      : populatedPayment.status === PAYMENT_STATUSES.PENDING_VERIFICATION
        ? 'PROVISIONAL RECEIPT — PENDING VERIFICATION'
        : populatedPayment.status === PAYMENT_STATUSES.REFUNDED
          ? 'CONFIRMED (FULLY REFUNDED)'
          : populatedPayment.status === PAYMENT_STATUSES.PARTIALLY_REFUNDED
            ? 'CONFIRMED (PARTIALLY REFUNDED)'
            : 'OFFICIAL RECEIPT (CONFIRMED)';

  return {
    receiptNumber: populatedPayment.receiptNumber,
    receiptStatus: populatedPayment.status,
    receiptStatusLabel,
    isReprint: Boolean(isReprint),
    reprintCount: populatedPayment.reprintCount || 0,
    currency,
    institute: {
      name: institute?.name || 'Institute',
      email: institute?.email || '',
      phone: institute?.phone || '',
      branchName: populatedPayment.branchId?.name || null,
    },
    student: {
      fullName: [student.firstName, student.lastName].filter(Boolean).join(' ').trim(),
      admissionNumber: student.admissionNumber || '',
      rollNumber: student.rollNumber || '',
    },
    fee: {
      name: fee.feeSnapshot?.name || 'Student Fee',
      structureCode: fee.feeSnapshot?.structureCode || '',
      outstandingAfterPaymentMinor: fee.outstandingAmountMinor ?? null,
      outstandingAfterPaymentFormatted:
        fee.outstandingAmountMinor !== undefined && fee.outstandingAmountMinor !== null
          ? formatCurrencyMinor(fee.outstandingAmountMinor, currency)
          : '—',
    },
    payment: {
      amountMinor: populatedPayment.amountMinor,
      amountMajor: fromMinorUnits(populatedPayment.amountMinor),
      amountFormatted: formatCurrencyMinor(populatedPayment.amountMinor, currency),
      refundedAmountMinor: populatedPayment.refundedAmountMinor || 0,
      paymentMethod: populatedPayment.paymentMethod,
      referenceNumber: populatedPayment.referenceNumber || '',
      receivedAt: populatedPayment.receivedAt,
      recordedAt: populatedPayment.recordedAt,
      remarks: populatedPayment.remarks || '',
      collectedByName: populatedPayment.collectedBy?.name || 'Staff',
      verifiedByName: populatedPayment.verifiedBy?.name || null,
      verifiedAt: populatedPayment.verifiedAt || null,
    },
    allocations: allocations.map((a) => ({
      installmentNumber: a.installmentId?.installmentNumber || null,
      label: a.installmentId?.label || 'Installment',
      dueDate: a.installmentId?.dueDate || null,
      amountMinor: a.amountMinor,
      amountFormatted: formatCurrencyMinor(a.amountMinor, currency),
      status: a.status,
    })),
    generatedAt: new Date().toISOString(),
  };
};

const getPaymentReceiptForStaff = async ({ access, paymentId, isReprint = false }) => {
  assertStaffFeeRole(access, PERMISSIONS.PAYMENT_READ);
  const { instituteId } = await requireFeeInstituteContext(access, PERMISSIONS.PAYMENT_READ);

  const payment = await Payment.findOne({ _id: toOid(paymentId), archivedAt: null }).byTenant(instituteId).lean();
  if (!payment) throw AppError.notFound('Payment not found.');
  assertBranchReadable(access, payment.branchId, { allowInstituteWideNull: false });

  if (isReprint) {
    const updated = await Payment.findOneAndUpdate(
      { _id: payment._id },
      { $inc: { reprintCount: 1 }, $set: { lastReprintedAt: new Date(), updatedBy: toOid(access.userId) } },
      { new: true }
    )
      .byTenant(instituteId)
      .lean();

    await PaymentAuditLog.create({
      instituteId,
      paymentId: payment._id,
      actorId: toOid(access.userId),
      action: PAYMENT_AUDIT_ACTIONS.RECEIPT_REPRINTED,
      reason: `Receipt reprinted (count: ${updated.reprintCount})`,
      occurredAt: new Date(),
    });
    return buildPrintableReceiptDTO({ instituteId, payment: updated, isReprint: true });
  }

  return buildPrintableReceiptDTO({ instituteId, payment, isReprint: false });
};

module.exports = {
  formatPeriodKey,
  generateUniqueReceiptNumber,
  buildPrintableReceiptDTO,
  getPaymentReceiptForStaff,
};
