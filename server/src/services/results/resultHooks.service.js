// server/src/services/results/resultHooks.service.js
// Domain Event Boundary for Module 33 Result Publication & Amendment Notifications (Module 25).

const listeners = {
  published: new Set(),
  corrected: new Set(),
};

const registerResultHook = (eventName, handler) => {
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
        console.error(`[ResultHook] Handler failed for ${eventName}:`, err.message);
      }
    }
  }
};

const buildHookPayload = (result) => ({
  instituteId: String(result.instituteId),
  resultId: String(result._id),
  studentId: String(result.studentId),
  title: result.title,
  sourceType: result.sourceType,
  obtainedMarks: result.obtainedMarks,
  maximumMarks: result.maximumMarks,
  percentage: result.percentage,
  grade: result.grade,
  passed: Boolean(result.passed),
  status: result.status,
  version: result.currentVersion || 1,
});

const onResultPublished = (result) =>
  result ? emitHook('published', buildHookPayload(result)) : Promise.resolve();

const onResultCorrected = (result) =>
  result ? emitHook('corrected', buildHookPayload(result)) : Promise.resolve();

module.exports = {
  registerResultHook,
  onResultPublished,
  onResultCorrected,
};
