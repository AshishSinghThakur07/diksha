// server/src/services/fees/studentFeeAssignment.service.js
// Student Fee Assignment, Bulk Preview, Duplicate Prevention & Frozen Snapshot Ledger Service (Module 36 Sprint 4).

const AcademicSession = require('../../models/AcademicSession');
const Batch = require('../../models/Batch');
const FeeAdjustment = require('../../models/FeeAdjustment');
const FeeInstallment = require('../../models/FeeInstallment');
const FeeStructure = require('../../models/FeeStructure');
const { FEE_STRUCTURE_STATUSES } = FeeStructure;
const Payment = require('../../models/Payment');
const Student = require('../../models/Student');
const StudentFee = require('../../models/StudentFee');
const { STUDENT_FEE_STATUSES, ACTIVE_OBLIGATION_STATUSES } = StudentFee;
const {
  allocateEqualInstallments,
  summarizeFeeComponents,
} = require('../../fees/calculations');
const AppError = require('../../utils/AppError');
const {
  PERMISSIONS,
  toOid,
  withFeeLedgerLock,
  requireFeeInstituteContext,
  assertStaffFeeRole,
  assertBranchReadable,
  assertBranchWritable,
  buildBranchReadFilter,
} = require('./feeAccess.service');

const DAY_MS = 24 * 60 * 60 * 1000;

const selectFeeComponentsForAssignment = (structure, { includeOptionalComponents = false, optionalComponentIds = [] } = {}) => {
  const optSet = new Set((optionalComponentIds || []).map(String));
  const selected = (structure.components || [])
    .filter((comp) => !comp.isOptional || includeOptionalComponents || optSet.has(String(comp._id)))
    .map((comp) => ({
      componentId: String(comp._id),
      componentType: comp.componentType,
      label: comp.label,
      amountMinor: comp.amountMinor,
      isOptional: Boolean(comp.isOptional),
    }));

  if (selected.length === 0) {
    throw AppError.badRequest('No fee components were selected for assignment.');
  }
  const { totalAmountMinor } = summarizeFeeComponents(selected);
  if (totalAmountMinor <= 0) {
    throw AppError.badRequest('Assigned fee obligation must be greater than zero.');
  }
  return { selected, originalAmountMinor: totalAmountMinor };
};

const buildFrozenFeeSnapshot = ({ structure, selectedComponents }) => ({
  feeStructureId: String(structure._id),
  name: structure.name,
  structureCode: structure.structureCode,
  version: structure.version,
  frequency: structure.frequency,
  recurrenceInterval: structure.recurrenceInterval || null,
  currency: structure.currency,
  components: selectedComponents,
  lateFeePolicy: structure.installmentConfig?.lateFeePolicy
    ? { ...structure.installmentConfig.lateFeePolicy }
    : { enabled: false, feeType: 'fixed', amountMinor: 0, percentage: 0, graceDays: 0 },
  capturedAt: new Date(),
});

const buildInitialInstallmentSpecs = ({ structure, originalAmountMinor, customInstallments = null }) => {
  const graceDays = Number(structure.installmentConfig?.lateFeePolicy?.graceDays || 0);

  if (Array.isArray(customInstallments) && customInstallments.length > 0) {
    const customSum = customInstallments.reduce((sum, item) => sum + Number(item.amountMinor || 0), 0);
    if (customSum !== originalAmountMinor) {
      throw AppError.badRequest(
        `Custom installment total (${customSum}) must match assigned fee total (${originalAmountMinor}).`,
        { code: 'INSTALLMENT_SUM_MISMATCH' }
      );
    }
    return customInstallments.map((item, idx) => {
      const dueDate = new Date(item.dueDate);
      const graceEndsAt = new Date(dueDate.getTime() + graceDays * DAY_MS);
      return {
        installmentNumber: idx + 1,
        label: item.label || `Installment ${idx + 1}`,
        amountMinor: item.amountMinor,
        dueDate,
        graceEndsAt,
      };
    });
  }

  const cfg = structure.installmentConfig || {};
  const count = cfg.enabled && cfg.installmentsCount > 1 ? cfg.installmentsCount : 1;
  const intervalDays = Number(cfg.intervalDays || 30);
  const firstDue = cfg.firstDueDate
    ? new Date(cfg.firstDueDate)
    : structure.defaultDueDate
      ? new Date(structure.defaultDueDate)
      : new Date(Date.now() + 15 * DAY_MS);

  const shares = allocateEqualInstallments(originalAmountMinor, count);
  return shares.map((amt, idx) => {
    const dueDate = new Date(firstDue.getTime() + idx * intervalDays * DAY_MS);
    const graceEndsAt = new Date(dueDate.getTime() + graceDays * DAY_MS);
    return {
      installmentNumber: idx + 1,
      label: count === 1 ? 'Full Payment' : `Installment ${idx + 1} of ${count}`,
      amountMinor: amt,
      dueDate,
      graceEndsAt,
    };
  });
};

