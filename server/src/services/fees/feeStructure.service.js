// server/src/services/fees/feeStructure.service.js
// Fee Structure CRUD, Versioning & Controlled Lifecycle Service (Module 36 Sprint 3).

const FeeStructure = require('../../models/FeeStructure');
const { FEE_STRUCTURE_STATUSES } = FeeStructure;
const StudentFee = require('../../models/StudentFee');
const { summarizeFeeComponents } = require('../../fees/calculations');
const AppError = require('../../utils/AppError');
const {
  PERMISSIONS,
  toOid,
  requireFeeInstituteContext,
  assertStaffFeeRole,
  assertBranchReadable,
  assertBranchWritable,
  buildBranchReadFilter,
  validateFeeStructureReferences,
} = require('./feeAccess.service');

const createFeeStructure = async ({ access, rawBody }) => {
  assertStaffFeeRole(access, PERMISSIONS.FEE_STRUCTURE_MANAGE);
  const { instituteId, currency } = await requireFeeInstituteContext(access, PERMISSIONS.FEE_STRUCTURE_MANAGE);

  await validateFeeStructureReferences({
    instituteId,
    access,
    branchId: rawBody.branchId ?? null,
    academicSessionId: rawBody.academicSessionId,
    applicableCourseIds: rawBody.applicableCourseIds,
    applicableBatchIds: rawBody.applicableBatchIds,
  });

  const { totalAmountMinor, mandatoryAmountMinor } = summarizeFeeComponents(rawBody.components);
  if (totalAmountMinor <= 0) {
    throw AppError.badRequest('Fee structure total amount must be greater than zero.');
  }

  try {
    const doc = await FeeStructure.create({
      instituteId,
      branchId: rawBody.branchId ? toOid(rawBody.branchId) : null,
      academicSessionId: toOid(rawBody.academicSessionId),
      name: rawBody.name,
      structureCode: rawBody.structureCode,
      description: rawBody.description || '',
      applicableCourseIds: (rawBody.applicableCourseIds || []).map(toOid),
      applicableBatchIds: (rawBody.applicableBatchIds || []).map(toOid),
      frequency: rawBody.frequency || 'one_time',
      recurrenceInterval: rawBody.frequency === 'recurring' ? rawBody.recurrenceInterval : null,
      currency,
      components: rawBody.components,
      totalAmountMinor,
      mandatoryAmountMinor,
      defaultDueDate: rawBody.defaultDueDate || null,
      installmentConfig: rawBody.installmentConfig || {},
      status: rawBody.status || FEE_STRUCTURE_STATUSES.DRAFT,
      version: 1,
      createdBy: toOid(access.userId),
      updatedBy: toOid(access.userId),
    });

    return FeeStructure.findOne({ _id: doc._id })
      .byTenant(instituteId)
      .populate({ path: 'academicSessionId', select: '_id name sessionCode status', options: { tenantId: instituteId } })
      .populate({ path: 'branchId', select: '_id name code', options: { tenantId: instituteId } })
      .lean();
  } catch (err) {
    if (err?.code === 11000) {
      throw AppError.conflict('A fee structure with this structure code already exists.', {
        code: 'DUPLICATE_FEE_STRUCTURE_CODE',
      });
    }
    throw err;
  }
};

