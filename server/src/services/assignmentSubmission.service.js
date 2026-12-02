// server/src/services/assignmentSubmission.service.js
// Concurrency-safe student submission creation, Module 21 file binding, attempt history,
// and resubmission handling for Module 24.

const Assignment = require('../models/Assignment');
const AssignmentSubmission = require('../models/AssignmentSubmission');
const File = require('../models/File');
const Student = require('../models/Student');
const User = require('../models/User');
const { ASSIGNMENT_STATUS } = Assignment;
const { SUBMISSION_STATUS } = AssignmentSubmission;
const { PERMISSIONS, roleHasPermission } = require('../authorization/permissions');
const { ROLES } = require('../authorization/roles');
const AppError = require('../utils/AppError');
const accessSvc = require('./assignmentAccess.service');
const { ensureFreshAssignments } = require('../jobs/assignmentScheduler');
const {
  onAssignmentSubmitted,
  onAssignmentEvaluated,
  onAssignmentResubmissionRequested,
} = require('./assignmentHooks.service');

const hydrateSubmissions = async (instituteId, docs) => {
  if (!docs || docs.length === 0) return [];

  const fileIds = [...new Set(docs.flatMap((d) => d.fileIds || []).filter(Boolean).map(String))];
  const studentIds = [...new Set(docs.map((d) => d.studentId).filter(Boolean).map(String))];
  const evaluatorIds = [...new Set(docs.map((d) => d.evaluatedBy).filter(Boolean).map(String))];

  const [files, students, evaluators] = await Promise.all([
    fileIds.length
      ? File.find({ _id: { $in: fileIds }, status: 'active' })
          .byTenant(instituteId)
          .select('originalName mimeType sizeBytes extension')
          .lean()
      : [],
    studentIds.length
      ? Student.find({ _id: { $in: studentIds } })
          .byTenant(instituteId)
          .select('firstName lastName admissionNumber branchId')
          .lean()
      : [],
    evaluatorIds.length
      ? User.find({ _id: { $in: evaluatorIds }, instituteId })
          .select('fullName role')
          .lean()
      : [],
  ]);

  const fileMap = new Map(
    files.map((f) => [
      String(f._id),
      { id: String(f._id), originalName: f.originalName, mimeType: f.mimeType, sizeBytes: f.sizeBytes, extension: f.extension },
    ])
  );
  const studentMap = new Map(
    students.map((s) => [
      String(s._id),
      {
        _id: String(s._id),
        fullName: [s.firstName, s.lastName].filter(Boolean).join(' '),
        admissionNumber: s.admissionNumber,
        branchId: s.branchId ? String(s.branchId) : null,
      },
    ])
  );
  const evalMap = new Map(evaluators.map((u) => [String(u._id), { id: String(u._id), fullName: u.fullName }]));

  return docs.map((d) => {
    const plain = typeof d.toObject === 'function' ? d.toObject() : { ...d };
    return {
      ...plain,
      files: (plain.fileIds || []).map((fid) => fileMap.get(String(fid))).filter(Boolean),
      student: plain.studentId ? studentMap.get(String(plain.studentId)) || null : null,
      evaluator: plain.evaluatedBy ? evalMap.get(String(plain.evaluatedBy)) || null : null,
    };
  });
};

const assertStudentTargeted = (assignment, ctx) => {
  if (assignment.branchId && String(assignment.branchId) !== String(ctx.student.branchId)) {
    throw AppError.forbidden('This assignment belongs to a different branch.');
  }
  const inBatch = (assignment.batchIds || []).some((bid) => ctx.enrolledBatchIds.has(String(bid)));
  const direct = (assignment.studentIds || []).some((sid) => String(sid) === String(ctx.student._id));
  if (!inBatch && !direct) {
    throw AppError.forbidden('You are not assigned to this assignment.');
  }
};