const loadAssignableStructure = async ({ access, instituteId, feeStructureId }) => {
  const structure = await FeeStructure.findOne({ _id: toOid(feeStructureId), archivedAt: null })
    .byTenant(instituteId)
    .lean();
  if (!structure) {
    throw AppError.notFound('Fee structure not found.');
  }
  assertBranchReadable(access, structure.branchId, { allowInstituteWideNull: true });
  if (structure.status !== FEE_STRUCTURE_STATUSES.ACTIVE) {
    throw AppError.conflict(`Only active fee structures can be assigned (current status: "${structure.status}").`, {
      code: 'FEE_STRUCTURE_NOT_ACTIVE',
    });
  }
  return structure;
};

const createSingleStudentFeeLedger = async ({
  instituteId,
  actorUserId,
  structure,
  student,
  sessionId,
  batchId = null,
  selectedComponents,
  originalAmountMinor,
  installmentSpecs,
  notes = '',
}) => {
  const feeSnapshot = buildFrozenFeeSnapshot({ structure, selectedComponents });
  const branchId = student.branchId || structure.branchId || null;

  const studentFee = await StudentFee.create({
    instituteId,
    branchId,
    studentId: student._id,
    academicSessionId: sessionId,
    batchId: batchId ? toOid(batchId) : null,
    feeStructureId: structure._id,
    feeSnapshot,
    currency: structure.currency,
    originalAmountMinor,
    concessionAmountMinor: 0,
    penaltyAmountMinor: 0,
    waivedPenaltyMinor: 0,
    payableAmountMinor: originalAmountMinor,
    paidAmountMinor: 0,
    outstandingAmountMinor: originalAmountMinor,
    status: STUDENT_FEE_STATUSES.PENDING,
    notes: notes || '',
    assignedBy: actorUserId,
    assignedAt: new Date(),
    createdBy: actorUserId,
    updatedBy: actorUserId,
  });

  await FeeInstallment.insertMany(
    installmentSpecs.map((spec) => ({
      instituteId,
      branchId,
      studentFeeId: studentFee._id,
      studentId: student._id,
      installmentNumber: spec.installmentNumber,
      label: spec.label,
      amountMinor: spec.amountMinor,
      penaltyMinor: 0,
      waivedPenaltyMinor: 0,
      paidAmountMinor: 0,
      outstandingAmountMinor: spec.amountMinor,
      dueDate: spec.dueDate,
      graceEndsAt: spec.graceEndsAt,
      status: 'pending',
      createdBy: actorUserId,
      updatedBy: actorUserId,
    }))
  );

  return studentFee;
};

const assignStudentFee = async ({ access, rawBody }) => {
  assertStaffFeeRole(access, PERMISSIONS.FEE_ASSIGN);
  const { instituteId } = await requireFeeInstituteContext(access, PERMISSIONS.FEE_ASSIGN);

  const structure = await loadAssignableStructure({
    access,
    instituteId,
    feeStructureId: rawBody.feeStructureId,
  });

  const sessionId = toOid(rawBody.academicSessionId || structure.academicSessionId);
  const sessionDoc = await AcademicSession.findOne({ _id: sessionId, status: { $ne: 'archived' } })
    .byTenant(instituteId)
    .select('_id')
    .lean();
  if (!sessionDoc) {
    throw AppError.badRequest('Selected academic session does not exist or is archived.');
  }

  const student = await Student.findOne({ _id: toOid(rawBody.studentId), archivedAt: null })
    .byTenant(instituteId)
    .select('_id branchId firstName lastName admissionNumber status')
    .lean();
  if (!student) {
    throw AppError.notFound('Student not found.');
  }
  assertBranchWritable(access, student.branchId);
  if (structure.branchId && String(structure.branchId) !== String(student.branchId)) {
    throw AppError.badRequest('Fee structure belongs to a different branch than the student.');
  }

  if (rawBody.batchId) {
    const batch = await Batch.findOne({ _id: toOid(rawBody.batchId), archivedAt: null })
      .byTenant(instituteId)
      .select('_id branchId')
      .lean();
    if (!batch) {
      throw AppError.badRequest('Selected batch not found.');
    }
    assertBranchWritable(access, batch.branchId);
  }

  const { selected, originalAmountMinor } = selectFeeComponentsForAssignment(structure, rawBody);
  const installmentSpecs = buildInitialInstallmentSpecs({
    structure,
    originalAmountMinor,
    customInstallments: rawBody.customInstallments || null,
  });

  try {
    const created = await createSingleStudentFeeLedger({
      instituteId,
      actorUserId: toOid(access.userId),
      structure,
      student,
      sessionId,
      batchId: rawBody.batchId || null,
      selectedComponents: selected,
      originalAmountMinor,
      installmentSpecs,
      notes: rawBody.notes || '',
    });
    return getStudentFeeDetails({ access, studentFeeId: created._id });
  } catch (err) {
    if (err?.code === 11000) {
      throw AppError.conflict('This fee structure is already assigned to the student for the selected academic session.', {
        code: 'DUPLICATE_FEE_ASSIGNMENT',
      });
    }
    throw err;
  }
};

