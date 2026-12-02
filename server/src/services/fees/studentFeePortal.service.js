// server/src/services/fees/studentFeePortal.service.js
// Self-Service Student & Guardian Fee Dashboard Service (Module 36 Sprint 8).

const { ROLES } = require('../../authorization/roles');
const AppError = require('../../utils/AppError');
const resultAccess = require('../results/resultAccess.service');
const { PERMISSIONS, requireFeeInstituteContext, toOid } = require('./feeAccess.service');
const { computeSummaryTotalsForStudent } = require('./studentFeeAssignment.service');
const { merchantFor } = require('../payments/razorpay.service');

const sanitizeFeeForPortal = (fee) => ({
  _id: fee._id,
  academicSessionId: fee.academicSessionId || null,
  feeSnapshot: fee.feeSnapshot
    ? {
        name: fee.feeSnapshot.name,
        structureCode: fee.feeSnapshot.structureCode,
        version: fee.feeSnapshot.version,
        frequency: fee.feeSnapshot.frequency,
        recurrenceInterval: fee.feeSnapshot.recurrenceInterval || null,
        components: fee.feeSnapshot.components || [],
      }
    : null,
  currency: fee.currency,
  originalAmountMinor: fee.originalAmountMinor,
  concessionAmountMinor: fee.concessionAmountMinor,
  penaltyAmountMinor: fee.penaltyAmountMinor,
  waivedPenaltyMinor: fee.waivedPenaltyMinor,
  payableAmountMinor: fee.payableAmountMinor,
  paidAmountMinor: fee.paidAmountMinor,
  outstandingAmountMinor: fee.outstandingAmountMinor,
  status: fee.status,
  assignedAt: fee.assignedAt,
});

const sanitizeInstallmentForPortal = (inst) => ({
  _id: inst._id,
  studentFeeId: inst.studentFeeId,
  installmentNumber: inst.installmentNumber,
  label: inst.label,
  amountMinor: inst.amountMinor,
  penaltyMinor: inst.penaltyMinor,
  waivedPenaltyMinor: inst.waivedPenaltyMinor,
  paidAmountMinor: inst.paidAmountMinor,
  outstandingAmountMinor: inst.outstandingAmountMinor,
  dueDate: inst.dueDate,
  graceEndsAt: inst.graceEndsAt,
  status: inst.status,
});

const getMyStudentFeeDashboard = async ({ access }) => {
  if (access?.role !== ROLES.STUDENT) {
    throw AppError.forbidden('Only authenticated students may view personal fee details.');
  }
  const { instituteId, currency } = await requireFeeInstituteContext(access, PERMISSIONS.FEE_READ_OWN);
  const stuCtx = await resultAccess.resolveStudentContext(access, { requireStudentRole: true });
  const summary = await computeSummaryTotalsForStudent({
    instituteId,
    studentId: toOid(stuCtx.student._id),
  });

  return {
    viewerTier: 'student',
    student: {
      _id: stuCtx.student._id,
      firstName: stuCtx.student.firstName,
      lastName: stuCtx.student.lastName,
      admissionNumber: stuCtx.student.admissionNumber,
    },
    currency,
    totals: summary.totals,
    fees: summary.fees.map(sanitizeFeeForPortal),
    overdueInstallments: summary.overdueInstallments.map(sanitizeInstallmentForPortal),
    upcomingInstallments: summary.upcomingInstallments.map(sanitizeInstallmentForPortal),
    recentPayments: summary.recentPayments,
    checkoutAvailable: Boolean(merchantFor('fees', String(instituteId))),
  };
};

const getChildStudentFeeDashboard = async ({ access, studentId }) => {
  if (access?.role !== ROLES.PARENT) {
    throw AppError.forbidden('Only authenticated parents may view linked child fee details.');
  }
  const { instituteId, currency } = await requireFeeInstituteContext(access, PERMISSIONS.FEE_READ_OWN);
  const { student } = await resultAccess.verifyParentChildLink({
    instituteId,
    access,
    studentId: toOid(studentId),
  });
  const summary = await computeSummaryTotalsForStudent({
    instituteId,
    studentId: toOid(student._id),
  });

  return {
    viewerTier: 'parent',
    student: {
      _id: student._id,
      firstName: student.firstName,
      lastName: student.lastName,
      admissionNumber: student.admissionNumber,
    },
    currency,
    totals: summary.totals,
    fees: summary.fees.map(sanitizeFeeForPortal),
    overdueInstallments: summary.overdueInstallments.map(sanitizeInstallmentForPortal),
    upcomingInstallments: summary.upcomingInstallments.map(sanitizeInstallmentForPortal),
    recentPayments: summary.recentPayments,
    checkoutAvailable: Boolean(merchantFor('fees', String(instituteId))),
  };
};

module.exports = {
  getMyStudentFeeDashboard,
  getChildStudentFeeDashboard,
};