const resolveSubmissionBatchId = (assignment, ctx, requestedBatchId) => {
  const targetedBatches = new Set((assignment.batchIds || []).map(String));
  if (requestedBatchId) {
    const bid = String(requestedBatchId);
    if (!ctx.enrolledBatchIds.has(bid)) {
      throw AppError.forbidden('You are not enrolled in the selected batch.');
    }
    if (targetedBatches.size > 0 && !targetedBatches.has(bid)) {
      throw AppError.badRequest('Selected batch is not targeted by this assignment.', { code: 'INVALID_BATCH' });
    }
    return requestedBatchId;
  }
  for (const bid of targetedBatches) {
    if (ctx.enrolledBatchIds.has(bid)) return bid;
  }
  return null;
};

const validateSubmissionContentAndFiles = async ({
  instituteId,
  userId,
  assignment,
  payload,
  reusableFileIds = new Set(),
}) => {
  const submissionType = payload.submissionType;
  if (!(assignment.allowedSubmissionTypes || []).includes(submissionType)) {
    throw AppError.badRequest(`Submission type "${submissionType}" is not permitted for this assignment.`, {
      code: 'SUBMISSION_TYPE_NOT_ALLOWED',
    });
  }

  const textResponse = (payload.textResponse || '').trim();
  const uniqueFileIds = [...new Set((payload.fileIds || []).map(String))];

  if ((submissionType === 'text' || submissionType === 'file_and_text') && textResponse.length === 0) {
    throw AppError.badRequest('Written text response is required for this submission.', {
      code: 'TEXT_RESPONSE_REQUIRED',
    });
  }
  if (textResponse.length > assignment.maximumTextLength) {
    throw AppError.badRequest(`Written response cannot exceed ${assignment.maximumTextLength} characters.`, {
      code: 'TEXT_TOO_LONG',
    });
  }

  if ((submissionType === 'file' || submissionType === 'file_and_text') && uniqueFileIds.length === 0) {
    throw AppError.badRequest('Attach at least one uploaded assignment file.', {
      code: 'FILE_REQUIRED',
    });
  }
  if (submissionType === 'text' && uniqueFileIds.length > 0) {
    throw AppError.badRequest('File attachments are not part of a text-only submission.', {
      code: 'UNEXPECTED_FILES',
    });
  }
  if (uniqueFileIds.length > assignment.maximumFileCount) {
    throw AppError.badRequest(`At most ${assignment.maximumFileCount} file(s) may be attached.`, {
      code: 'TOO_MANY_FILES',
    });
  }

  const newlyBoundFileIds = [];
  if (uniqueFileIds.length > 0) {
    const files = await File.find({ _id: { $in: uniqueFileIds }, status: 'active' })
      .byTenant(instituteId)
      .select('_id uploadedBy category extension resourceTypeRef resourceId')
      .lean();
    if (files.length !== uniqueFileIds.length) {
      throw AppError.badRequest('One or more uploaded submission files were not found or were deleted.', {
        code: 'INVALID_FILE_REFERENCE',
      });
    }

    const allowedExtSet = new Set((assignment.allowedFileTypes || []).map((e) => String(e).toLowerCase()));
    for (const f of files) {
      if (String(f.uploadedBy) !== String(userId)) {
        throw AppError.forbidden('You can only attach files that you uploaded.');
      }
      if (f.category !== 'assignment') {
        throw AppError.badRequest('Attached files must be uploaded under the assignment category.', {
          code: 'INVALID_FILE_CATEGORY',
        });
      }
      const ext = String(f.extension || '').toLowerCase().replace(/^\./, '');
      if (allowedExtSet.size > 0 && !allowedExtSet.has(ext)) {
        throw AppError.badRequest(`File extension ".${ext}" is not allowed for this assignment.`, {
          code: 'DISALLOWED_FILE_TYPE',
        });
      }
      const idStr = String(f._id);
      const isReused = reusableFileIds.has(idStr);
      if (!isReused) {
        if (f.resourceTypeRef !== 'None' && f.resourceId) {
          throw AppError.badRequest('One of the selected files is already attached to another submission.', {
            code: 'FILE_ALREADY_BOUND',
          });
        }
        newlyBoundFileIds.push(f._id);
      }
    }
  }

  return { textResponse, uniqueFileIds, newlyBoundFileIds };
};

