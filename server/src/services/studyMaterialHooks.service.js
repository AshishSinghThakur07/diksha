// server/src/services/studyMaterialHooks.service.js
// Clean domain event boundary for Module 25 (Notifications).
// Module 22 invokes these non-blocking hooks on material publication/scheduling without coupling notification delivery logic.

const listeners = {
  published: new Set(),
  scheduled: new Set(),
};

const registerStudyMaterialHook = (eventName, handler) => {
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
        console.error(`[StudyMaterialHook] Handler failed for ${eventName}:`, err.message);
      }
    }
  }
};

const buildBasePayload = (material) => ({
  instituteId: String(material.instituteId),
  materialId: String(material._id),
  title: material.title,
  category: material.category,
  materialType: material.materialType,
  audienceType: material.audienceType,
  branchId: material.branchId ? String(material.branchId) : null,
  academicSessionId: material.academicSessionId ? String(material.academicSessionId) : null,
  courseId: material.courseId ? String(material.courseId) : null,
  subjectId: material.subjectId ? String(material.subjectId) : null,
  batchIds: (material.batchIds || []).map(String),
  studentIds: (material.studentIds || []).map(String),
  parentVisible: Boolean(material.parentVisible),
  createdBy: material.createdBy ? String(material.createdBy) : null,
});

const onStudyMaterialPublished = (material) =>
  emitHook('published', {
    ...buildBasePayload(material),
    publishedAt: material.publishedAt || new Date(),
  });

const onStudyMaterialScheduled = (material) =>
  emitHook('scheduled', {
    ...buildBasePayload(material),
    scheduledAt: material.scheduledAt,
  });

module.exports = {
  registerStudyMaterialHook,
  onStudyMaterialPublished,
  onStudyMaterialScheduled,
};
