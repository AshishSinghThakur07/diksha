// server/src/services/assessment.service.js
// Core business logic for Assessment CRUD, academic/batch validation, immutable Question Snapshots,
// seeded random pool sampling, marks/schedule validation, lifecycle transitions & key-stripped preview (Module 29).

const crypto = require('crypto');
const AcademicSession = require('../models/AcademicSession');
const Assessment = require('../models/Assessment');
const AssessmentQuestion = require('../models/AssessmentQuestion');
const Batch = require('../models/Batch');
const Branch = require('../models/Branch');
const Course = require('../models/Course');
const CourseSubject = require('../models/CourseSubject');
const File = require('../models/File');
const Question = require('../models/Question');
const { QUESTION_STATUSES } = Question;
const QuestionBankItem = require('../models/QuestionBankItem');
const Subject = require('../models/Subject');
const User = require('../models/User');
const {
  ASSESSMENT_TYPES,
  ASSESSMENT_STATUSES,
  ASSESSMENT_VISIBILITY,
  NEGATIVE_MARKING_POLICIES,
  NAVIGATION_POLICIES,
  REVIEW_POLICIES,
  RESULT_RELEASE_POLICIES,
  SUBMISSION_POLICIES,
} = Assessment;
const { SELECTION_ORIGINS } = AssessmentQuestion;
const { PERMISSIONS, roleHasPermission } = require('../authorization/permissions');
const { ROLES, toCanonicalRole } = require('../authorization/roles');
const AppError = require('../utils/AppError');
const accessSvc = require('./assessmentAccess.service');
const { roundMarks, sanitizeQuestionForDelivery } = require('./questions/advancedQuestionContracts');
const { createSeededRng } = require('./mcq/mcqRandomization.service');
const { ensureFreshAssessments } = require('../jobs/assessmentScheduler');
const { onAssessmentPublished, onAssessmentScheduled, onAssessmentClosed } = require('./assessmentHooks.service');

const escapeRegex = (str) => String(str).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const formatCapabilities = ({ access, ctx, assessment }) => {
  const isStaff = accessSvc.STAFF_ROLES.has(access.role);
  const canMutate =
    isStaff &&
    (access.role === ROLES.INSTITUTE_ADMIN ||
      (access.role === ROLES.BRANCH_ADMIN &&
        (String(assessment.createdBy) === ctx.userIdStr || !assessment.branchId || ctx.branchGrants.has(String(assessment.branchId)))) ||
      (access.role === ROLES.TUTOR &&
        (String(assessment.createdBy) === ctx.userIdStr ||
          (assessment.batchIds || []).some((id) => ctx.assignedBatchIds.has(String(id))))));

  const isDraft = assessment.status === ASSESSMENT_STATUSES.DRAFT;
  const isArchived = assessment.status === ASSESSMENT_STATUSES.ARCHIVED;

  return {
    canEdit: canMutate && !isArchived && roleHasPermission(access.role, PERMISSIONS.ASSESSMENT_UPDATE),
    canEditQuestions: canMutate && isDraft && !assessment.snapshotLocked && roleHasPermission(access.role, PERMISSIONS.ASSESSMENT_UPDATE),
    canPublish:
      canMutate &&
      [ASSESSMENT_STATUSES.DRAFT, ASSESSMENT_STATUSES.SCHEDULED].includes(assessment.status) &&
      roleHasPermission(access.role, PERMISSIONS.ASSESSMENT_PUBLISH),
    canUnpublish:
      canMutate &&
      [ASSESSMENT_STATUSES.SCHEDULED, ASSESSMENT_STATUSES.PUBLISHED].includes(assessment.status) &&
      (assessment.attemptCount || 0) === 0 &&
      roleHasPermission(access.role, PERMISSIONS.ASSESSMENT_PUBLISH),
    canClose:
      canMutate &&
      [ASSESSMENT_STATUSES.PUBLISHED, ASSESSMENT_STATUSES.ACTIVE].includes(assessment.status) &&
      roleHasPermission(access.role, PERMISSIONS.ASSESSMENT_CLOSE),
    canArchive: canMutate && !isArchived && roleHasPermission(access.role, PERMISSIONS.ASSESSMENT_ARCHIVE),
    canCreateRevision: canMutate && !isDraft && roleHasPermission(access.role, PERMISSIONS.ASSESSMENT_CREATE),
    canViewAnswerKeys: accessSvc.canActorViewAnswerKeys({ access, ctx, assessment }),
  };
};

const hydrateAssessments = async (instituteId, docs, access, ctx) => {
  if (!docs || docs.length === 0) return [];

  const sessionIds = [...new Set(docs.map((d) => d.academicSessionId).filter(Boolean).map(String))];
  const courseIds = [...new Set(docs.map((d) => d.courseId).filter(Boolean).map(String))];
  const subjectIds = [...new Set(docs.map((d) => d.subjectId).filter(Boolean).map(String))];
  const branchIds = [...new Set(docs.map((d) => d.branchId).filter(Boolean).map(String))];
  const batchIds = [...new Set(docs.flatMap((d) => d.batchIds || []).filter(Boolean).map(String))];
  const creatorIds = [...new Set(docs.map((d) => d.createdBy).filter(Boolean).map(String))];

  const [sessions, courses, subjects, branches, batches, creators] = await Promise.all([
    sessionIds.length ? AcademicSession.find({ _id: { $in: sessionIds } }).byTenant(instituteId).select('name sessionCode').lean() : [],
    courseIds.length ? Course.find({ _id: { $in: courseIds } }).byTenant(instituteId).select('name courseCode').lean() : [],
    subjectIds.length ? Subject.find({ _id: { $in: subjectIds } }).byTenant(instituteId).select('name subjectCode').lean() : [],
    branchIds.length ? Branch.find({ _id: { $in: branchIds } }).byTenant(instituteId).select('name code').lean() : [],
    batchIds.length ? Batch.find({ _id: { $in: batchIds } }).byTenant(instituteId).select('name batchCode branchId').lean() : [],
    creatorIds.length ? User.find({ _id: { $in: creatorIds }, instituteId }).select('fullName role').lean() : [],
  ]);

  const toMap = (arr) => new Map(arr.map((x) => [String(x._id), x]));
  const sessionMap = toMap(sessions);
  const courseMap = toMap(courses);
  const subjectMap = toMap(subjects);
  const branchMap = toMap(branches);
  const batchMap = toMap(batches);
  const creatorMap = toMap(creators);

  return docs.map((doc) => {
    const plain = typeof doc.toObject === 'function' ? doc.toObject() : { ...doc };
    delete plain.clientRequestId;
    const u = plain.createdBy ? creatorMap.get(String(plain.createdBy)) || null : null;
    const asmBatches = (plain.batchIds || []).map((id) => batchMap.get(String(id))).filter(Boolean);

    return {
      ...plain,
      branch: plain.branchId ? branchMap.get(String(plain.branchId)) || null : null,
      academicSession: plain.academicSessionId ? sessionMap.get(String(plain.academicSessionId)) || null : null,
      course: plain.courseId ? courseMap.get(String(plain.courseId)) || null : null,
      subject: plain.subjectId ? subjectMap.get(String(plain.subjectId)) || null : null,
      batches: asmBatches.map((b) => ({ _id: b._id, name: b.name, batchCode: b.batchCode, branchId: b.branchId })),
      creator: u ? { id: String(u._id), fullName: u.fullName || 'Instructor', role: toCanonicalRole(u.role) || u.role } : null,
      capabilities: formatCapabilities({ access, ctx, assessment: plain }),
    };
  });
};