const createAttemptRecord = async ({
  instituteId,
  assignment,
  ctx,
  access,
  payload,
  previousSubmission = null,
  attemptNumber,
  validatedContent,
  batchId,
  now,
  isLate,
}) => {
  let created;
  try {
    created = await AssignmentSubmission.create({
      instituteId,
      assignmentId: assignment._id,
      studentId: ctx.student._id,
      submittedByUserId: access.userId,
      batchId,
      attemptNumber,
      submissionType: payload.submissionType,
      textResponse: validatedContent.textResponse,
      fileIds: validatedContent.uniqueFileIds,
      submittedAt: now,
      isLate,
      status: SUBMISSION_STATUS.SUBMITTED,
      previousSubmissionId: previousSubmission ? previousSubmission._id : null,
      clientRequestId: payload.clientRequestId || null,
    });
  } catch (err) {
    if (err && err.code === 11000) {
      if (payload.clientRequestId) {
        const dup = await AssignmentSubmission.findOne({
          assignmentId: assignment._id,
          studentId: ctx.student._id,
          clientRequestId: payload.clientRequestId,
        }).byTenant(instituteId);
        if (dup) {
          const [hydrated] = await hydrateSubmissions(instituteId, [dup]);
          return { submission: hydrated, deduplicated: true };
        }
      }
      throw new AppError(409, 'A concurrent submission attempt was already recorded. Refresh and try again.', {
        code: 'SUBMISSION_CONFLICT',
      });
    }
    throw err;
  }

  if (validatedContent.newlyBoundFileIds.length > 0) {
    await File.updateMany(
      { _id: { $in: validatedContent.newlyBoundFileIds }, resourceTypeRef: 'None' },
      {
        $set: {
          resourceTypeRef: 'AssignmentSubmission',
          resourceId: created._id,
          ownerType: 'student',
          ownerId: access.userId,
          accessLevel: 'restricted',
        },
      }
    ).byTenant(instituteId);
  }

  await onAssignmentSubmitted({ assignment, submission: created });

  const [hydrated] = await hydrateSubmissions(instituteId, [created]);
  return { submission: hydrated, deduplicated: false };
};

const submitAssignment = async ({ access, assignmentId, payload }) => {
  const instituteId = accessSvc.requireInstituteScope(access);
  if (access.role !== ROLES.STUDENT || !roleHasPermission(access.role, PERMISSIONS.ASSIGNMENT_SUBMIT)) {
    throw AppError.forbidden('Only enrolled students can submit assignments.');
  }

  await ensureFreshAssignments(instituteId);
  const ctx = await accessSvc.resolveAssignmentActorContext(access);
  if (!ctx.student || ctx.student.status === 'archived') {
    throw AppError.forbidden('Your student profile is not active or linked to this institute.');
  }

  const assignment = await Assignment.findOne({
    _id: assignmentId,
    status: { $ne: ASSIGNMENT_STATUS.DELETED },
  }).byTenant(instituteId);
  if (!assignment) {
    throw AppError.notFound('Assignment not found.');
  }

  assertStudentTargeted(assignment, ctx);

  if (payload.clientRequestId) {
    const existingDup = await AssignmentSubmission.findOne({
      assignmentId: assignment._id,
      studentId: ctx.student._id,
      clientRequestId: payload.clientRequestId,
    }).byTenant(instituteId);
    if (existingDup) {
      const [hydrated] = await hydrateSubmissions(instituteId, [existingDup]);
      return { submission: hydrated, deduplicated: true };
    }
  }

  if (assignment.status !== ASSIGNMENT_STATUS.PUBLISHED) {
    throw AppError.forbidden('This assignment is no longer accepting submissions.', {
      code: 'ASSIGNMENT_NOT_OPEN',
    });
  }

  const now = new Date();
  if (assignment.availableFrom && new Date(assignment.availableFrom).getTime() > now.getTime()) {
    throw AppError.forbidden('This assignment is not open for submission yet.', {
      code: 'ASSIGNMENT_NOT_AVAILABLE_YET',
    });
  }

  const isLate = Boolean(assignment.dueAt && now.getTime() > new Date(assignment.dueAt).getTime());
  if (isLate && !assignment.allowLateSubmission) {
    throw AppError.badRequest('Submission deadline has passed and late submissions are disabled.', {
      code: 'SUBMISSION_DEADLINE_PASSED',
    });
  }

  const existingAttempts = await AssignmentSubmission.find({
    assignmentId: assignment._id,
    studentId: ctx.student._id,
  })
    .byTenant(instituteId)
    .sort({ attemptNumber: -1 })
    .lean();

  const latest = existingAttempts[0] || null;
  if (latest) {
    const canResubmit =
      latest.status === SUBMISSION_STATUS.RESUBMISSION_REQUESTED || Boolean(assignment.allowResubmission);
    if (!canResubmit) {
      throw new AppError(409, 'You have already submitted this assignment.', {
        code: 'ALREADY_SUBMITTED',
      });
    }
    if (existingAttempts.length >= assignment.maximumAttempts) {
      throw new AppError(400, `Maximum submission attempts (${assignment.maximumAttempts}) reached.`, {
        code: 'MAX_ATTEMPTS_REACHED',
      });
    }
  }

  const batchId = resolveSubmissionBatchId(assignment, ctx, payload.batchId);
  const validatedContent = await validateSubmissionContentAndFiles({
    instituteId,
    userId: access.userId,
    assignment,
    payload,
  });

  const nextAttempt = latest ? latest.attemptNumber + 1 : 1;
  return createAttemptRecord({
    instituteId,
    assignment,
    ctx,
    access,
    payload,
    previousSubmission: latest,
    attemptNumber: nextAttempt,
    validatedContent,
    batchId,
    now,
    isLate,
  });
};