const listFeeStructures = async ({ access, query = {} }) => {
  assertStaffFeeRole(access, PERMISSIONS.FEE_STRUCTURE_READ);
  const { instituteId } = await requireFeeInstituteContext(access, PERMISSIONS.FEE_STRUCTURE_READ);

  const branchFilter = buildBranchReadFilter(access, query.branchId || null, { includeInstituteWide: true });
  const filter = { archivedAt: null, ...branchFilter };

  if (query.academicSessionId) filter.academicSessionId = toOid(query.academicSessionId);
  if (query.frequency) filter.frequency = query.frequency;
  if (query.status) {
    filter.status = query.status;
    if (query.status === FEE_STRUCTURE_STATUSES.ARCHIVED) {
      delete filter.archivedAt;
    }
  } else {
    filter.status = { $ne: FEE_STRUCTURE_STATUSES.ARCHIVED };
  }

  if (query.search) {
    const escaped = query.search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    filter.$or = [
      { name: { $regex: escaped, $options: 'i' } },
      { structureCode: { $regex: escaped, $options: 'i' } },
    ];
  }

  const page = Math.max(1, Number(query.page) || 1);
  const limit = Math.max(1, Math.min(100, Number(query.limit) || 20));
  const skip = (page - 1) * limit;

  const [items, total] = await Promise.all([
    FeeStructure.find(filter)
      .byTenant(instituteId)
      .populate({ path: 'academicSessionId', select: '_id name sessionCode status', options: { tenantId: instituteId } })
      .populate({ path: 'branchId', select: '_id name code', options: { tenantId: instituteId } })
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    FeeStructure.countDocuments(filter).byTenant(instituteId),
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

const loadScopedStructure = async ({ access, instituteId, structureId, forWrite = false }) => {
  const doc = await FeeStructure.findOne({ _id: toOid(structureId) })
    .byTenant(instituteId)
    .populate({ path: 'academicSessionId', select: '_id name sessionCode status', options: { tenantId: instituteId } })
    .populate({ path: 'branchId', select: '_id name code', options: { tenantId: instituteId } })
    .lean();

  if (!doc) {
    throw AppError.notFound('Fee structure not found.');
  }

  const docBranchId = doc.branchId?._id ? doc.branchId._id : doc.branchId;
  if (forWrite) {
    assertBranchWritable(access, docBranchId);
  } else {
    assertBranchReadable(access, docBranchId, { allowInstituteWideNull: true });
  }
  return doc;
};

const getFeeStructureById = async ({ access, structureId }) => {
  assertStaffFeeRole(access, PERMISSIONS.FEE_STRUCTURE_READ);
  const { instituteId } = await requireFeeInstituteContext(access, PERMISSIONS.FEE_STRUCTURE_READ);

  const structure = await loadScopedStructure({ access, instituteId, structureId, forWrite: false });
  const assignedStudentsCount = await StudentFee.countDocuments({
    feeStructureId: structure._id,
    archivedAt: null,
    status: { $ne: 'cancelled' },
  }).byTenant(instituteId);

  return { ...structure, assignedStudentsCount };
};

const updateFeeStructure = async ({ access, structureId, rawBody }) => {
  assertStaffFeeRole(access, PERMISSIONS.FEE_STRUCTURE_MANAGE);
  const { instituteId } = await requireFeeInstituteContext(access, PERMISSIONS.FEE_STRUCTURE_MANAGE);

  const existing = await loadScopedStructure({ access, instituteId, structureId, forWrite: true });
  if (existing.status === FEE_STRUCTURE_STATUSES.ARCHIVED || existing.archivedAt) {
    throw AppError.conflict('Archived fee structures cannot be modified.', {
      code: 'FEE_STRUCTURE_ARCHIVED',
    });
  }

  const nextBranchId = rawBody.branchId !== undefined ? rawBody.branchId : existing.branchId?._id || existing.branchId || null;
  const nextSessionId = rawBody.academicSessionId || existing.academicSessionId?._id || existing.academicSessionId;
  const nextCourses = rawBody.applicableCourseIds !== undefined ? rawBody.applicableCourseIds : existing.applicableCourseIds;
  const nextBatches = rawBody.applicableBatchIds !== undefined ? rawBody.applicableBatchIds : existing.applicableBatchIds;
  const nextFreq = rawBody.frequency !== undefined ? rawBody.frequency : existing.frequency;
  const nextInterval = nextFreq === 'recurring'
    ? (rawBody.recurrenceInterval !== undefined ? rawBody.recurrenceInterval : existing.recurrenceInterval)
    : null;

  if (nextFreq === 'recurring' && !nextInterval) {
    throw AppError.badRequest('Recurrence interval is required when frequency is recurring.');
  }

  await validateFeeStructureReferences({
    instituteId,
    access,
    branchId: nextBranchId,
    academicSessionId: nextSessionId,
    applicableCourseIds: nextCourses,
    applicableBatchIds: nextBatches,
  });

  const $set = {
    branchId: nextBranchId ? toOid(nextBranchId) : null,
    academicSessionId: toOid(nextSessionId),
    applicableCourseIds: (nextCourses || []).map(toOid),
    applicableBatchIds: (nextBatches || []).map(toOid),
    frequency: nextFreq,
    recurrenceInterval: nextInterval,
    updatedBy: toOid(access.userId),
  };

  if (rawBody.name !== undefined) $set.name = rawBody.name;
  if (rawBody.description !== undefined) $set.description = rawBody.description;
  if (rawBody.defaultDueDate !== undefined) $set.defaultDueDate = rawBody.defaultDueDate;
  if (rawBody.installmentConfig !== undefined) $set.installmentConfig = rawBody.installmentConfig;

  let bumpVersion = false;
  if (rawBody.components !== undefined) {
    const { totalAmountMinor, mandatoryAmountMinor } = summarizeFeeComponents(rawBody.components);
    if (totalAmountMinor <= 0) {
      throw AppError.badRequest('Fee structure total amount must be greater than zero.');
    }
    $set.components = rawBody.components;
    $set.totalAmountMinor = totalAmountMinor;
    $set.mandatoryAmountMinor = mandatoryAmountMinor;
    bumpVersion = true;
  }

  const updatePayload = bumpVersion ? { $set, $inc: { version: 1 } } : { $set };
  const updated = await FeeStructure.findOneAndUpdate(
    { _id: existing._id, archivedAt: null },
    updatePayload,
    { new: true, runValidators: true }
  )
    .byTenant(instituteId)
    .populate({ path: 'academicSessionId', select: '_id name sessionCode status', options: { tenantId: instituteId } })
    .populate({ path: 'branchId', select: '_id name code', options: { tenantId: instituteId } })
    .lean();

  if (!updated) {
    throw AppError.notFound('Fee structure not found.');
  }
  return updated;
};

const ALLOWED_STATUS_TRANSITIONS = Object.freeze({
  [FEE_STRUCTURE_STATUSES.DRAFT]:    new Set([FEE_STRUCTURE_STATUSES.ACTIVE, FEE_STRUCTURE_STATUSES.ARCHIVED]),
  [FEE_STRUCTURE_STATUSES.ACTIVE]:   new Set([FEE_STRUCTURE_STATUSES.INACTIVE, FEE_STRUCTURE_STATUSES.ARCHIVED]),
  [FEE_STRUCTURE_STATUSES.INACTIVE]: new Set([FEE_STRUCTURE_STATUSES.ACTIVE, FEE_STRUCTURE_STATUSES.ARCHIVED]),
  [FEE_STRUCTURE_STATUSES.ARCHIVED]: new Set([]),
});

const transitionFeeStructureStatus = async ({ access, structureId, targetStatus }) => {
  assertStaffFeeRole(access, PERMISSIONS.FEE_STRUCTURE_MANAGE);
  const { instituteId } = await requireFeeInstituteContext(access, PERMISSIONS.FEE_STRUCTURE_MANAGE);

  const existing = await loadScopedStructure({ access, instituteId, structureId, forWrite: true });
  const allowed = ALLOWED_STATUS_TRANSITIONS[existing.status] || new Set();
  if (!allowed.has(targetStatus)) {
    throw AppError.conflict(`Cannot transition fee structure from "${existing.status}" to "${targetStatus}".`, {
      code: 'INVALID_FEE_STRUCTURE_TRANSITION',
    });
  }

  const $set = {
    status: targetStatus,
    updatedBy: toOid(access.userId),
    ...(targetStatus === FEE_STRUCTURE_STATUSES.ARCHIVED
      ? { archivedAt: new Date(), archivedBy: toOid(access.userId) }
      : {}),
  };

  return FeeStructure.findOneAndUpdate(
    { _id: existing._id, status: existing.status },
    { $set },
    { new: true }
  )
    .byTenant(instituteId)
    .lean();
};

module.exports = {
  createFeeStructure,
  listFeeStructures,
  getFeeStructureById,
  updateFeeStructure,
  transitionFeeStructureStatus,
};