const getSummary = async ({ access, query = {} }) => {
  const instituteId = accessSvc.requireInstituteScope(access);
  if (!roleHasPermission(access.role, PERMISSIONS.ASSESSMENT_READ)) {
    throw AppError.forbidden('Your role does not have permission to view assessment summary.');
  }
  await ensureFreshAssessments(instituteId);
  const ctx = await accessSvc.resolveAssessmentActorContext(access);
  const scopeFilter = accessSvc.buildAssessmentReadScopeFilter({ ctx });
  const andConditions = [scopeFilter, { status: { $ne: ASSESSMENT_STATUSES.ARCHIVED } }];

  if (query.branchId) {
    if (ctx.role === ROLES.BRANCH_ADMIN && !ctx.branchGrants.has(String(query.branchId))) {
      throw AppError.forbidden('Requested branch is outside your assigned scope.');
    }
    andConditions.push({ branchId: query.branchId });
  }
  if (query.academicSessionId) andConditions.push({ academicSessionId: query.academicSessionId });
  if (query.courseId) andConditions.push({ courseId: query.courseId });
  if (query.subjectId) andConditions.push({ subjectId: query.subjectId });

  const filter = andConditions.length === 1 ? andConditions[0] : { $and: andConditions };
  const rows = await Assessment.find(filter)
    .byTenant(instituteId)
    .select('status assessmentType totalMarks questionCount')
    .lean();

  const byStatus = {
    draft: 0,
    scheduled: 0,
    published: 0,
    active: 0,
    closed: 0,
  };
  const byType = Object.fromEntries(ASSESSMENT_TYPES.map((t) => [t, 0]));
  let totalQuestionsConfigured = 0;

  for (const r of rows) {
    if (byStatus[r.status] !== undefined) byStatus[r.status] += 1;
    if (byType[r.assessmentType] !== undefined) byType[r.assessmentType] += 1;
    totalQuestionsConfigured += Number(r.questionCount || 0);
  }

  return {
    total: rows.length,
    byStatus,
    byType,
    totalQuestionsConfigured,
  };
};

const getMetadata = async ({ access }) => {
  const instituteId = accessSvc.requireInstituteScope(access);
  if (!roleHasPermission(access.role, PERMISSIONS.ASSESSMENT_READ)) {
    throw AppError.forbidden('Your role does not have permission to view assessments.');
  }
  const ctx = await accessSvc.resolveAssessmentActorContext(access);

  const batchFilter =
    ctx.role === ROLES.BRANCH_ADMIN
      ? { branchId: { $in: [...ctx.branchGrants] }, archivedAt: null }
      : ctx.role === ROLES.TUTOR
        ? { _id: { $in: [...ctx.assignedBatchIds] }, archivedAt: null }
        : ctx.role === ROLES.STUDENT
          ? { _id: { $in: [...ctx.enrolledBatchIds] }, archivedAt: null }
          : ctx.role === ROLES.PARENT
            ? { _id: { $in: [...ctx.childBatchIds] }, archivedAt: null }
            : { archivedAt: null };

  const branchFilter =
    ctx.role === ROLES.BRANCH_ADMIN
      ? { _id: { $in: [...ctx.branchGrants] }, archivedAt: null }
      : ctx.role === ROLES.TUTOR
        ? { _id: { $in: [...ctx.tutorBranchIds] }, archivedAt: null }
        : { archivedAt: null };

  const [sessions, courses, subjects, courseSubjects, branches, batches] = await Promise.all([
    AcademicSession.find({ archivedAt: null }).byTenant(instituteId).select('name sessionCode isCurrent branchId').sort({ startDate: -1 }).lean(),
    Course.find({ archivedAt: null }).byTenant(instituteId).select('name courseCode').sort({ name: 1 }).lean(),
    Subject.find({ archivedAt: null }).byTenant(instituteId).select('name subjectCode').sort({ name: 1 }).lean(),
    CourseSubject.find({ status: 'active' }).byTenant(instituteId).select('courseId subjectId order').sort({ order: 1 }).lean(),
    Branch.find(branchFilter).byTenant(instituteId).select('name code').sort({ name: 1 }).lean(),
    Batch.find(batchFilter).byTenant(instituteId).select('name batchCode branchId').sort({ name: 1 }).lean(),
  ]);

  return {
    assessmentTypes: ASSESSMENT_TYPES,
    statuses: Object.values(ASSESSMENT_STATUSES),
    visibilities: Object.values(ASSESSMENT_VISIBILITY),
    negativeMarkingPolicies: Object.values(NEGATIVE_MARKING_POLICIES),
    navigationPolicies: Object.values(NAVIGATION_POLICIES),
    reviewPolicies: Object.values(REVIEW_POLICIES),
    resultReleasePolicies: Object.values(RESULT_RELEASE_POLICIES),
    submissionPolicies: Object.values(SUBMISSION_POLICIES),
    sessions,
    courses,
    subjects,
    courseSubjects,
    branches,
    batches,
  };
};

const recomputeAssessmentTotals = async ({ instituteId, assessmentId, assessmentVersion = 1 }) => {
  const rows = await AssessmentQuestion.find({ assessmentId, assessmentVersion })
    .byTenant(instituteId)
    .select('marks')
    .lean();

  const questionCount = rows.length;
  const totalMarks = roundMarks(rows.reduce((sum, r) => sum + Number(r.marks || 0), 0), 2);

  const updated = await Assessment.findOneAndUpdate(
    { _id: assessmentId },
    { $set: { questionCount, totalMarks } },
    { new: true }
  ).byTenant(instituteId);

  return { questionCount, totalMarks, assessment: updated };
};

const hydrateAttachmentMap = async (instituteId, questions = []) => {
  const fileIds = [...new Set(questions.flatMap((q) => q.attachmentFileIds || []).filter(Boolean).map(String))];
  if (fileIds.length === 0) return new Map();
  const files = await File.find({ _id: { $in: fileIds }, status: 'active' })
    .byTenant(instituteId)
    .select('originalName mimeType sizeBytes extension')
    .lean();
  return new Map(
    files.map((f) => [
      String(f._id),
      {
        id: String(f._id),
        originalName: f.originalName,
        mimeType: f.mimeType,
        sizeBytes: f.sizeBytes,
        extension: f.extension,
      },
    ])
  );
};

const buildFrozenSnapshotFields = (q, fileMap = new Map()) => {
  const rawTc = q.typeConfig
    ? typeof q.typeConfig.toObject === 'function'
      ? q.typeConfig.toObject()
      : JSON.parse(JSON.stringify(q.typeConfig))
    : {};
  const rawKey = q.answerKey
    ? typeof q.answerKey.toObject === 'function'
      ? q.answerKey.toObject()
      : JSON.parse(JSON.stringify(q.answerKey))
    : {};
  const frozenOptions = (q.options || []).map((o, idx) => ({
    optionId: o.optionId,
    text: o.text,
    attachmentFileId: o.attachmentFileId || null,
    order: o.order ?? idx + 1,
  }));
  const frozenAttachments = (q.attachmentFileIds || []).map((id) => fileMap.get(String(id))).filter(Boolean);

  return {
    questionSnapshot: {
      questionText: q.questionText,
      options: frozenOptions,
      typeConfig: rawTc,
      attachmentFileIds: (q.attachmentFileIds || []).map((id) => id),
      attachments: frozenAttachments,
      difficulty: q.difficulty || 'medium',
      topic: q.topic || '',
      chapterNumber: q.chapterNumber ?? null,
      subjectId: q.subjectId || null,
    },
    snapshotAnswerKey: rawKey,
    snapshotExplanation: q.explanation || '',
  };
};

