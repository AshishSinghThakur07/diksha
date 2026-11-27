// server/src/services/assignmentHooks.service.js
// Clean domain event boundary for Module 25 (Notifications).
// Module 24 invokes these non-blocking hooks on assignment & submission lifecycle transitions.

const listeners = {
  published: new Set(),
  scheduled: new Set(),
  submitted: new Set(),
  evaluated: new Set(),
  resubmission_requested: new Set(),
  due_soon: new Set(),
};

const registerAssignmentHook = (eventName, handler) => {
  if (!listeners[eventName] || typeof handler !== 'function') return () => {};
  listeners[eventName].add(handler);
  return () => listeners[eventName].delete(handler);
};

const emitHook = async (eventName, payload) => {
  const handlers = [...(listeners[eventName] || [])];
  for (const fn of handlers) {
    try {
      await fn(payload);
    } catch (err) {
      if (process.env.NODE_ENV !== 'test') {
        console.error(`[AssignmentHook] Handler failed for ${eventName}:`, err.message);
      }
    }
  }
};

const onAssignmentPublished = (assignment) =>
  emitHook('published', {
    instituteId: String(assignment.instituteId),
    assignmentId: String(assignment._id),
    title: assignment.title,
    dueAt: assignment.dueAt,
    batchIds: (assignment.batchIds || []).map(String),
    studentIds: (assignment.studentIds || []).map(String),
    createdBy: assignment.createdBy ? String(assignment.createdBy) : null,
    publishedAt: assignment.publishedAt || new Date(),
  });

const onAssignmentScheduled = (assignment) =>
  emitHook('scheduled', {
    instituteId: String(assignment.instituteId),
    assignmentId: String(assignment._id),
    title: assignment.title,
    scheduledAt: assignment.scheduledAt,
  });

const onAssignmentSubmitted = ({ assignment, submission }) =>
  emitHook('submitted', {
    instituteId: String(assignment.instituteId),
    assignmentId: String(assignment._id),
    assignmentTitle: assignment.title,
    submissionId: String(submission._id),
    studentId: String(submission.studentId),
    submittedByUserId: String(submission.submittedByUserId),
    teacherUserId: assignment.createdBy ? String(assignment.createdBy) : null,
    batchIds: (assignment.batchIds || []).map(String),
    attemptNumber: submission.attemptNumber,
    isLate: Boolean(submission.isLate),
    submittedAt: submission.submittedAt,
  });

const onAssignmentEvaluated = ({ assignment, submission }) =>
  emitHook('evaluated', {
    instituteId: String(assignment.instituteId),
    assignmentId: String(assignment._id),
    assignmentTitle: assignment.title,
    submissionId: String(submission._id),
    studentId: String(submission.studentId),
    submittedByUserId: String(submission.submittedByUserId),
    marksAwarded: submission.marksAwarded,
    maximumMarks: assignment.maximumMarks,
    evaluatedAt: submission.evaluatedAt,
  });

const onAssignmentResubmissionRequested = ({ assignment, submission }) =>
  emitHook('resubmission_requested', {
    instituteId: String(assignment.instituteId),
    assignmentId: String(assignment._id),
    assignmentTitle: assignment.title,
    submissionId: String(submission._id),
    studentId: String(submission.studentId),
    submittedByUserId: String(submission.submittedByUserId),
    reason: submission.resubmissionReason || '',
  });

module.exports = {
  registerAssignmentHook,
  onAssignmentPublished,
  onAssignmentScheduled,
  onAssignmentSubmitted,
  onAssignmentEvaluated,
  onAssignmentResubmissionRequested,
};