const resolveBulkCohort = async ({ access, instituteId, rawBody }) => {
  const structure = await loadAssignableStructure({
    access,
    instituteId,
    feeStructureId: rawBody.feeStructureId,
  });
  const sessionId = toOid(rawBody.academicSessionId || structure.academicSessionId);

  const studentIdSet = new Set((rawBody.studentIds || []).map(String));
  let batchDoc = null;
  if (rawBody.batchId) {
    batchDoc = await Batch.findOne({ _id: toOid(rawBody.batchId), archivedAt: null })
      .byTenant(instituteId)
      .select('_id branchId name batchCode students')
      .lean();
    if (!batchDoc) {
      throw AppError.notFound('Target batch not found.');
    }
    assertBranchWritable(access, batchDoc.branchId);
    for (const entry of batchDoc.students || []) {
      if (entry?.studentId) studentIdSet.add(String(entry.studentId));
    }
  }

  if (studentIdSet.size === 0) {
    return {
      structure,
      sessionId,
      batchDoc,
      eligibleStudents: [],
      alreadyAssignedIds: new Set(),
      blockedReasons: [],
    };
  }

  const candidateIds = [...studentIdSet].map(toOid);
  const students = await Student.find({ _id: { $in: candidateIds }, archivedAt: null })
    .byTenant(instituteId)
    .select('_id branchId firstName lastName admissionNumber status')
    .lean();

  const existingAssignments = await StudentFee.find({
    studentId: { $in: candidateIds },
    feeStructureId: structure._id,
    academicSessionId: sessionId,
    archivedAt: null,
    status: { $in: ACTIVE_OBLIGATION_STATUSES },
  })
    .byTenant(instituteId)
    .select('studentId')
    .lean();

  const alreadyAssignedIds = new Set(existingAssignments.map((a) => String(a.studentId)));
  const eligibleStudents = [];
  const skippedStudents = [];

  for (const stu of students) {
    const sid = String(stu._id);
    if (structure.branchId && String(structure.branchId) !== String(stu.branchId)) {
      skippedStudents.push({ studentId: sid, admissionNumber: stu.admissionNumber, reason: 'branch_mismatch' });
      continue;
    }
    if (access.role !== 'INSTITUTE_ADMIN' && (!stu.branchId || !access.branchGrants?.has(String(stu.branchId)))) {
      skippedStudents.push({ studentId: sid, admissionNumber: stu.admissionNumber, reason: 'out_of_branch_scope' });
      continue;
    }
    if (alreadyAssignedIds.has(sid)) {
      skippedStudents.push({ studentId: sid, admissionNumber: stu.admissionNumber, reason: 'already_assigned' });
      continue;
    }
    eligibleStudents.push(stu);
  }

  return {
    structure,
    sessionId,
    batchDoc,
    eligibleStudents,
    skippedStudents,
  };
};