const assertAssessmentMutableForQuestions = (assessment) => {
  if (assessment.status === ASSESSMENT_STATUSES.ARCHIVED) {
    throw AppError.badRequest('Archived assessments cannot be modified.', { code: 'ASSESSMENT_ARCHIVED' });
  }
  if (assessment.snapshotLocked || assessment.status !== ASSESSMENT_STATUSES.DRAFT || (assessment.attemptCount || 0) > 0) {
    throw AppError.conflict(
      'This assessment has an immutable published snapshot. Unpublish (if zero attempts) or create a new revision before modifying questions.',
      { code: 'SNAPSHOT_IMMUTABLE' }
    );
  }
};

const createAssessment = async ({ access, payload }) => {
  const instituteId = accessSvc.requireInstituteScope(access);
  if (!roleHasPermission(access.role, PERMISSIONS.ASSESSMENT_CREATE)) {
    throw AppError.forbidden('Your role does not have permission to create assessments.');
  }

  const ctx = await accessSvc.resolveAssessmentActorContext(access);

  if (payload.clientRequestId) {
    const dup = await Assessment.findOne({ createdBy: access.userId, clientRequestId: payload.clientRequestId }).byTenant(instituteId);
    if (dup) {
      const [hydrated] = await hydrateAssessments(instituteId, [dup], access, ctx);
      return { assessment: hydrated, deduplicated: true };
    }
  }

  const scoped = await accessSvc.validateAssessmentScopeAndBatches({ access, ctx, payload });

  if (payload.startsAt && payload.endsAt && new Date(payload.endsAt) <= new Date(payload.startsAt)) {
    throw AppError.badRequest('Assessment end time must be after start time.', { code: 'INVALID_SCHEDULE_WINDOW' });
  }

  const doc = await Assessment.create({
    instituteId,
    branchId: scoped.branchId,
    academicSessionId: scoped.sessionId,
    courseId: scoped.courseId,
    subjectId: scoped.subjectId,
    chapterNumbers: payload.chapterNumbers || [],
    topics: payload.topics || [],
    batchIds: scoped.batchIds,
    assessmentType: payload.assessmentType || 'class_test',
    title: payload.title,
    description: payload.description || '',
    instructions: payload.instructions || '',
    questionCount: 0,
    totalMarks: 0,
    passingMarks: Number(payload.passingMarks || 0),
    negativeMarkingPolicy: payload.negativeMarkingPolicy || NEGATIVE_MARKING_POLICIES.USE_QUESTION_DEFAULT,
    customNegativeRatio: Number(payload.customNegativeRatio ?? 0.25),
    durationMinutes: Number(payload.durationMinutes || 60),
    startsAt: payload.startsAt || null,
    endsAt: payload.endsAt || null,
    scheduledPublishAt: payload.scheduledPublishAt || null,
    lateStartGraceMinutes: Number(payload.lateStartGraceMinutes || 0),
    maxAttempts: Number(payload.maxAttempts || 1),
    shuffleQuestions: Boolean(payload.shuffleQuestions),
    shuffleOptions: Boolean(payload.shuffleOptions),
    navigationPolicy: payload.navigationPolicy || NAVIGATION_POLICIES.FREE,
    reviewPolicy: payload.reviewPolicy || REVIEW_POLICIES.ALLOW_REVIEW_BEFORE_SUBMIT,
    resultReleasePolicy: payload.resultReleasePolicy || RESULT_RELEASE_POLICIES.IMMEDIATE,
    submissionPolicy: payload.submissionPolicy || SUBMISSION_POLICIES.STRICT_AUTO_SUBMIT,
    visibility: payload.visibility || ASSESSMENT_VISIBILITY.BATCH_RESTRICTED,
    status: ASSESSMENT_STATUSES.DRAFT,
    assessmentVersion: 1,
    snapshotLocked: false,
    attemptCount: 0,
    createdBy: access.userId,
    updatedBy: access.userId,
    ...(payload.clientRequestId ? { clientRequestId: payload.clientRequestId } : {}),
  });

  const [hydrated] = await hydrateAssessments(instituteId, [doc], access, ctx);
  return { assessment: hydrated, deduplicated: false };
};

const listAssessments = async ({ access, query = {} }) => {
  const instituteId = accessSvc.requireInstituteScope(access);
  if (!roleHasPermission(access.role, PERMISSIONS.ASSESSMENT_READ)) {
    throw AppError.forbidden('Your role does not have permission to view assessments.');
  }
  await ensureFreshAssessments(instituteId);

  const ctx = await accessSvc.resolveAssessmentActorContext(access);
  const scopeFilter = accessSvc.buildAssessmentReadScopeFilter({ ctx });
  const andConditions = [scopeFilter];

  if (query.status) {
    if (!accessSvc.STAFF_ROLES.has(access.role) && !accessSvc.STUDENT_VISIBLE_STATUSES.includes(query.status)) {
      return {
        items: [],
        pagination: { page: query.page || 1, limit: query.limit || 20, total: 0, totalPages: 1 },
      };
    }
    andConditions.push({ status: query.status });
  } else if (accessSvc.STAFF_ROLES.has(access.role)) {
    andConditions.push({ status: { $ne: ASSESSMENT_STATUSES.ARCHIVED } });
  }

  if (query.assessmentType) andConditions.push({ assessmentType: query.assessmentType });
  if (query.branchId) andConditions.push({ branchId: query.branchId });
  if (query.academicSessionId) andConditions.push({ academicSessionId: query.academicSessionId });
  if (query.courseId) andConditions.push({ courseId: query.courseId });
  if (query.subjectId) andConditions.push({ subjectId: query.subjectId });
  if (query.batchId) andConditions.push({ batchIds: query.batchId });
  if (query.chapterNumber !== undefined) andConditions.push({ chapterNumbers: Number(query.chapterNumber) });
  if (query.topic && String(query.topic).trim()) {
    andConditions.push({ topics: new RegExp(escapeRegex(String(query.topic).trim()), 'i') });
  }
  if (query.createdBy && accessSvc.STAFF_ROLES.has(access.role)) andConditions.push({ createdBy: query.createdBy });

  if (query.search && String(query.search).trim()) {
    const rx = new RegExp(escapeRegex(String(query.search).trim()), 'i');
    andConditions.push({ $or: [{ title: rx }, { description: rx }, { topics: rx }] });
  }

  const filter = andConditions.length === 1 ? andConditions[0] : { $and: andConditions };
  const page = Math.max(1, Number(query.page) || 1);
  const limit = Math.min(50, Math.max(1, Number(query.limit) || 20));
  const skip = (page - 1) * limit;
  const dir = query.sortOrder === 'asc' ? 1 : -1;
  const sortField = ['createdAt', 'updatedAt', 'startsAt', 'endsAt', 'totalMarks', 'title'].includes(query.sortBy)
    ? query.sortBy
    : 'createdAt';

  const [total, rows] = await Promise.all([
    Assessment.countDocuments(filter).byTenant(instituteId),
    Assessment.find(filter)
      .byTenant(instituteId)
      .sort({ [sortField]: dir, _id: -1 })
      .skip(skip)
      .limit(limit),
  ]);

  const items = await hydrateAssessments(instituteId, rows, access, ctx);
  return {
    items,
    pagination: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
  };
};

