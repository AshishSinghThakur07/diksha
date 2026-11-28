// server/src/services/assessmentHooks.service.js
// Clean domain event boundary for Module 29 Assessment Builder & Module 25 Notifications.

const listeners = {
  published: new Set(),
  scheduled: new Set(),
  closed: new Set(),
};

const registerAssessmentHook = (eventName, handler) => {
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
        console.error(`[AssessmentHook] Handler failed for ${eventName}:`, err.message);
      }
    }
  }
};

const onAssessmentPublished = (assessment) =>
  emitHook('published', {
    instituteId: String(assessment.instituteId),
    assessmentId: String(assessment._id),
    title: assessment.title,
    assessmentType: assessment.assessmentType,
    startsAt: assessment.startsAt,
    endsAt: assessment.endsAt,
    durationMinutes: assessment.durationMinutes,
    totalMarks: assessment.totalMarks,
    visibility: assessment.visibility,
    batchIds: (assessment.batchIds || []).map(String),
    branchId: assessment.branchId ? String(assessment.branchId) : null,
    createdBy: assessment.createdBy ? String(assessment.createdBy) : null,
    publishedAt: assessment.publishedAt || new Date(),
  });

const onAssessmentScheduled = (assessment) =>
  emitHook('scheduled', {
    instituteId: String(assessment.instituteId),
    assessmentId: String(assessment._id),
    title: assessment.title,
    scheduledPublishAt: assessment.scheduledPublishAt,
    batchIds: (assessment.batchIds || []).map(String),
  });

const onAssessmentClosed = (assessment) =>
  emitHook('closed', {
    instituteId: String(assessment.instituteId),
    assessmentId: String(assessment._id),
    title: assessment.title,
    closedAt: assessment.closedAt || new Date(),
    batchIds: (assessment.batchIds || []).map(String),
  });

module.exports = {
  registerAssessmentHook,
  onAssessmentPublished,
  onAssessmentScheduled,
  onAssessmentClosed,
};
