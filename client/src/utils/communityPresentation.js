// client/src/utils/communityPresentation.js
// Pure presentation helpers, status metadata & role formatters for Batch Communities (Module 20).

import {
  formatDateTimeShort,
  formatFileSize,
  validateClientAttachment,
} from './announcementPresentation.js';

export { formatDateTimeShort, formatFileSize, validateClientAttachment };

export const COMMUNITY_STATUS_META = Object.freeze({
  active:   { label: 'Active',   tone: 'bg-emerald-100 text-emerald-800 border-emerald-200' },
  locked:   { label: 'Locked',   tone: 'bg-amber-100 text-amber-800 border-amber-200' },
  inactive: { label: 'Inactive', tone: 'bg-slate-100 text-slate-700 border-slate-200' },
  archived: { label: 'Archived', tone: 'bg-zinc-100 text-zinc-700 border-zinc-200' },
});

export const POST_TYPE_TONES = Object.freeze({
  'General Discussion':    'bg-slate-100 text-slate-700 border-slate-200',
  'Academic Question':     'bg-indigo-100 text-indigo-800 border-indigo-200',
  'Study Resource':        'bg-emerald-100 text-emerald-800 border-emerald-200',
  'Doubt':                 'bg-amber-100 text-amber-800 border-amber-200',
  'Assignment Discussion': 'bg-sky-100 text-sky-800 border-sky-200',
  'Important Update':      'bg-rose-100 text-rose-800 border-rose-200',
});

export const REACTION_META = Object.freeze({
  like:      { key: 'like',      label: 'Like',      activeTone: 'bg-sky-50 border-sky-300 text-sky-700' },
  helpful:   { key: 'helpful',   label: 'Helpful',   activeTone: 'bg-emerald-50 border-emerald-300 text-emerald-700' },
  celebrate: { key: 'celebrate', label: 'Celebrate', activeTone: 'bg-amber-50 border-amber-300 text-amber-700' },
});

export const REPORT_REASON_OPTIONS = Object.freeze([
  { value: 'spam', label: 'Spam or Self-Promotion' },
  { value: 'harassment', label: 'Harassment or Disrespectful Conduct' },
  { value: 'inappropriate_content', label: 'Inappropriate Content' },
  { value: 'misleading_information', label: 'Misleading Academic Information' },
  { value: 'academic_misconduct', label: 'Academic Misconduct / Cheating' },
  { value: 'other', label: 'Other Policy Violation' },
]);

const ROLE_LABELS = Object.freeze({
  INSTITUTE_ADMIN: 'Owner',
  BRANCH_ADMIN:    'Admin',
  TUTOR:           'Teacher',
  STUDENT:         'Student',
  PARENT:          'Parent',
  owner:           'Owner',
  admin:           'Admin',
  teacher:         'Teacher',
  student:         'Student',
  parent:          'Parent',
});

export const communityStatusMeta = (status) =>
  COMMUNITY_STATUS_META[status] || { label: 'Unknown', tone: 'bg-slate-100 text-slate-700 border-slate-200' };

export const postTypeTone = (postType) =>
  POST_TYPE_TONES[postType] || 'bg-slate-100 text-slate-700 border-slate-200';

export const formatAuthorRoleLabel = (role) => ROLE_LABELS[role] || 'Member';

export const safePostSnippet = (content, maxLen = 200) => {
  const s = String(content || '').trim();
  if (!s) return '';
  if (s.length <= maxLen) return s;
  return `${s.slice(0, maxLen).trimEnd()}…`;
};

export const generateIdempotencyKey = (prefix = 'req') => {
  if (typeof window !== 'undefined' && window.crypto && typeof window.crypto.randomUUID === 'function') {
    return window.crypto.randomUUID();
  }
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
};