const resubmitAssignment = async ({ access, submissionId, payload }) => {
  const instituteId = accessSvc.requireInstituteScope(access);
  if (access.role !== ROLES.STUDENT || !roleHasPermission(access.role, PERMISSIONS.ASSIGNMENT_SUBMIT)) {
    throw AppError.forbidden('Only enrolled students can resubmit assignments.');
  }

  await ensureFreshAssignments(instituteId);
  const ctx = await accessSvc.resolveAssignmentActorContext(access);
  if (!ctx.student || ctx.student.status === 'archived') {
    throw AppError.forbidden('Your student profile is not active or linked to this institute.');
  }

  const baseSubmission = await AssignmentSubmission.findOne({ _id: submissionId }).byTenant(instituteId);
  if (!baseSubmission) {
    throw AppError.notFound('Submission not found.');
  }
  if (String(baseSubmission.studentId) !== String(ctx.student._id)) {
    throw AppError.forbidden('You can only resubmit your own assignment submission.');
  }

  const assignment = await Assignment.findOne({
    _id: baseSubmission.assignmentId,
    status: { $ne: ASSIGNMENT_STATUS.DELETED },
  }).byTenant(instituteId);
  if (!assignment) {
    throw AppError.notFound('Parent assignment not found.');
  }

  assertStudentTargeted(assignment, ctx);

  if (payload.clientRequestId) {
    const existingDup = await AssignmentSubmission.findOne({
      assignmentId: assignment._id,
      studentId: ctx.student._id,
      clientRequestId: payload.clientRequestId,
    }).byTenant(instituteId);
    if (existingDup) {
      const [hydrated] = await hydrateSubmissions(instituteId, [existingDup]);
      return { submission: hydrated, deduplicated: true };
    }
  }

  if (assignment.status !== ASSIGNMENT_STATUS.PUBLISHED) {
    throw AppError.forbidden('This assignment is closed and no longer accepts resubmissions.', {
      code: 'ASSIGNMENT_NOT_OPEN',
    });
  }

  const now = new Date();
  const isLate = Boolean(assignment.dueAt && now.getTime() > new Date(assignment.dueAt).getTime());
  if (isLate && !assignment.allowLateSubmission) {
    throw AppError.badRequest('Submission deadline has passed and late resubmissions are disabled.', {
      code: 'SUBMISSION_DEADLINE_PASSED',
    });
  }

  const allAttempts = await AssignmentSubmission.find({
    assignmentId: assignment._id,
    studentId: ctx.student._id,
  })
    .byTenant(instituteId)
    .sort({ attemptNumber: -1 })
    .lean();

  const latest = allAttempts[0];
  if (!latest || String(latest._id) !== String(baseSubmission._id)) {
    throw new AppError(409, 'Resubmit from your most recent attempt only.', {
      code: 'STALE_ATTEMPT_REFERENCE',
    });
  }

  const canResubmit =
    latest.status === SUBMISSION_STATUS.RESUBMISSION_REQUESTED || Boolean(assignment.allowResubmission);
  if (!canResubmit) {
    throw AppError.forbidden('Resubmission is not enabled for this assignment or requires teacher approval.');
  }
  if (allAttempts.length >= assignment.maximumAttempts) {
    throw AppError.badRequest(`Maximum submission attempts (${assignment.maximumAttempts}) reached.`, {
      code: 'MAX_ATTEMPTS_REACHED',
    });
  }

  const batchId = resolveSubmissionBatchId(assignment, ctx, payload.batchId || baseSubmission.batchId);
  const reusableFileIds = new Set((latest.fileIds || []).map(String));
  const validatedContent = await validateSubmissionContentAndFiles({
    instituteId,
    userId: access.userId,
    assignment,
    payload,
    reusableFileIds,
  });

  return createAttemptRecord({
    instituteId,
    assignment,
    ctx,
    access,
    payload,
    previousSubmission: latest,
    attemptNumber: latest.attemptNumber + 1,
    validatedContent,
    batchId,
    now,
    isLate,
  });
};

