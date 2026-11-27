// client/src/utils/announcementPresentation.js
// Pure presentation, formatting, and client validation helpers for Announcements (Module 19).

export const PRIORITY_META = Object.freeze({
  urgent: { label: 'Urgent', tone: 'bg-rose-100 text-rose-800 border-rose-200' },
  high:   { label: 'High',   tone: 'bg-amber-100 text-amber-800 border-amber-200' },
  normal: { label: 'Normal', tone: 'bg-sky-100 text-sky-800 border-sky-200' },
  low:    { label: 'Low',    tone: 'bg-slate-100 text-slate-700 border-slate-200' },
});

export const STATUS_META = Object.freeze({
  draft:     { label: 'Draft',     tone: 'bg-slate-100 text-slate-700 border-slate-200' },
  scheduled: { label: 'Scheduled', tone: 'bg-indigo-100 text-indigo-800 border-indigo-200' },
  published: { label: 'Published', tone: 'bg-emerald-100 text-emerald-800 border-emerald-200' },
  expired:   { label: 'Expired',   tone: 'bg-amber-100 text-amber-800 border-amber-200' },
  archived:  { label: 'Archived',  tone: 'bg-zinc-100 text-zinc-700 border-zinc-200' },
});

export const ALLOWED_ATTACHMENT_EXTENSIONS = Object.freeze([
  '.pdf', '.png', '.jpg', '.jpeg', '.webp', '.txt', '.csv', '.doc', '.docx',
]);

export const MAX_CLIENT_ATTACHMENT_BYTES = 5 * 1024 * 1024;

export const priorityMeta = (p) => PRIORITY_META[p] || PRIORITY_META.normal;
export const statusMeta = (s) => STATUS_META[s] || { label: 'Unknown', tone: 'bg-slate-100 text-slate-700 border-slate-200' };

export const formatFileSize = (bytes) => {
  const n = Number(bytes);
  if (!Number.isFinite(n) || n <= 0) return '0 B';
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(2)} MB`;
};

export const formatDateTimeShort = (iso) => {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
};

export const describeAudience = (announcement) => {
  if (!announcement) return 'Institute';
  switch (announcement.audienceType) {
    case 'institute':
      return announcement.branch ? `${announcement.branch.name} (Branch)` : 'Entire Institute';
    case 'roles':
      return (announcement.targetRoles || []).length
        ? `Roles: ${announcement.targetRoles.map((r) => r.replace(/_/g, ' ')).join(', ')}`
        : 'Selected Roles';
    case 'batches':
      return (announcement.targetBatches || []).length
        ? `Batches: ${announcement.targetBatches.map((b) => b.name).join(', ')}`
        : 'Selected Batches';
    case 'academic_session':
      return announcement.academicSession
        ? `Session: ${announcement.academicSession.name}`
        : 'Academic Session';
    case 'individual':
      return `Individual (${(announcement.targetUserIds || []).length} recipient(s))`;
    default:
      return 'Target Audience';
  }
};

export const validateClientAttachment = (file) => {
  if (!file) return 'No file selected.';
  if (file.size > MAX_CLIENT_ATTACHMENT_BYTES) {
    return `${file.name} exceeds the 5 MB attachment size limit.`;
  }
  const lower = String(file.name || '').toLowerCase();
  const hasValidExt = ALLOWED_ATTACHMENT_EXTENSIONS.some((ext) => lower.endsWith(ext));
  if (!hasValidExt) {
    return `${file.name} has an unsupported file type. Allowed: PDF, PNG, JPG, WEBP, TXT, CSV, DOC, DOCX.`;
  }
  return null;
};