const getAssessmentById = async ({ access, assessmentId, includeAnswerKey = false }) => {
  const instituteId = accessSvc.requireInstituteScope(access);
  if (!roleHasPermission(access.role, PERMISSIONS.ASSESSMENT_READ)) {
    throw AppError.forbidden('Your role does not have permission to read assessments.');
  }
  await ensureFreshAssessments(instituteId);

  const ctx = await accessSvc.resolveAssessmentActorContext(access);
  const doc = await Assessment.findOne({ _id: assessmentId }).byTenant(instituteId);
  if (!doc || !accessSvc.canActorReadAssessment({ access, ctx, assessment: doc })) {
    throw AppError.notFound('Assessment not found.');
  }

  const [hydrated] = await hydrateAssessments(instituteId, [doc], access, ctx);
  const allowSecret = Boolean(includeAnswerKey) && accessSvc.canActorViewAnswerKeys({ access, ctx, assessment: doc });

  const qQuery = AssessmentQuestion.find({ assessmentId: doc._id, assessmentVersion: doc.assessmentVersion })
    .byTenant(instituteId)
    .sort({ order: 1, _id: 1 });
  if (allowSecret) qQuery.select('+snapshotAnswerKey +snapshotExplanation');
  const qRows = await qQuery;

  const questions = qRows.map((row) => row.toSafeJSON({ includeAnswerKey: allowSecret }));
  return { assessment: hydrated, questions, includeAnswerKey: allowSecret };
};

const updateAssessment = async ({ access, assessmentId, payload }) => {
  const instituteId = accessSvc.requireInstituteScope(access);
  const ctx = await accessSvc.resolveAssessmentActorContext(access);
  const existing = await Assessment.findOne({ _id: assessmentId }).byTenant(instituteId);
  if (!existing) {
    throw AppError.notFound('Assessment not found.');
  }

  accessSvc.assertActorCanMutateAssessment({
    access,
    ctx,
    assessment: existing,
    permission: PERMISSIONS.ASSESSMENT_UPDATE,
  });

  if (existing.status === ASSESSMENT_STATUSES.ARCHIVED) {
    throw AppError.badRequest('Archived assessments cannot be modified.', { code: 'ASSESSMENT_ARCHIVED' });
  }

  if (payload.expectedUpdatedAt) {
    const expectedMs = new Date(payload.expectedUpdatedAt).getTime();
    const actualMs = existing.updatedAt ? new Date(existing.updatedAt).getTime() : 0;
    if (Math.abs(expectedMs - actualMs) > 5) {
      throw AppError.conflict('This assessment was updated elsewhere. Refresh before saving.', {
        code: 'CONCURRENT_MODIFICATION',
      });
    }
  }

  const structuralFields = ['branchId', 'courseId', 'subjectId', 'passingMarks', 'negativeMarkingPolicy', 'customNegativeRatio', 'durationMinutes', 'visibility'];
  const touchesLocked = structuralFields.some((f) => payload[f] !== undefined);
  if (touchesLocked && (existing.snapshotLocked || existing.status !== ASSESSMENT_STATUSES.DRAFT || (existing.attemptCount || 0) > 0)) {
    throw AppError.conflict('Cannot alter structural assessment policies while published/active without creating a new revision.', {
      code: 'SNAPSHOT_IMMUTABLE',
    });
  }

  const scoped = await accessSvc.validateAssessmentScopeAndBatches({ access, ctx, payload, existing });
  const editableFields = [
    'chapterNumbers',
    'topics',
    'assessmentType',
    'title',
    'description',
    'instructions',
    'passingMarks',
    'negativeMarkingPolicy',
    'customNegativeRatio',
    'durationMinutes',
    'startsAt',
    'endsAt',
    'scheduledPublishAt',
    'lateStartGraceMinutes',
    'maxAttempts',
    'shuffleQuestions',
    'shuffleOptions',
    'navigationPolicy',
    'reviewPolicy',
    'resultReleasePolicy',
    'submissionPolicy',
    'visibility',
  ];

  const policyChanged =
    payload.negativeMarkingPolicy !== undefined || payload.customNegativeRatio !== undefined;

  existing.branchId = scoped.branchId;
  existing.academicSessionId = scoped.sessionId;
  existing.courseId = scoped.courseId;
  existing.subjectId = scoped.subjectId;
  existing.batchIds = scoped.batchIds;
  for (const field of editableFields) {
    if (payload[field] !== undefined) existing[field] = payload[field];
  }
  existing.updatedBy = access.userId;

  await existing.save();

  if (
    policyChanged &&
    existing.status === ASSESSMENT_STATUSES.DRAFT &&
    !existing.snapshotLocked &&
    [NEGATIVE_MARKING_POLICIES.DISABLED, NEGATIVE_MARKING_POLICIES.CUSTOM_RATIO].includes(existing.negativeMarkingPolicy)
  ) {
    const items = await AssessmentQuestion.find({
      assessmentId: existing._id,
      assessmentVersion: existing.assessmentVersion,
    }).byTenant(instituteId);
    for (const item of items) {
      const nextNeg =
        existing.negativeMarkingPolicy === NEGATIVE_MARKING_POLICIES.DISABLED
          ? 0
          : Math.min(item.marks, roundMarks(Number(item.marks) * Number(existing.customNegativeRatio || 0), 2));
      if (item.negativeMarks !== nextNeg) {
        item.negativeMarks = nextNeg;
        item.updatedBy = access.userId;
        await item.save();
      }
    }
  }

  const [hydrated] = await hydrateAssessments(instituteId, [existing], access, ctx);
  return hydrated;
};

const addQuestions = async ({ access, assessmentId, items }) => {
  const instituteId = accessSvc.requireInstituteScope(access);
  const ctx = await accessSvc.resolveAssessmentActorContext(access);
  const assessment = await Assessment.findOne({ _id: assessmentId }).byTenant(instituteId);
  if (!assessment) throw AppError.notFound('Assessment not found.');

  accessSvc.assertActorCanMutateAssessment({ access, ctx, assessment, permission: PERMISSIONS.ASSESSMENT_UPDATE });
  assertAssessmentMutableForQuestions(assessment);

  const qIds = items.map((i) => String(i.questionId));
  if (new Set(qIds).size !== qIds.length) {
    throw AppError.badRequest('Duplicate question IDs in the same add request are not allowed.', { code: 'DUPLICATE_QUESTION' });
  }

  const questions = await Question.find({ _id: { $in: qIds } })
    .select('+answerKey +explanation')
    .byTenant(instituteId);
  const qMap = new Map(questions.map((q) => [String(q._id), q]));
  const fileMap = await hydrateAttachmentMap(instituteId, questions);

  const existingItems = await AssessmentQuestion.find({
    assessmentId: assessment._id,
    assessmentVersion: assessment.assessmentVersion,
  })
    .byTenant(instituteId)
    .select('questionId order')
    .lean();

  const existingSet = new Set(existingItems.map((e) => String(e.questionId)));
  let nextOrder = existingItems.reduce((m, e) => Math.max(m, e.order || 0), 0) + 1;

  const docsToInsert = [];
  for (const entry of items) {
    const qid = String(entry.questionId);
    const qDoc = qMap.get(qid);
    if (!qDoc || !accessSvc.canTutorOrAdminSelectQuestion({ access, ctx, question: qDoc })) {
      throw AppError.forbidden(`Question "${qid}" is unavailable or outside your permitted scope.`);
    }
    if (existingSet.has(qid)) {
      throw AppError.conflict(`Question "${qid}" is already in this assessment.`, { code: 'DUPLICATE_ASSESSMENT_QUESTION' });
    }
    const marks = entry.marks !== undefined ? Number(entry.marks) : Number(qDoc.marks || 1);
    const neg =
      entry.negativeMarks !== undefined
        ? Number(entry.negativeMarks)
        : assessment.negativeMarkingPolicy === NEGATIVE_MARKING_POLICIES.DISABLED
          ? 0
          : assessment.negativeMarkingPolicy === NEGATIVE_MARKING_POLICIES.CUSTOM_RATIO
            ? roundMarks(marks * Number(assessment.customNegativeRatio || 0), 2)
            : Number(qDoc.negativeMarks || 0);

    if (neg > marks) {
      throw AppError.badRequest(`Negative marks (${neg}) cannot exceed positive marks (${marks}).`, {
        code: 'INVALID_MARKS_CONFIGURATION',
      });
    }

    const frozen = buildFrozenSnapshotFields(qDoc, fileMap);
    docsToInsert.push({
      instituteId,
      assessmentId: assessment._id,
      assessmentVersion: assessment.assessmentVersion,
      questionId: qDoc._id,
      questionVersion: Number(qDoc.version || 1),
      order: entry.order || nextOrder++,
      sectionTitle: entry.sectionTitle || 'General',
      marks,
      negativeMarks: neg,
      partialMarkingAllowed:
        entry.partialMarkingAllowed !== undefined ? Boolean(entry.partialMarkingAllowed) : Boolean(qDoc.partialMarkingAllowed),
      isRequired: entry.isRequired !== undefined ? Boolean(entry.isRequired) : true,
      questionType: qDoc.questionType,
      evaluationMethod: qDoc.evaluationMethod || 'auto',
      selectionOrigin: SELECTION_ORIGINS.MANUAL,
      ...frozen,
      createdBy: access.userId,
      updatedBy: access.userId,
    });
  }

  await AssessmentQuestion.insertMany(docsToInsert);
  await Question.updateMany({ _id: { $in: qIds } }, { $inc: { usageCount: 1 } }).byTenant(instituteId);
  await recomputeAssessmentTotals({ instituteId, assessmentId: assessment._id, assessmentVersion: assessment.assessmentVersion });

  return getAssessmentById({ access, assessmentId, includeAnswerKey: true });
};