const getMySubmission = async ({ access, assignmentId }) => {
  const instituteId = accessSvc.requireInstituteScope(access);
  if (access.role !== ROLES.STUDENT || !roleHasPermission(access.role, PERMISSIONS.ASSIGNMENT_READ)) {
    throw AppError.forbidden('Only students can view their submission status here.');
  }

  await ensureFreshAssignments(instituteId);
  const ctx = await accessSvc.resolveAssignmentActorContext(access);
  if (!ctx.student) {
    throw AppError.forbidden('Your student profile is not linked.');
  }

  const assignment = await Assignment.findOne({
    _id: assignmentId,
    status: { $ne: ASSIGNMENT_STATUS.DELETED },
  }).byTenant(instituteId);
  if (!assignment) throw AppError.notFound('Assignment not found.');
  if (!accessSvc.canActorReadAssignment({ access, ctx, assignment })) {
    throw AppError.forbidden('You do not have permission to view this assignment.');
  }

  const attempts = await AssignmentSubmission.find({
    assignmentId: assignment._id,
    studentId: ctx.student._id,
  })
    .byTenant(instituteId)
    .sort({ attemptNumber: -1 })
    .lean();

  const latest = attempts[0] || null;
  const [hydratedLatest] = latest ? await hydrateSubmissions(instituteId, [latest]) : [null];
  const canSubmitNewAttempt =
    assignment.status === ASSIGNMENT_STATUS.PUBLISHED &&
    attempts.length < assignment.maximumAttempts &&
    (!latest || latest.status === SUBMISSION_STATUS.RESUBMISSION_REQUESTED || Boolean(assignment.allowResubmission));

  return {
    assignmentId: String(assignment._id),
    assignmentStatus: assignment.status,
    attemptCount: attempts.length,
    maximumAttempts: assignment.maximumAttempts,
    canSubmitNewAttempt,
    submission: hydratedLatest,
  };
};

const getMySubmissionHistory = async ({ access, assignmentId }) => {
  const instituteId = accessSvc.requireInstituteScope(access);
  if (access.role !== ROLES.STUDENT || !roleHasPermission(access.role, PERMISSIONS.ASSIGNMENT_READ)) {
    throw AppError.forbidden('Only students can view their submission history.');
  }

  await ensureFreshAssignments(instituteId);
  const ctx = await accessSvc.resolveAssignmentActorContext(access);
  if (!ctx.student) {
    throw AppError.forbidden('Your student profile is not linked.');
  }

  const assignment = await Assignment.findOne({
    _id: assignmentId,
    status: { $ne: ASSIGNMENT_STATUS.DELETED },
  }).byTenant(instituteId);
  if (!assignment) throw AppError.notFound('Assignment not found.');
  if (!accessSvc.canActorReadAssignment({ access, ctx, assignment })) {
    throw AppError.forbidden('You do not have permission to view this assignment.');
  }

  const attempts = await AssignmentSubmission.find({
    assignmentId: assignment._id,
    studentId: ctx.student._id,
  })
    .byTenant(instituteId)
    .sort({ attemptNumber: -1 })
    .lean();

  const hydrated = await hydrateSubmissions(instituteId, attempts);
  return {
    assignmentId: String(assignment._id),
    attempts: hydrated,
  };
};

