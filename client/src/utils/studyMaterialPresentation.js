// client/src/utils/studyMaterialPresentation.js
// Pure presentation, formatting, URL-safety, and client validation helpers for Study Materials (Module 22).

export const MATERIAL_STATUS_META = Object.freeze({
  draft:     { label: 'Draft',     tone: 'bg-slate-100 text-slate-700 border-slate-200' },
  scheduled: { label: 'Scheduled', tone: 'bg-indigo-100 text-indigo-800 border-indigo-200' },
  published: { label: 'Published', tone: 'bg-emerald-100 text-emerald-800 border-emerald-200' },
  archived:  { label: 'Archived',  tone: 'bg-zinc-100 text-zinc-700 border-zinc-200' },
  deleted:   { label: 'Deleted',   tone: 'bg-rose-100 text-rose-700 border-rose-200' },
});

export const MATERIAL_TYPE_LABELS = Object.freeze({
  file:          'Document / File',
  external_link: 'External Link',
  video_link:    'Video Resource',
});

export const DIFFICULTY_LABELS = Object.freeze({
  all:          'All Levels',
  beginner:     'Beginner',
  intermediate: 'Intermediate',
  advanced:     'Advanced',
});

export const LANGUAGE_LABELS = Object.freeze({
  en:    'English',
  hi:    'Hindi',
  other: 'Other',
});

export const AUDIENCE_LABELS = Object.freeze({
  institute:        'Entire Institute',
  academic_session: 'Academic Session',
  course:           'Course',
  subject:          'Subject',
  batches:          'Selected Batches',
  students:         'Specific Students',
});

export const materialStatusMeta = (status) =>
  MATERIAL_STATUS_META[status] || { label: status || 'Unknown', tone: 'bg-slate-100 text-slate-700 border-slate-200' };

export const materialTypeLabel = (materialType) =>
  MATERIAL_TYPE_LABELS[materialType] || 'Resource';

export const difficultyLabel = (level) =>
  DIFFICULTY_LABELS[level] || 'All Levels';

export const languageLabel = (lang) =>
  LANGUAGE_LABELS[lang] || 'English';

export const isSafeHttpUrl = (raw) => {
  if (typeof raw !== 'string') return false;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 2000) return false;
  try {
    const parsed = new URL(trimmed);
    const protocol = parsed.protocol.toLowerCase();
    if (protocol !== 'http:' && protocol !== 'https:') return false;
    if (!parsed.hostname || parsed.username || parsed.password) return false;
    return true;
  } catch {
    return false;
  }
};

export const formatChapterLabel = (material) => {
  if (!material) return '';
  const num = material.chapterNumber;
  const title = String(material.chapterTitle || '').trim();
  if (num && title) return `Ch. ${num}: ${title}`;
  if (num) return `Chapter ${num}`;
  if (title) return title;
  return '';
};

export const describeMaterialAudience = (material) => {
  if (!material) return 'Institute';
  switch (material.audienceType) {
    case 'institute':
      return material.branch ? `${material.branch.name} (Branch)` : 'Entire Institute';
    case 'academic_session':
      return material.academicSession ? `Session: ${material.academicSession.name}` : 'Academic Session';
    case 'course':
      return material.course ? `Course: ${material.course.name}` : 'Course';
    case 'subject':
      return material.subject ? `Subject: ${material.subject.name}` : 'Subject';
    case 'batches':
      return material.batches?.length
        ? `Batches: ${material.batches.map((b) => b.name).join(', ')}`
        : `${material.batchIds?.length || 0} Batch(es)`;
    case 'students':
      return `${material.studentIds?.length || 0} Selected Student(s)`;
    default:
      return AUDIENCE_LABELS[material.audienceType] || 'Targeted Audience';
  }
};

export const validateMaterialClientForm = (form) => {
  const errors = {};
  if (!form.title || form.title.trim().length < 3) {
    errors.title = 'Title must be at least 3 characters.';
  }
  if (form.materialType === 'file' && !form.fileId) {
    errors.fileId = 'Upload or select a study material file.';
  }
  if (form.materialType !== 'file') {
    if (!form.externalUrl || !isSafeHttpUrl(form.externalUrl)) {
      errors.externalUrl = 'Enter a valid http:// or https:// URL without embedded credentials.';
    }
  }
  if (form.audienceType === 'academic_session' && !form.academicSessionId) {
    errors.academicSessionId = 'Select an academic session.';
  }
  if (form.audienceType === 'course' && !form.courseId) {
    errors.courseId = 'Select a course.';
  }
  if (form.audienceType === 'subject' && !form.subjectId) {
    errors.subjectId = 'Select a subject.';
  }
  if (form.audienceType === 'batches' && (!form.batchIds || form.batchIds.length === 0)) {
    errors.batchIds = 'Select at least one batch.';
  }
  if (form.status === 'scheduled') {
    if (!form.scheduledAt) {
      errors.scheduledAt = 'Select a future scheduled date and time.';
    } else if (new Date(form.scheduledAt).getTime() <= Date.now()) {
      errors.scheduledAt = 'Scheduled time must be in the future.';
    }
  }
  return errors;
};