const previewBulkFeeAssignment = async ({ access, rawBody }) => {
  assertStaffFeeRole(access, PERMISSIONS.FEE_ASSIGN);
  const { instituteId } = await requireFeeInstituteContext(access, PERMISSIONS.FEE_ASSIGN);

  const { structure, sessionId, batchDoc, eligibleStudents, skippedStudents } = await resolveBulkCohort({
    access,
    instituteId,
    rawBody,
  });

  const { selected, originalAmountMinor } = selectFeeComponentsForAssignment(structure, rawBody);
  const installmentSpecs = buildInitialInstallmentSpecs({ structure, originalAmountMinor });

  return {
    feeStructure: {
      feeStructureId: String(structure._id),
      name: structure.name,
      structureCode: structure.structureCode,
      currency: structure.currency,
      version: structure.version,
    },
    academicSessionId: String(sessionId),
    batchId: batchDoc ? String(batchDoc._id) : null,
    selectedComponents: selected,
    perStudentAmountMinor: originalAmountMinor,
    installmentsPerStudent: installmentSpecs.length,
    eligibleCount: eligibleStudents.length,
    skippedCount: skippedStudents.length,
    totalNewObligationMinor: eligibleStudents.length * originalAmountMinor,
    eligibleStudents: eligibleStudents.slice(0, 100).map((s) => ({
      studentId: String(s._id),
      fullName: [s.firstName, s.lastName].filter(Boolean).join(' ').trim(),
      admissionNumber: s.admissionNumber,
    })),
    skippedStudents: skippedStudents.slice(0, 100),
  };
};

const bulkAssignStudentFees = async ({ access, rawBody }) => {
  assertStaffFeeRole(access, PERMISSIONS.FEE_ASSIGN);
  const { instituteId } = await requireFeeInstituteContext(access, PERMISSIONS.FEE_ASSIGN);

  const { structure, sessionId, batchDoc, eligibleStudents, skippedStudents } = await resolveBulkCohort({
    access,
    instituteId,
    rawBody,
  });

  const { selected, originalAmountMinor } = selectFeeComponentsForAssignment(structure, rawBody);
  const installmentSpecs = buildInitialInstallmentSpecs({ structure, originalAmountMinor });

  const createdIds = [];
  const runtimeSkipped = [...skippedStudents];
  const actorUserId = toOid(access.userId);

  for (const stu of eligibleStudents) {
    try {
      const created = await createSingleStudentFeeLedger({
        instituteId,
        actorUserId,
        structure,
        student: stu,
        sessionId,
        batchId: batchDoc ? batchDoc._id : null,
        selectedComponents: selected,
        originalAmountMinor,
        installmentSpecs,
        notes: rawBody.notes || '',
      });
      createdIds.push(String(created._id));
    } catch (err) {
      if (err?.code === 11000) {
        runtimeSkipped.push({
          studentId: String(stu._id),
          admissionNumber: stu.admissionNumber,
          reason: 'already_assigned',
        });
      } else {
        throw err;
      }
    }
  }

  return {
    assignedCount: createdIds.length,
    skippedCount: runtimeSkipped.length,
    assignedStudentFeeIds: createdIds,
    skippedStudents: runtimeSkipped,
  };
};