const listAssignmentSubmissions = async ({ access, assignmentId, query = {} }) => {
  const instituteId = accessSvc.requireInstituteScope(access);
  if (!roleHasPermission(access.role, PERMISSIONS.ASSIGNMENT_EVALUATE)) {
    throw AppError.forbidden('You do not have permission to review assignment submissions.');
  }

  const assignment = await Assignment.findOne({
    _id: assignmentId,
    status: { $ne: ASSIGNMENT_STATUS.DELETED },
  }).byTenant(instituteId);
  if (!assignment) throw AppError.notFound('Assignment not found.');

  const ctx = await accessSvc.resolveAssignmentActorContext(access);
  await accessSvc.assertCanMutateAssignment({
    access,
    ctx,
    assignment,
    permission: PERMISSIONS.ASSIGNMENT_EVALUATE,
  });

  const filter = { assignmentId: assignment._id };
  if (query.status) filter.status = query.status;
  if (query.batchId) filter.batchId = query.batchId;
  if (query.isLate === 'true') filter.isLate = true;
  if (query.isLate === 'false') filter.isLate = false;

  const page = Number(query.page) || 1;
  const limit = Math.min(100, Number(query.limit) || 25);

  const [docs, total, allStatuses] = await Promise.all([
    AssignmentSubmission.find(filter)
      .byTenant(instituteId)
      .sort({ submittedAt: -1, attemptNumber: -1 })
      .skip((page - 1) * limit)
      .limit(limit),
    AssignmentSubmission.countDocuments(filter).byTenant(instituteId),
    AssignmentSubmission.find({ assignmentId: assignment._id })
      .byTenant(instituteId)
      .select('status isLate')
      .lean(),
  ]);

  const submissions = await hydrateSubmissions(instituteId, docs);
  return {
    assignment: {
      _id: String(assignment._id),
      title: assignment.title,
      maximumMarks: assignment.maximumMarks,
      passingMarks: assignment.passingMarks,
      dueAt: assignment.dueAt,
      status: assignment.status,
    },
    stats: {
      totalSubmissions: allStatuses.length,
      submitted: allStatuses.filter((s) => s.status === SUBMISSION_STATUS.SUBMITTED).length,
      underReview: allStatuses.filter((s) => s.status === SUBMISSION_STATUS.UNDER_REVIEW).length,
      evaluated: allStatuses.filter((s) => s.status === SUBMISSION_STATUS.EVALUATED).length,
      resubmissionRequested: allStatuses.filter((s) => s.status === SUBMISSION_STATUS.RESUBMISSION_REQUESTED).length,
      lateCount: allStatuses.filter((s) => s.isLate).length,
    },
    submissions,
    pagination: { page, limit, total, pages: Math.max(1, Math.ceil(total / limit)) },
  };
};

const getSubmissionById = async ({ access, submissionId }) => {
  const instituteId = accessSvc.requireInstituteScope(access);
  if (!roleHasPermission(access.role, PERMISSIONS.ASSIGNMENT_READ)) {
    throw AppError.forbidden('You do not have permission to view this submission.');
  }

  const submission = await AssignmentSubmission.findOne({ _id: submissionId }).byTenant(instituteId);
  if (!submission) throw AppError.notFound('Submission not found.');

  const assignment = await Assignment.findOne({
    _id: submission.assignmentId,
    status: { $ne: ASSIGNMENT_STATUS.DELETED },
  }).byTenant(instituteId);
  if (!assignment) throw AppError.notFound('Parent assignment not found.');

  const ctx = await accessSvc.resolveAssignmentActorContext(access);
  if (ctx.role === ROLES.STUDENT) {
    if (!ctx.student || String(submission.studentId) !== String(ctx.student._id)) {
      throw AppError.forbidden('You can only inspect your own submissions.');
    }
  } else if (ctx.role === ROLES.PARENT) {
    if (!ctx.parent || !ctx.childIds.has(String(submission.studentId))) {
      throw AppError.forbidden('You do not have guardian access to this submission.');
    }
  } else {
    await accessSvc.assertCanMutateAssignment({
      access,
      ctx,
      assignment,
      permission: PERMISSIONS.ASSIGNMENT_EVALUATE,
    });
  }

  const [hydrated] = await hydrateSubmissions(instituteId, [submission]);
  return {
    submission: hydrated,
    assignment: {
      _id: String(assignment._id),
      title: assignment.title,
      maximumMarks: assignment.maximumMarks,
      passingMarks: assignment.passingMarks,
      dueAt: assignment.dueAt,
      status: assignment.status,
    },
  };
};