const updateAssessmentQuestion = async ({ access, assessmentId, questionId, payload }) => {
  const instituteId = accessSvc.requireInstituteScope(access);
  const ctx = await accessSvc.resolveAssessmentActorContext(access);
  const assessment = await Assessment.findOne({ _id: assessmentId }).byTenant(instituteId);
  if (!assessment) throw AppError.notFound('Assessment not found.');

  accessSvc.assertActorCanMutateAssessment({ access, ctx, assessment, permission: PERMISSIONS.ASSESSMENT_UPDATE });
  assertAssessmentMutableForQuestions(assessment);

  const item = await AssessmentQuestion.findOne({
    assessmentId: assessment._id,
    assessmentVersion: assessment.assessmentVersion,
    questionId,
  }).byTenant(instituteId);
  if (!item) throw AppError.notFound('Assessment question item not found.');

  if (payload.marks !== undefined) item.marks = Number(payload.marks);
  if (payload.negativeMarks !== undefined) item.negativeMarks = Number(payload.negativeMarks);
  if (payload.partialMarkingAllowed !== undefined) item.partialMarkingAllowed = Boolean(payload.partialMarkingAllowed);
  if (payload.sectionTitle !== undefined) item.sectionTitle = payload.sectionTitle;
  if (payload.isRequired !== undefined) item.isRequired = Boolean(payload.isRequired);
  item.updatedBy = access.userId;

  await item.save();
  await recomputeAssessmentTotals({ instituteId, assessmentId: assessment._id, assessmentVersion: assessment.assessmentVersion });
  return getAssessmentById({ access, assessmentId, includeAnswerKey: true });
};

const removeQuestion = async ({ access, assessmentId, questionId }) => {
  const instituteId = accessSvc.requireInstituteScope(access);
  const ctx = await accessSvc.resolveAssessmentActorContext(access);
  const assessment = await Assessment.findOne({ _id: assessmentId }).byTenant(instituteId);
  if (!assessment) throw AppError.notFound('Assessment not found.');

  accessSvc.assertActorCanMutateAssessment({ access, ctx, assessment, permission: PERMISSIONS.ASSESSMENT_UPDATE });
  assertAssessmentMutableForQuestions(assessment);

  const removed = await AssessmentQuestion.findOneAndDelete({
    assessmentId: assessment._id,
    assessmentVersion: assessment.assessmentVersion,
    questionId,
  }).byTenant(instituteId);
  if (!removed) throw AppError.notFound('Question is not part of this assessment.');

  const remaining = await AssessmentQuestion.find({
    assessmentId: assessment._id,
    assessmentVersion: assessment.assessmentVersion,
  })
    .byTenant(instituteId)
    .sort({ order: 1, _id: 1 });

  for (let i = 0; i < remaining.length; i += 1) {
    if (remaining[i].order !== i + 1) {
      remaining[i].order = i + 1;
      await remaining[i].save();
    }
  }

  await recomputeAssessmentTotals({ instituteId, assessmentId: assessment._id, assessmentVersion: assessment.assessmentVersion });
  return getAssessmentById({ access, assessmentId, includeAnswerKey: true });
};

const reorderQuestions = async ({ access, assessmentId, orderedQuestionIds }) => {
  const instituteId = accessSvc.requireInstituteScope(access);
  const ctx = await accessSvc.resolveAssessmentActorContext(access);
  const assessment = await Assessment.findOne({ _id: assessmentId }).byTenant(instituteId);
  if (!assessment) throw AppError.notFound('Assessment not found.');

  accessSvc.assertActorCanMutateAssessment({ access, ctx, assessment, permission: PERMISSIONS.ASSESSMENT_UPDATE });
  assertAssessmentMutableForQuestions(assessment);

  const items = await AssessmentQuestion.find({
    assessmentId: assessment._id,
    assessmentVersion: assessment.assessmentVersion,
  }).byTenant(instituteId);

  if (items.length !== orderedQuestionIds.length) {
    throw AppError.badRequest('Reorder list must match every question currently in the assessment.');
  }
  const byQid = new Map(items.map((it) => [String(it.questionId), it]));
  for (let i = 0; i < orderedQuestionIds.length; i += 1) {
    const doc = byQid.get(String(orderedQuestionIds[i]));
    if (!doc) throw AppError.badRequest(`Question "${orderedQuestionIds[i]}" does not belong to this assessment.`);
    doc.order = i + 1;
    await doc.save();
  }
  return getAssessmentById({ access, assessmentId, includeAnswerKey: true });
};