const listStudentFees = async ({ access, query = {} }) => {
  assertStaffFeeRole(access, PERMISSIONS.FEE_READ);
  const { instituteId } = await requireFeeInstituteContext(access, PERMISSIONS.FEE_READ);

  const branchFilter = buildBranchReadFilter(access, query.branchId || null, { includeInstituteWide: false });
  const filter = { archivedAt: null, ...branchFilter };

  if (query.studentId) filter.studentId = toOid(query.studentId);
  if (query.batchId) filter.batchId = toOid(query.batchId);
  if (query.academicSessionId) filter.academicSessionId = toOid(query.academicSessionId);
  if (query.feeStructureId) filter.feeStructureId = toOid(query.feeStructureId);
  if (query.status) filter.status = query.status;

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
      { 'feeSnapshot.name': { $regex: escaped, $options: 'i' } },
      { 'feeSnapshot.structureCode': { $regex: escaped, $options: 'i' } },
      ...(stuIds.length > 0 ? [{ studentId: { $in: stuIds } }] : []),
    ];
  }

  const page = Math.max(1, Number(query.page) || 1);
  const limit = Math.max(1, Math.min(100, Number(query.limit) || 20));
  const skip = (page - 1) * limit;

  const [items, total] = await Promise.all([
    StudentFee.find(filter)
      .byTenant(instituteId)
      .populate({ path: 'studentId', select: '_id firstName lastName admissionNumber rollNumber branchId status', options: { tenantId: instituteId } })
      .populate({ path: 'academicSessionId', select: '_id name sessionCode status', options: { tenantId: instituteId } })
      .populate({ path: 'batchId', select: '_id name batchCode', options: { tenantId: instituteId } })
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    StudentFee.countDocuments(filter).byTenant(instituteId),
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

const loadScopedStudentFee = async ({ access, instituteId, studentFeeId, forWrite = false }) => {
  const fee = await StudentFee.findOne({ _id: toOid(studentFeeId), archivedAt: null })
    .byTenant(instituteId)
    .populate({ path: 'studentId', select: '_id firstName lastName admissionNumber rollNumber branchId status', ordered: true, options: { tenantId: instituteId } })
    .populate({ path: 'academicSessionId', select: '_id name sessionCode status', ordered: true, options: { tenantId: instituteId } })
    .populate({ path: 'batchId', select: '_id name batchCode', ordered: true, options: { tenantId: instituteId } })
    .lean();
  if (!fee) {
    throw AppError.notFound('Student fee record not found.');
  }
  const branchId = fee.branchId || fee.studentId?.branchId || null;
  if (forWrite) assertBranchWritable(access, branchId);
  else assertBranchReadable(access, branchId, { allowInstituteWideNull: false });
  return fee;
};

const getStudentFeeDetails = async ({ access, studentFeeId }) => {
  assertStaffFeeRole(access, PERMISSIONS.FEE_READ);
  const { instituteId } = await requireFeeInstituteContext(access, PERMISSIONS.FEE_READ);

  const fee = await loadScopedStudentFee({ access, instituteId, studentFeeId, forWrite: false });
  const [installments, adjustments] = await Promise.all([
    FeeInstallment.find({ studentFeeId: fee._id, archivedAt: null })
      .byTenant(instituteId)
      .sort({ installmentNumber: 1 })
      .lean(),
    FeeAdjustment.find({ studentFeeId: fee._id })
      .byTenant(instituteId)
      .sort({ createdAt: -1 })
      .lean(),
  ]);

  return {
    ...fee,
    installments,
    adjustments,
  };
};

const computeSummaryTotalsForStudent = async ({ instituteId, studentId }) => {
  const [fees, installments, recentPayments] = await Promise.all([
    StudentFee.find({
      studentId: toOid(studentId),
      archivedAt: null,
      status: { $ne: STUDENT_FEE_STATUSES.CANCELLED },
    })
      .byTenant(instituteId)
      .populate({ path: 'academicSessionId', select: '_id name sessionCode', options: { tenantId: instituteId } })
      .sort({ createdAt: -1 })
      .lean(),
    FeeInstallment.find({
      studentId: toOid(studentId),
      archivedAt: null,
      status: { $ne: 'cancelled' },
    })
      .byTenant(instituteId)
      .sort({ dueDate: 1, installmentNumber: 1 })
      .lean(),
    Payment.find({ studentId: toOid(studentId), archivedAt: null, status: { $in: Payment.CONFIRMED_COLLECTION_STATUSES } })
      .byTenant(instituteId)
      .select('_id receiptNumber studentFeeId amountMinor refundedAmountMinor currency paymentMethod receivedAt status')
      .sort({ receivedAt: -1, _id: -1 })
      .limit(10)
      .lean(),
  ]);

  let originalAmountMinor = 0;
  let concessionAmountMinor = 0;
  let penaltyAmountMinor = 0;
  let waivedPenaltyMinor = 0;
  let payableAmountMinor = 0;
  let paidAmountMinor = 0;
  let outstandingAmountMinor = 0;

  for (const f of fees) {
    originalAmountMinor += f.originalAmountMinor || 0;
    concessionAmountMinor += f.concessionAmountMinor || 0;
    penaltyAmountMinor += f.penaltyAmountMinor || 0;
    waivedPenaltyMinor += f.waivedPenaltyMinor || 0;
    payableAmountMinor += f.payableAmountMinor || 0;
    paidAmountMinor += f.paidAmountMinor || 0;
    outstandingAmountMinor += f.outstandingAmountMinor || 0;
  }

  const now = new Date();
  const overdueInstallments = installments.filter(
    (inst) => inst.outstandingAmountMinor > 0 && (inst.status === 'overdue' || new Date(inst.dueDate) < now)
  );
  const upcomingInstallments = installments.filter(
    (inst) => inst.outstandingAmountMinor > 0 && inst.status !== 'overdue' && new Date(inst.dueDate) >= now
  );

  return {
    totals: {
      originalAmountMinor,
      concessionAmountMinor,
      penaltyAmountMinor,
      waivedPenaltyMinor,
      payableAmountMinor,
      paidAmountMinor,
      outstandingAmountMinor,
      feesCount: fees.length,
      overdueInstallmentsCount: overdueInstallments.length,
      upcomingInstallmentsCount: upcomingInstallments.length,
    },
    fees,
    overdueInstallments,
    upcomingInstallments,
    recentPayments,
  };
};

const getStudentFeeSummary = async ({ access, studentId }) => {
  assertStaffFeeRole(access, PERMISSIONS.FEE_READ);
  const { instituteId, currency } = await requireFeeInstituteContext(access, PERMISSIONS.FEE_READ);

  const student = await Student.findOne({ _id: toOid(studentId), archivedAt: null })
    .byTenant(instituteId)
    .select('_id branchId firstName lastName admissionNumber rollNumber status')
    .lean();
  if (!student) {
    throw AppError.notFound('Student not found.');
  }
  assertBranchReadable(access, student.branchId, { allowInstituteWideNull: false });

  const summary = await computeSummaryTotalsForStudent({ instituteId, studentId: student._id });
  return {
    student,
    currency,
    ...summary,
  };
};

const updateStudentFeeMetadata = async ({ access, studentFeeId, rawBody }) => {
  assertStaffFeeRole(access, PERMISSIONS.FEE_ASSIGN);
  const { instituteId } = await requireFeeInstituteContext(access, PERMISSIONS.FEE_ASSIGN);

  const fee = await loadScopedStudentFee({ access, instituteId, studentFeeId, forWrite: true });
  if (fee.status === STUDENT_FEE_STATUSES.CANCELLED) {
    throw AppError.conflict('Cancelled student fees cannot be modified.');
  }

  const $set = { updatedBy: toOid(access.userId) };
  if (rawBody.notes !== undefined) $set.notes = rawBody.notes;
  if (rawBody.batchId !== undefined) {
    if (rawBody.batchId) {
      const batch = await Batch.findOne({ _id: toOid(rawBody.batchId), archivedAt: null })
        .byTenant(instituteId)
        .select('_id branchId')
        .lean();
      if (!batch) throw AppError.badRequest('Batch not found.');
      assertBranchWritable(access, batch.branchId);
    }
    $set.batchId = rawBody.batchId ? toOid(rawBody.batchId) : null;
  }

  return StudentFee.findOneAndUpdate({ _id: fee._id }, { $set }, { new: true })
    .byTenant(instituteId)
    .lean();
};

const cancelStudentFee = async ({ access, studentFeeId, reason }) => {
  assertStaffFeeRole(access, PERMISSIONS.FEE_ASSIGN);
  const { instituteId } = await requireFeeInstituteContext(access, PERMISSIONS.FEE_ASSIGN);

  const fee = await loadScopedStudentFee({ access, instituteId, studentFeeId, forWrite: true });
  if (fee.status === STUDENT_FEE_STATUSES.CANCELLED) {
    throw AppError.conflict('Student fee is already cancelled.');
  }
  if ((fee.paidAmountMinor || 0) > 0) {
    throw AppError.conflict('Fees with recorded payments cannot be cancelled directly; use refund/reversal workflows.', {
      code: 'CANNOT_CANCEL_PAID_FEE',
    });
  }

  const now = new Date();
  const updated = await StudentFee.findOneAndUpdate(
    { _id: fee._id, paidAmountMinor: 0, status: { $ne: STUDENT_FEE_STATUSES.CANCELLED } },
    {
      $set: {
        status: STUDENT_FEE_STATUSES.CANCELLED,
        cancelledAt: now,
        cancelledBy: toOid(access.userId),
        cancellationReason: reason,
        outstandingAmountMinor: 0,
        updatedBy: toOid(access.userId),
      },
    },
    { new: true }
  )
    .byTenant(instituteId)
    .lean();

  if (!updated) {
    throw AppError.conflict('Unable to cancel student fee due to concurrent payment or state change.');
  }

  await FeeInstallment.updateMany(
    { studentFeeId: fee._id, archivedAt: null },
    { $set: { status: 'cancelled', outstandingAmountMinor: 0, updatedBy: toOid(access.userId) } }
  ).byTenant(instituteId);

  return updated;
};

module.exports = {
  buildInitialInstallmentSpecs,
  loadScopedStudentFee,
  computeSummaryTotalsForStudent,
  assignStudentFee,
  previewBulkFeeAssignment,
  bulkAssignStudentFees,
  listStudentFees,
  getStudentFeeDetails,
  getStudentFeeSummary,
  updateStudentFeeMetadata,
  cancelStudentFee: (input) => withFeeLedgerLock(() => cancelStudentFee(input)),
};
