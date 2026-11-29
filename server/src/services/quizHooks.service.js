// server/src/services/quizHooks.service.js
// Clean domain event boundary for Module 32 Quiz System & Module 25 Notifications.

const listeners = {
  published: new Set(),
  closed: new Set(),
};

const registerQuizHook = (eventName, handler) => {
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
        console.error(`[QuizHook] Handler failed for ${eventName}:`, err.message);
      }
    }
  }
};

const onQuizPublished = (quiz) => {
  if (!quiz || quiz.isSelfPractice) return Promise.resolve();
  return emitHook('published', {
    instituteId: String(quiz.instituteId),
    quizId: String(quiz._id),
    title: quiz.title,
    quizType: quiz.quizType,
    durationMinutes: quiz.durationMinutes ?? null,
    totalMarks: quiz.totalMarks ?? 0,
    visibility: quiz.visibility,
    batchIds: (quiz.batchIds || []).map(String),
    branchId: quiz.branchId ? String(quiz.branchId) : null,
    createdBy: quiz.createdBy ? String(quiz.createdBy) : null,
    publishedAt: quiz.publishedAt || new Date(),
  });
};

const onQuizClosed = (quiz) => {
  if (!quiz || quiz.isSelfPractice) return Promise.resolve();
  return emitHook('closed', {
    instituteId: String(quiz.instituteId),
    quizId: String(quiz._id),
    title: quiz.title,
    closedAt: quiz.closedAt || new Date(),
    batchIds: (quiz.batchIds || []).map(String),
  });
};

module.exports = {
  registerQuizHook,
  onQuizPublished,
  onQuizClosed,
};
