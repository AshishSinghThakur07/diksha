const StudentFee = require('../../models/StudentFee');
const Payment = require('../../models/Payment');
const PaymentAllocation = require('../../models/PaymentAllocation');
const PaymentAuditLog = require('../../models/PaymentAuditLog');
const { ROLES } = require('../../authorization/roles');
const AppError = require('../../utils/AppError');
const { PERMISSIONS, requireFeeInstituteContext, toOid, withFeeLedgerLock } = require('../fees/feeAccess.service');
const { resolveStudentContext, verifyParentChildLink } = require('../results/resultAccess.service');
const { applyVerifiedPaymentAllocationsToFee } = require('../fees/feePaymentIntegration.service');
const { capturePaymentAuditSnapshot, computeInstallmentAllocationPlan } = require('./payment.service');
const { generateUniqueReceiptNumber } = require('./paymentReceipt.service');

async function authorizedStudent(access, requestedStudentId) {
  const { instituteId } = await requireFeeInstituteContext(access, PERMISSIONS.FEE_READ_OWN);
  if (access.role === ROLES.STUDENT && !requestedStudentId) {
    return (await resolveStudentContext(access, { requireStudentRole: true })).student;
  }
  if (access.role === ROLES.PARENT && requestedStudentId) {
    const { parent, student } = await verifyParentChildLink({ instituteId, access, studentId: toOid(requestedStudentId) });
    if (parent.status !== 'active') throw AppError.forbidden('An active guardian profile is required.');
    return student;
  }
  throw AppError.forbidden();
}

async function checkoutQuote(access, feeId, requestedStudentId) {
  const student = await authorizedStudent(access, requestedStudentId);
  const fee = await StudentFee.findOne({ _id: feeId, studentId: student._id, archivedAt: null }).byTenant(access.instituteId).lean();
  if (!fee) throw AppError.notFound('Student fee not found.');
  if (fee.status === 'cancelled' || !Number.isSafeInteger(fee.outstandingAmountMinor) || fee.outstandingAmountMinor <= 0) {
    throw AppError.conflict('No outstanding balance is available to pay.');
  }
  if (fee.currency !== 'INR') throw AppError.conflict('Online fee payment is available in INR.');
  return { amountMinor: fee.outstandingAmountMinor, currency: fee.currency, description: 'Institute student fee' };
}

const BANK_METHODS = { card: 'card', upi: 'upi', netbanking: 'bank_transfer', bank_transfer: 'bank_transfer' };

async function settleFee(checkout, capture, capturedAt) {
  return withFeeLedgerLock(async () => {
    const instituteId = toOid(checkout.institute_id);
    const actorId = toOid(checkout.created_by);
    const fee = await StudentFee.findOne({ _id: checkout.student_fee_id, archivedAt: null }).byTenant(instituteId).lean();
    if (!fee || fee.status === 'cancelled' || fee.currency !== checkout.currency) {
      throw AppError.conflict('The fee obligation changed before settlement.', { code: 'FEE_CHANGED' });
    }
    const allocations = await computeInstallmentAllocationPlan({ instituteId, studentFee: fee, amountMinor: capture.amount });
    const { receiptNumber, periodKey } = await generateUniqueReceiptNumber({ instituteId, receivedAt: capturedAt });
    const payment = await Payment.create({
      instituteId, branchId: fee.branchId, studentId: fee.studentId, studentFeeId: fee._id,
      academicSessionId: fee.academicSessionId, batchId: fee.batchId, receiptNumber, receiptPeriodKey: periodKey,
      amountMinor: capture.amount, currency: checkout.currency,
      paymentMethod: Object.hasOwn(BANK_METHODS, capture.method) ? BANK_METHODS[capture.method] : 'other',
      receivedAt: capturedAt, verifiedAt: capturedAt, referenceNumber: capture.id, status: Payment.PAYMENT_STATUSES.CONFIRMED,
      collectedBy: actorId, createdBy: actorId, updatedBy: actorId,
    });
    await PaymentAllocation.insertMany(allocations.map((allocation) => ({
      instituteId, paymentId: payment._id, studentFeeId: fee._id, ...allocation,
      status: PaymentAllocation.ALLOCATION_STATUSES.APPLIED, createdBy: actorId, updatedBy: actorId,
    })));
    await applyVerifiedPaymentAllocationsToFee({ instituteId, studentFeeId: fee._id, allocations, actorUserId: actorId });
    await PaymentAuditLog.create({
      instituteId, paymentId: payment._id, actorId, action: PaymentAuditLog.PAYMENT_AUDIT_ACTIONS.PAYMENT_CONFIRMED,
      afterSnapshot: capturePaymentAuditSnapshot(payment), reason: 'Verified Razorpay capture', occurredAt: capturedAt,
    });
    return String(payment._id);
  });
}

module.exports = { checkoutQuote, settleFee };