const sampleRandomPool = async ({ access, assessmentId, payload }) => {
  const instituteId = accessSvc.requireInstituteScope(access);
  const ctx = await accessSvc.resolveAssessmentActorContext(access);
  const assessment = await Assessment.findOne({ _id: assessmentId }).byTenant(instituteId);
  if (!assessment) throw AppError.notFound('Assessment not found.');

  accessSvc.assertActorCanMutateAssessment({ access, ctx, assessment, permission: PERMISSIONS.ASSESSMENT_UPDATE });
  assertAssessmentMutableForQuestions(assessment);

  const seed = payload.seed && String(payload.seed).trim()
    ? String(payload.seed).trim()
    : `pool-${crypto.createHash('sha256').update(`${assessmentId}:${Date.now()}`).digest('hex').slice(0, 12)}`;

  if (payload.replaceExisting) {
    await AssessmentQuestion.deleteMany({ assessmentId: assessment._id, assessmentVersion: assessment.assessmentVersion }).byTenant(instituteId);
  }

  const existing = payload.replaceExisting
    ? []
    : await AssessmentQuestion.find({ assessmentId: assessment._id, assessmentVersion: assessment.assessmentVersion })
        .byTenant(instituteId)
        .select('questionId order')
        .lean();

  const chosenSet = new Set(existing.map((e) => String(e.questionId)));
  let nextOrder = existing.reduce((m, e) => Math.max(m, e.order || 0), 0) + 1;
  const sampledDocs = [];

  for (let rIdx = 0; rIdx < payload.rules.length; rIdx += 1) {
    const rule = payload.rules[rIdx];
    const query = { status: QUESTION_STATUSES.PUBLISHED };

    if (access.role === ROLES.BRANCH_ADMIN) {
      query.$or = [{ branchId: null }, { branchId: { $in: [...ctx.branchGrants] } }, { createdBy: ctx.userIdStr }];
    } else if (access.role === ROLES.TUTOR) {
      query.$or = [{ createdBy: ctx.userIdStr }, { branchId: null }, { branchId: { $in: [...ctx.tutorBranchIds] } }];
    }

    if (rule.questionBankId) {
      await accessSvc.assertTutorOrAdminBankReadable({ access, ctx, bankId: rule.questionBankId, instituteId });
      const links = await QuestionBankItem.find({ questionBankId: rule.questionBankId }).byTenant(instituteId).select('questionId').lean();
      query._id = { $in: links.map((l) => l.questionId) };
    }
    if (rule.subjectId || assessment.subjectId) query.subjectId = rule.subjectId || assessment.subjectId;
    if (rule.chapterNumber) query.chapterNumber = rule.chapterNumber;
    if (rule.topic && String(rule.topic).trim()) query.topic = new RegExp(escapeRegex(String(rule.topic).trim()), 'i');
    if (rule.difficulty && rule.difficulty !== 'all') query.difficulty = rule.difficulty;
    if (rule.questionType && rule.questionType !== 'all') query.questionType = rule.questionType;

    const candidates = await Question.find(query)
      .select('+answerKey +explanation')
      .byTenant(instituteId)
      .sort({ _id: 1 });

    const eligible = candidates.filter((q) => !chosenSet.has(String(q._id)) && accessSvc.canTutorOrAdminSelectQuestion({ access, ctx, question: q }));
    if (eligible.length < rule.requestedCount) {
      throw AppError.badRequest(
        `Insufficient published questions matching rule #${rIdx + 1} (requested ${rule.requestedCount}, available ${eligible.length}).`,
        { code: 'INSUFFICIENT_QUESTION_POOL' }
      );
    }

    const rng = createSeededRng(`${seed}:rule:${rIdx}`);
    const shuffled = [...eligible];
    for (let i = shuffled.length - 1; i > 0; i -= 1) {
      const j = Math.floor(rng() * (i + 1));
      [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
    }

    const picked = shuffled.slice(0, rule.requestedCount);
    const pickedFileMap = await hydrateAttachmentMap(instituteId, picked);
    for (const qDoc of picked) {
      chosenSet.add(String(qDoc._id));
      const marks = Number(qDoc.marks || 1);
      const neg =
        assessment.negativeMarkingPolicy === NEGATIVE_MARKING_POLICIES.DISABLED
          ? 0
          : assessment.negativeMarkingPolicy === NEGATIVE_MARKING_POLICIES.CUSTOM_RATIO
            ? roundMarks(marks * Number(assessment.customNegativeRatio || 0), 2)
            : Number(qDoc.negativeMarks || 0);

      sampledDocs.push({
        instituteId,
        assessmentId: assessment._id,
        assessmentVersion: assessment.assessmentVersion,
        questionId: qDoc._id,
        questionVersion: Number(qDoc.version || 1),
        order: nextOrder++,
        sectionTitle: payload.sectionTitle || 'General',
        marks,
        negativeMarks: Math.min(marks, neg),
        partialMarkingAllowed: Boolean(qDoc.partialMarkingAllowed),
        isRequired: true,
        questionType: qDoc.questionType,
        evaluationMethod: qDoc.evaluationMethod || 'auto',
        selectionOrigin: SELECTION_ORIGINS.RANDOM_POOL,
        ...buildFrozenSnapshotFields(qDoc, pickedFileMap),
        createdBy: access.userId,
        updatedBy: access.userId,
      });
    }
  }

  if (sampledDocs.length > 0) {
    await AssessmentQuestion.insertMany(sampledDocs);
    await Question.updateMany({ _id: { $in: sampledDocs.map((d) => d.questionId) } }, { $inc: { usageCount: 1 } }).byTenant(instituteId);
  }

  assessment.blueprint = {
    selectionMode: payload.replaceExisting ? 'random_pool' : 'mixed',
    seed,
    poolRules: payload.rules,
    sampledAt: new Date(),
  };
  assessment.updatedBy = access.userId;
  await assessment.save();
  await recomputeAssessmentTotals({ instituteId, assessmentId: assessment._id, assessmentVersion: assessment.assessmentVersion });

  return getAssessmentById({ access, assessmentId, includeAnswerKey: true });
};

const evaluateConfigurationIssues = async ({ instituteId, assessment }) => {
  const issues = [];
  const rows = await AssessmentQuestion.find({
    assessmentId: assessment._id,
    assessmentVersion: assessment.assessmentVersion,
  })
    .byTenant(instituteId)
    .select('marks negativeMarks questionType evaluationMethod')
    .lean();

  const computedMarks = roundMarks(rows.reduce((sum, r) => sum + Number(r.marks || 0), 0), 2);
  const totalNegativeMarks = roundMarks(rows.reduce((sum, r) => sum + Number(r.negativeMarks || 0), 0), 2);
  const typeBreakdown = {};
  const evaluationBreakdown = { auto: 0, hybrid: 0, manual: 0 };
  for (const r of rows) {
    typeBreakdown[r.questionType] = (typeBreakdown[r.questionType] || 0) + 1;
    const ev = r.evaluationMethod || 'auto';
    if (evaluationBreakdown[ev] !== undefined) evaluationBreakdown[ev] += 1;
  }

  if (rows.length < 1) issues.push('Add at least 1 question before publishing.');
  if (computedMarks <= 0) issues.push('Total assessment marks must be greater than zero.');
  if (Number(assessment.passingMarks || 0) > computedMarks) {
    issues.push(`Passing marks (${assessment.passingMarks}) cannot exceed computed total marks (${computedMarks}).`);
  }
  if (assessment.visibility === ASSESSMENT_VISIBILITY.BATCH_RESTRICTED && (!assessment.batchIds || assessment.batchIds.length < 1)) {
    issues.push('Assign at least 1 batch for batch-restricted assessments.');
  }
  if (assessment.startsAt && assessment.endsAt && new Date(assessment.endsAt) <= new Date(assessment.startsAt)) {
    issues.push('End time must be strictly after start time.');
  }
  if (!assessment.durationMinutes || assessment.durationMinutes < 1) {
    issues.push('Duration must be at least 1 minute.');
  } else if (Number(assessment.lateStartGraceMinutes || 0) >= Number(assessment.durationMinutes)) {
    issues.push('Late start grace period must be strictly less than assessment duration.');
  }

  return {
    valid: issues.length === 0,
    issues,
    summary: {
      questionCount: rows.length,
      computedTotalMarks: computedMarks,
      storedTotalMarks: assessment.totalMarks,
      totalNegativeMarks,
      passingMarks: assessment.passingMarks,
      durationMinutes: assessment.durationMinutes,
      lateStartGraceMinutes: assessment.lateStartGraceMinutes || 0,
      typeBreakdown,
      evaluationBreakdown,
    },
  };
};

const createAssessmentRevision = async ({ access, assessmentId, title = null, copyQuestions = true }) => {
  const instituteId = accessSvc.requireInstituteScope(access);
  if (!roleHasPermission(access.role, PERMISSIONS.ASSESSMENT_CREATE)) {
    throw AppError.forbidden('Your role does not have permission to create assessment revisions.');
  }
  const ctx = await accessSvc.resolveAssessmentActorContext(access);
  const source = await Assessment.findOne({ _id: assessmentId }).byTenant(instituteId);
  if (!source || !accessSvc.canActorReadAssessment({ access, ctx, assessment: source })) {
    throw AppError.notFound('Source assessment not found.');
  }
  accessSvc.assertActorCanMutateAssessment({
    access,
    ctx,
    assessment: source,
    permission: PERMISSIONS.ASSESSMENT_CREATE,
  });

  const nextVersion = Number(source.assessmentVersion || 1) + 1;
  const revTitle = title && String(title).trim() ? String(title).trim() : `${source.title} (Rev v${nextVersion})`;

  const newDoc = await Assessment.create({
    instituteId,
    branchId: source.branchId,
    academicSessionId: source.academicSessionId,
    courseId: source.courseId,
    subjectId: source.subjectId,
    chapterNumbers: [...(source.chapterNumbers || [])],
    topics: [...(source.topics || [])],
    batchIds: [...(source.batchIds || [])],
    assessmentType: source.assessmentType,
    title: revTitle.slice(0, 200),
    description: source.description,
    instructions: source.instructions,
    questionCount: 0,
    totalMarks: 0,
    passingMarks: source.passingMarks,
    negativeMarkingPolicy: source.negativeMarkingPolicy,
    customNegativeRatio: source.customNegativeRatio,
    durationMinutes: source.durationMinutes,
    lateStartGraceMinutes: source.lateStartGraceMinutes,
    maxAttempts: source.maxAttempts,
    shuffleQuestions: source.shuffleQuestions,
    shuffleOptions: source.shuffleOptions,
    navigationPolicy: source.navigationPolicy,
    reviewPolicy: source.reviewPolicy,
    resultReleasePolicy: source.resultReleasePolicy,
    submissionPolicy: source.submissionPolicy,
    visibility: source.visibility,
    status: ASSESSMENT_STATUSES.DRAFT,
    assessmentVersion: nextVersion,
    parentAssessmentId: source._id,
    snapshotLocked: false,
    attemptCount: 0,
    createdBy: access.userId,
    updatedBy: access.userId,
  });

  if (copyQuestions) {
    const srcItems = await AssessmentQuestion.find({
      assessmentId: source._id,
      assessmentVersion: source.assessmentVersion,
    })
      .select('+snapshotAnswerKey +snapshotExplanation')
      .byTenant(instituteId)
      .sort({ order: 1 })
      .lean();

    if (srcItems.length > 0) {
      const cloned = srcItems.map((it) => ({
        instituteId,
        assessmentId: newDoc._id,
        assessmentVersion: newDoc.assessmentVersion,
        questionId: it.questionId,
        questionVersion: it.questionVersion,
        order: it.order,
        sectionTitle: it.sectionTitle,
        marks: it.marks,
        negativeMarks: it.negativeMarks,
        partialMarkingAllowed: it.partialMarkingAllowed,
        isRequired: it.isRequired,
        questionType: it.questionType,
        evaluationMethod: it.evaluationMethod,
        selectionOrigin: it.selectionOrigin,
        questionSnapshot: it.questionSnapshot,
        snapshotAnswerKey: it.snapshotAnswerKey || {},
        snapshotExplanation: it.snapshotExplanation || '',
        createdBy: access.userId,
        updatedBy: access.userId,
      }));
      await AssessmentQuestion.insertMany(cloned);
      await recomputeAssessmentTotals({ instituteId, assessmentId: newDoc._id, assessmentVersion: newDoc.assessmentVersion });
    }
  }

  return getAssessmentById({ access, assessmentId: newDoc._id, includeAnswerKey: true });
};

const validateConfiguration = async ({ access, assessmentId }) => {
  const instituteId = accessSvc.requireInstituteScope(access);
  if (!roleHasPermission(access.role, PERMISSIONS.ASSESSMENT_READ)) {
    throw AppError.forbidden('You do not have permission to validate assessment configurations.');
  }
  const ctx = await accessSvc.resolveAssessmentActorContext(access);
  const assessment = await Assessment.findOne({ _id: assessmentId }).byTenant(instituteId);
  if (!assessment || !accessSvc.canActorReadAssessment({ access, ctx, assessment })) {
    throw AppError.notFound('Assessment not found.');
  }
  await recomputeAssessmentTotals({ instituteId, assessmentId: assessment._id, assessmentVersion: assessment.assessmentVersion });
  const fresh = await Assessment.findOne({ _id: assessmentId }).byTenant(instituteId);
  return evaluateConfigurationIssues({ instituteId, assessment: fresh });
};

const publishAssessment = async ({ access, assessmentId, payload = {} }) => {
  const instituteId = accessSvc.requireInstituteScope(access);
  const ctx = await accessSvc.resolveAssessmentActorContext(access);
  const existing = await Assessment.findOne({ _id: assessmentId }).byTenant(instituteId);
  if (!existing) throw AppError.notFound('Assessment not found.');

  accessSvc.assertActorCanMutateAssessment({
    access,
    ctx,
    assessment: existing,
    permission: PERMISSIONS.ASSESSMENT_PUBLISH,
  });

  if (existing.status === ASSESSMENT_STATUSES.ARCHIVED) {
    throw AppError.badRequest('Archived assessments cannot be published.', { code: 'ASSESSMENT_ARCHIVED' });
  }
  if (![ASSESSMENT_STATUSES.DRAFT, ASSESSMENT_STATUSES.SCHEDULED].includes(existing.status)) {
    throw AppError.conflict(`Cannot publish assessment from status "${existing.status}".`, {
      code: 'INVALID_STATUS_TRANSITION',
    });
  }

  if (payload.scheduledPublishAt !== undefined) existing.scheduledPublishAt = payload.scheduledPublishAt;
  if (payload.startsAt !== undefined) existing.startsAt = payload.startsAt;
  if (payload.endsAt !== undefined) existing.endsAt = payload.endsAt;

  await recomputeAssessmentTotals({ instituteId, assessmentId: existing._id, assessmentVersion: existing.assessmentVersion });
  const fresh = await Assessment.findOne({ _id: assessmentId }).byTenant(instituteId);
  if (payload.scheduledPublishAt !== undefined) fresh.scheduledPublishAt = payload.scheduledPublishAt;
  if (payload.startsAt !== undefined) fresh.startsAt = payload.startsAt;
  if (payload.endsAt !== undefined) fresh.endsAt = payload.endsAt;

  const check = await evaluateConfigurationIssues({ instituteId, assessment: fresh });
  if (!check.valid) {
    throw AppError.badRequest(`Assessment configuration is incomplete: ${check.issues.join(' ')}`, {
      code: 'INVALID_ASSESSMENT_CONFIGURATION',
      details: { issues: check.issues },
    });
  }

  const now = new Date();
  if (fresh.endsAt && new Date(fresh.endsAt) <= now) {
    throw AppError.badRequest('Assessment end time must be in the future when publishing.', {
      code: 'INVALID_SCHEDULE_WINDOW',
    });
  }

  fresh.snapshotLocked = true;
  fresh.updatedBy = access.userId;

  if (fresh.scheduledPublishAt && new Date(fresh.scheduledPublishAt) > now) {
    fresh.status = ASSESSMENT_STATUSES.SCHEDULED;
    await fresh.save();
    await onAssessmentScheduled(fresh);
  } else {
    const startImmediate = !fresh.startsAt || new Date(fresh.startsAt) <= now;
    fresh.status = startImmediate ? ASSESSMENT_STATUSES.ACTIVE : ASSESSMENT_STATUSES.PUBLISHED;
    fresh.publishedAt = fresh.publishedAt || now;
    fresh.publishedBy = access.userId;
    await fresh.save();
    await onAssessmentPublished(fresh);
  }

  const [hydrated] = await hydrateAssessments(instituteId, [fresh], access, ctx);
  return hydrated;
};

const unpublishAssessment = async ({ access, assessmentId }) => {
  const instituteId = accessSvc.requireInstituteScope(access);
  const ctx = await accessSvc.resolveAssessmentActorContext(access);
  const existing = await Assessment.findOne({ _id: assessmentId }).byTenant(instituteId);
  if (!existing) throw AppError.notFound('Assessment not found.');

  accessSvc.assertActorCanMutateAssessment({
    access,
    ctx,
    assessment: existing,
    permission: PERMISSIONS.ASSESSMENT_PUBLISH,
  });

  if (![ASSESSMENT_STATUSES.SCHEDULED, ASSESSMENT_STATUSES.PUBLISHED, ASSESSMENT_STATUSES.ACTIVE].includes(existing.status)) {
    throw AppError.conflict(`Cannot unpublish assessment from status "${existing.status}".`, {
      code: 'INVALID_STATUS_TRANSITION',
    });
  }
  if ((existing.attemptCount || 0) > 0) {
    throw AppError.conflict('Cannot unpublish an assessment that already has recorded student attempts. Create a new revision instead.', {
      code: 'ATTEMPTS_ALREADY_RECORDED',
    });
  }

  existing.status = ASSESSMENT_STATUSES.DRAFT;
  existing.snapshotLocked = false;
  existing.publishedAt = null;
  existing.publishedBy = null;
  existing.updatedBy = access.userId;
  await existing.save();

  const [hydrated] = await hydrateAssessments(instituteId, [existing], access, ctx);
  return hydrated;
};

const closeAssessment = async ({ access, assessmentId }) => {
  const instituteId = accessSvc.requireInstituteScope(access);
  const ctx = await accessSvc.resolveAssessmentActorContext(access);
  const existing = await Assessment.findOne({ _id: assessmentId }).byTenant(instituteId);
  if (!existing) throw AppError.notFound('Assessment not found.');

  accessSvc.assertActorCanMutateAssessment({
    access,
    ctx,
    assessment: existing,
    permission: PERMISSIONS.ASSESSMENT_CLOSE,
  });

  if (![ASSESSMENT_STATUSES.PUBLISHED, ASSESSMENT_STATUSES.ACTIVE].includes(existing.status)) {
    throw AppError.conflict(`Only published or active assessments can be closed (current: "${existing.status}").`, {
      code: 'INVALID_STATUS_TRANSITION',
    });
  }

  existing.status = ASSESSMENT_STATUSES.CLOSED;
  existing.closedAt = new Date();
  existing.closedBy = access.userId;
  existing.updatedBy = access.userId;
  await existing.save();

  await onAssessmentClosed(existing);
  const [hydrated] = await hydrateAssessments(instituteId, [existing], access, ctx);
  return hydrated;
};

const archiveAssessment = async ({ access, assessmentId }) => {
  const instituteId = accessSvc.requireInstituteScope(access);
  const ctx = await accessSvc.resolveAssessmentActorContext(access);
  const existing = await Assessment.findOne({ _id: assessmentId }).byTenant(instituteId);
  if (!existing) throw AppError.notFound('Assessment not found.');

  accessSvc.assertActorCanMutateAssessment({
    access,
    ctx,
    assessment: existing,
    permission: PERMISSIONS.ASSESSMENT_ARCHIVE,
  });

  if (existing.status === ASSESSMENT_STATUSES.ARCHIVED) {
    throw AppError.conflict('Assessment is already archived.', { code: 'ALREADY_ARCHIVED' });
  }

  existing.status = ASSESSMENT_STATUSES.ARCHIVED;
  existing.archivedAt = new Date();
  existing.archivedBy = access.userId;
  existing.updatedBy = access.userId;
  await existing.save();

  const [hydrated] = await hydrateAssessments(instituteId, [existing], access, ctx);
  return hydrated;
};

const previewAssessment = async ({ access, assessmentId, includeAnswerKey = false }) => {
  const instituteId = accessSvc.requireInstituteScope(access);
  if (!roleHasPermission(access.role, PERMISSIONS.ASSESSMENT_READ)) {
    throw AppError.forbidden('Your role does not have permission to preview assessments.');
  }
  await ensureFreshAssessments(instituteId);

  const ctx = await accessSvc.resolveAssessmentActorContext(access);
  const assessment = await Assessment.findOne({ _id: assessmentId }).byTenant(instituteId);
  if (!assessment || !accessSvc.canActorReadAssessment({ access, ctx, assessment })) {
    throw AppError.notFound('Assessment not found.');
  }

  const [hydrated] = await hydrateAssessments(instituteId, [assessment], access, ctx);
  const allowSecret = Boolean(includeAnswerKey) && accessSvc.canActorViewAnswerKeys({ access, ctx, assessment });

  const qQuery = AssessmentQuestion.find({
    assessmentId: assessment._id,
    assessmentVersion: assessment.assessmentVersion,
  })
    .byTenant(instituteId)
    .select('+snapshotAnswerKey +snapshotExplanation')
    .sort({ order: 1, _id: 1 });
  const rows = await qQuery;

  const seed = `preview-${assessment._id}-v${assessment.assessmentVersion}`;
  let previewQuestions = rows.map((row) => {
    const snap = row.questionSnapshot || {};
    const cleanOptions = (snap.options || []).map((o, idx) => ({
      optionId: o.optionId,
      text: o.text,
      attachmentFileId: o.attachmentFileId || null,
      order: o.order ?? idx + 1,
    }));
    const syntheticQ = {
      _id: row.questionId,
      version: row.questionVersion,
      questionType: row.questionType,
      evaluationMethod: row.evaluationMethod,
      questionText: snap.questionText,
      options: cleanOptions,
      typeConfig: snap.typeConfig || {},
      answerKey: row.snapshotAnswerKey || {},
      explanation: row.snapshotExplanation || '',
      marks: row.marks,
      negativeMarks: row.negativeMarks,
      partialMarkingAllowed: row.partialMarkingAllowed,
      attachmentFileIds: snap.attachmentFileIds || [],
      attachments: snap.attachments || [],
      difficulty: snap.difficulty || 'medium',
      topic: snap.topic || '',
    };
    const delivered = sanitizeQuestionForDelivery({
      question: syntheticQ,
      seed: assessment.shuffleOptions ? seed : `${seed}:canonical`,
    });
    return {
      ...delivered,
      assessmentQuestionId: String(row._id),
      order: row.order,
      sectionTitle: row.sectionTitle,
      ...(allowSecret ? { answerKey: row.snapshotAnswerKey || {}, explanation: row.snapshotExplanation || '' } : {}),
    };
  });

  if (assessment.shuffleQuestions && previewQuestions.length > 1) {
    const rng = createSeededRng(`${seed}:order`);
    const shuffled = [...previewQuestions];
    for (let i = shuffled.length - 1; i > 0; i -= 1) {
      const j = Math.floor(rng() * (i + 1));
      [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
    }
    previewQuestions = shuffled;
  }

  return {
    assessment: hydrated,
    questions: previewQuestions,
    includeAnswerKey: allowSecret,
  };
};

module.exports = {
  getSummary,
  getMetadata,
  createAssessment,
  listAssessments,
  getAssessmentById,
  updateAssessment,
  addQuestions,
  updateAssessmentQuestion,
  removeQuestion,
  reorderQuestions,
  sampleRandomPool,
  validateConfiguration,
  createAssessmentRevision,
  publishAssessment,
  unpublishAssessment,
  closeAssessment,
  archiveAssessment,
  previewAssessment,
  evaluateConfigurationIssues,
  recomputeAssessmentTotals,
  hydrateAssessments,
  assertAssessmentMutableForQuestions,
  buildFrozenSnapshotFields,
};