const evaluateSubmission = async ({ access, submissionId, payload }) => {
  const instituteId = accessSvc.requireInstituteScope(access);
  if (!roleHasPermission(access.role, PERMISSIONS.ASSIGNMENT_EVALUATE)) {
    throw AppError.forbidden('You do not have permission to evaluate submissions.');
  }

  const submission = await AssignmentSubmission.findOne({ _id: submissionId }).byTenant(instituteId);
  if (!submission) throw AppError.notFound('Submission not found.');

  const assignment = await Assignment.findOne({
    _id: submission.assignmentId,
    status: { $ne: ASSIGNMENT_STATUS.DELETED },
  }).byTenant(instituteId);
  if (!assignment) throw AppError.notFound('Parent assignment not found.');
  if (assignment.status === ASSIGNMENT_STATUS.ARCHIVED) {
    throw AppError.badRequest('Archived assignment submissions cannot be evaluated.', { code: 'INVALID_STATUS_TRANSITION' });
  }

  const ctx = await accessSvc.resolveAssignmentActorContext(access);
  await accessSvc.assertCanMutateAssignment({
    access,
    ctx,
    assignment,
    permission: PERMISSIONS.ASSIGNMENT_EVALUATE,
  });

  if (payload.marksAwarded > assignment.maximumMarks) {
    throw AppError.badRequest(`Marks awarded cannot exceed maximum marks (${assignment.maximumMarks}).`, {
      code: 'INVALID_MARKS',
    });
  }

  const now = new Date();
  submission.status = SUBMISSION_STATUS.EVALUATED;
  submission.marksAwarded = payload.marksAwarded;
  submission.teacherFeedback = payload.teacherFeedback || '';
  submission.evaluatedBy = access.userId;
  submission.evaluatedAt = now;
  submission.resubmissionRequested = false;
  submission.resubmissionReason = '';
  submission.evaluationHistory.push({
    evaluatedBy: access.userId,
    evaluatedAt: now,
    marksAwarded: payload.marksAwarded,
    feedback: payload.teacherFeedback || '',
    status: SUBMISSION_STATUS.EVALUATED,
    action: 'evaluated',
  });
  await submission.save();

  await onAssignmentEvaluated({ assignment, submission });

  const [hydrated] = await hydrateSubmissions(instituteId, [submission]);
  return hydrated;
};

