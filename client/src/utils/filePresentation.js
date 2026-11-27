// client/src/utils/filePresentation.js
// Display helpers for Module 21 file objects (aligned strictly with server FILE_CATEGORIES & FILE_STATUSES).

const MB = 1024 * 1024;

/** Canonical file categories matching server/src/models/File.js & server/src/storage/filePolicy.js */
export const FILE_CATEGORY_OPTIONS = Object.freeze([
  { value: 'study_material', label: 'Study Material', maxBytes: 10 * MB },
  { value: 'assignment', label: 'Assignments & Submissions', maxBytes: 10 * MB },
  { value: 'question_bank', label: 'Question Bank Attachments', maxBytes: 10 * MB },
  { value: 'announcement', label: 'Announcement Attachments', maxBytes: 5 * MB },
  { value: 'community', label: 'Community Attachments', maxBytes: 5 * MB },
  { value: 'profile_avatar', label: 'Profile Avatar', maxBytes: 2 * MB },
  { value: 'institute_branding', label: 'Institute Branding', maxBytes: 2 * MB },
  { value: 'general_document', label: 'General Documents', maxBytes: 10 * MB },
]);

/** Human-readable file size (bytes → KB / MB / GB). */
export const formatFileSize = (bytes) => {
  if (!bytes || bytes === 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  const exp = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  const val = (bytes / Math.pow(1024, exp)).toFixed(exp === 0 ? 0 : 1);
  return `${val} ${units[exp]}`;
};

/**
 * Derive an icon name string for use with Lucide React based on MIME type.
 * Returns one of: 'image' | 'video' | 'audio' | 'archive' | 'spreadsheet' | 'presentation' | 'pdf' | 'file'
 */
export const getMimeIcon = (mimeType = '') => {
  if (!mimeType) return 'file';
  if (mimeType.startsWith('image/')) return 'image';
  if (mimeType.startsWith('video/')) return 'video';
  if (mimeType.startsWith('audio/')) return 'audio';
  if (mimeType === 'application/pdf') return 'pdf';
  if (['application/zip', 'application/x-zip-compressed', 'application/x-tar', 'application/x-7z-compressed', 'application/x-rar-compressed'].includes(mimeType)) return 'archive';
  if (['application/vnd.ms-excel', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'text/csv'].includes(mimeType)) return 'spreadsheet';
  if (['application/vnd.ms-powerpoint', 'application/vnd.openxmlformats-officedocument.presentationml.presentation'].includes(mimeType)) return 'presentation';
  return 'file';
};

/** Returns true when the MIME type can be previewed inline (image or PDF). */
export const isPreviewable = (mimeType = '') =>
  mimeType.startsWith('image/') || mimeType === 'application/pdf';

const CATEGORY_LABELS = {
  study_material: 'Study Material',
  assignment: 'Assignment',
  question_bank: 'Question Bank',
  announcement: 'Announcement',
  community: 'Community',
  profile_avatar: 'Profile Avatar',
  institute_branding: 'Branding',
  general_document: 'General Document',
};

export const getCategoryLabel = (category) =>
  CATEGORY_LABELS[category] || category || 'Unknown';

export const getCategoryMaxBytes = (category) =>
  FILE_CATEGORY_OPTIONS.find((c) => c.value === category)?.maxBytes || 10 * MB;

/** Short badge colour class (Tailwind) for a given category. */
export const getCategoryColor = (category) => {
  const map = {
    study_material: 'bg-blue-100 text-blue-700',
    assignment: 'bg-purple-100 text-purple-700',
    question_bank: 'bg-indigo-100 text-indigo-700',
    announcement: 'bg-amber-100 text-amber-700',
    community: 'bg-green-100 text-green-700',
    profile_avatar: 'bg-pink-100 text-pink-700',
    institute_branding: 'bg-orange-100 text-orange-700',
    general_document: 'bg-slate-100 text-slate-700',
  };
  return map[category] || 'bg-slate-100 text-slate-600';
};

/** Returns a short status label matching server FILE_STATUSES. */
export const getStatusLabel = (status) => {
  const map = {
    pending: 'Pending',
    active: 'Active',
    soft_deleted: 'Trash',
    delete_failed: 'Delete Failed',
    deleted: 'Purged',
  };
  return map[status] || status || 'Unknown';
};

/** Tailwind colour classes for a status badge. */
export const getStatusColor = (status) => {
  const map = {
    pending: 'bg-blue-100 text-blue-700',
    active: 'bg-green-100 text-green-700',
    soft_deleted: 'bg-amber-100 text-amber-700',
    delete_failed: 'bg-red-200 text-red-800',
    deleted: 'bg-red-100 text-red-700',
  };
  return map[status] || 'bg-slate-100 text-slate-600';
};

/** Quota percentage bar colour class based on % used. */
export const getQuotaBarColor = (pct) => {
  if (pct >= 95) return 'bg-red-500';
  if (pct >= 85) return 'bg-amber-500';
  return 'bg-primary-500';
};