const updateEvaluation = async ({ access, submissionId, payload }) => {
  const instituteId = accessSvc.requireInstituteScope(access);
  if (!roleHasPermission(access.role, PERMISSIONS.ASSIGNMENT_EVALUATE)) {
    throw AppError.forbidden('You do not have permission to update evaluations.');
  }

  const submission = await AssignmentSubmission.findOne({ _id: submissionId }).byTenant(instituteId);
  if (!submission) throw AppError.notFound('Submission not found.');
  if (submission.status !== SUBMISSION_STATUS.EVALUATED && submission.status !== SUBMISSION_STATUS.RESUBMISSION_REQUESTED) {
    throw AppError.badRequest('Submission has not been evaluated yet.', { code: 'NOT_EVALUATED_YET' });
  }

  const assignment = await Assignment.findOne({
    _id: submission.assignmentId,
    status: { $ne: ASSIGNMENT_STATUS.DELETED },
  }).byTenant(instituteId);
  if (!assignment) throw AppError.notFound('Parent assignment not found.');
  if (assignment.status === ASSIGNMENT_STATUS.ARCHIVED) {
    throw AppError.badRequest('Archived assignment evaluations cannot be modified.', { code: 'INVALID_STATUS_TRANSITION' });
  }

  const ctx = await accessSvc.resolveAssignmentActorContext(access);
  await accessSvc.assertCanMutateAssignment({
    access,
    ctx,
    assignment,
    permission: PERMISSIONS.ASSIGNMENT_EVALUATE,
  });

  if (payload.marksAwarded > assignment.maximumMarks) {
    throw AppError.badRequest(`Marks awarded cannot exceed maximum marks (${assignment.maximumMarks}).`, {
      code: 'INVALID_MARKS',
    });
  }

  const now = new Date();
  submission.status = SUBMISSION_STATUS.EVALUATED;
  submission.marksAwarded = payload.marksAwarded;
  submission.teacherFeedback = payload.teacherFeedback || '';
  submission.evaluatedBy = access.userId;
  submission.evaluatedAt = now;
  submission.resubmissionRequested = false;
  submission.resubmissionReason = '';
  submission.evaluationHistory.push({
    evaluatedBy: access.userId,
    evaluatedAt: now,
    marksAwarded: payload.marksAwarded,
    feedback: payload.teacherFeedback || '',
    status: SUBMISSION_STATUS.EVALUATED,
    action: 'updated_evaluation',
  });
  await submission.save();

  await onAssignmentEvaluated({ assignment, submission });

  const [hydrated] = await hydrateSubmissions(instituteId, [submission]);
  return hydrated;
};

const requestResubmission = async ({ access, submissionId, payload }) => {
  const instituteId = accessSvc.requireInstituteScope(access);
  if (!roleHasPermission(access.role, PERMISSIONS.ASSIGNMENT_EVALUATE)) {
    throw AppError.forbidden('You do not have permission to request resubmissions.');
  }

  const submission = await AssignmentSubmission.findOne({ _id: submissionId }).byTenant(instituteId);
  if (!submission) throw AppError.notFound('Submission not found.');

  const assignment = await Assignment.findOne({
    _id: submission.assignmentId,
    status: { $ne: ASSIGNMENT_STATUS.DELETED },
  }).byTenant(instituteId);
  if (!assignment) throw AppError.notFound('Parent assignment not found.');
  if (assignment.status !== ASSIGNMENT_STATUS.PUBLISHED) {
    throw AppError.badRequest('Resubmission can only be requested while the assignment is published.', {
      code: 'ASSIGNMENT_NOT_OPEN',
    });
  }

  const ctx = await accessSvc.resolveAssignmentActorContext(access);
  await accessSvc.assertCanMutateAssignment({
    access,
    ctx,
    assignment,
    permission: PERMISSIONS.ASSIGNMENT_EVALUATE,
  });

  const now = new Date();
  submission.status = SUBMISSION_STATUS.RESUBMISSION_REQUESTED;
  submission.resubmissionRequested = true;
  submission.resubmissionReason = payload.reason;
  submission.teacherFeedback = payload.teacherFeedback || payload.reason;
  submission.evaluatedBy = access.userId;
  submission.evaluatedAt = now;
  submission.evaluationHistory.push({
    evaluatedBy: access.userId,
    evaluatedAt: now,
    marksAwarded: submission.marksAwarded,
    feedback: payload.teacherFeedback || payload.reason,
    status: SUBMISSION_STATUS.RESUBMISSION_REQUESTED,
    action: 'resubmission_requested',
  });
  await submission.save();

  await onAssignmentResubmissionRequested({ assignment, submission });

  const [hydrated] = await hydrateSubmissions(instituteId, [submission]);
  return hydrated;
};

module.exports = {
  hydrateSubmissions,
  async submitAssignment(input) {
    try {
      return await Assignment.db.runTransaction(() => submitAssignment(input), { repeatableRead: true });
    } catch (error) {
      if (error.code === '40001' || error.code === 11000) {
        throw new AppError(409, 'A concurrent submission was already recorded.', { code: 'SUBMISSION_CONFLICT' });
      }
      throw error;
    }
  },
  resubmitAssignment,
  getMySubmission,
  getMySubmissionHistory,
  listAssignmentSubmissions,
  getSubmissionById,
  evaluateSubmission,
  updateEvaluation,
  requestResubmission,
};
