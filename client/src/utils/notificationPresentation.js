// client/src/utils/notificationPresentation.js
// Pure presentation metadata, formatting helpers, and shared Zod schemas for Module 25.

import { z } from 'zod';

export const NOTIFICATION_CATEGORY_META = Object.freeze({
  announcement:   { label: 'Announcement',   tone: 'bg-amber-100 text-amber-800 border-amber-200' },
  assignment:     { label: 'Assignment',     tone: 'bg-indigo-100 text-indigo-800 border-indigo-200' },
  study_material: { label: 'Study Material', tone: 'bg-emerald-100 text-emerald-800 border-emerald-200' },
  attendance:     { label: 'Attendance',     tone: 'bg-blue-100 text-blue-800 border-blue-200' },
  system:         { label: 'System Alert',   tone: 'bg-slate-100 text-slate-800 border-slate-200' },
});

export const NOTIFICATION_PRIORITY_META = Object.freeze({
  low:    { label: 'Low',    tone: 'text-slate-500' },
  normal: { label: 'Normal', tone: 'text-slate-700' },
  urgent: { label: 'Urgent', tone: 'text-rose-600 font-semibold' },
});

export const getCategoryMeta = (category) =>
  NOTIFICATION_CATEGORY_META[category] || { label: category || 'General', tone: 'bg-slate-100 text-slate-700 border-slate-200' };

export const getPriorityMeta = (priority) =>
  NOTIFICATION_PRIORITY_META[priority] || { label: priority || 'Normal', tone: 'text-slate-700' };

export const formatRelativeTime = (dateInput) => {
  if (!dateInput) return '';
  const now = new Date();
  const date = new Date(dateInput);
  const diffMs = now - date;
  if (diffMs < 0 || isNaN(diffMs)) return 'Just now';

  const diffSec = Math.floor(diffMs / 1000);
  if (diffSec < 60) return 'Just now';

  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;

  const diffHour = Math.floor(diffMin / 60);
  if (diffHour < 24) return `${diffHour}h ago`;

  const diffDay = Math.floor(diffHour / 24);
  if (diffDay === 1) return 'Yesterday';
  if (diffDay < 7) return `${diffDay}d ago`;

  return date.toLocaleDateString();
};

export const preferencesFormSchema = z.object({
  channels: z.object({
    inApp: z.boolean().default(true),
    push:  z.boolean().default(true),
    email: z.boolean().default(true),
  }),
  categories: z.object({
    announcement:   z.boolean().default(true),
    assignment:     z.boolean().default(true),
    study_material: z.boolean().default(true),
    attendance:     z.boolean().default(true),
    system:         z.boolean().default(true),
  }),
  quietHours: z.object({
    enabled:  z.boolean().default(false),
    start:    z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Format must be HH:mm').default('22:00'),
    end:      z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Format must be HH:mm').default('07:00'),
    timezone: z.string().default('Asia/Kolkata'),
  }),
});

export const broadcastFormSchema = z.object({
  title: z.string().trim().min(3, 'Title must be at least 3 characters').max(200),
  message: z.string().trim().min(5, 'Message must be at least 5 characters').max(2000),
  category: z.enum(['announcement', 'assignment', 'study_material', 'attendance', 'system']).default('system'),
  priority: z.enum(['low', 'normal', 'urgent']).default('normal'),
  link: z.string().trim().max(500).optional().or(z.literal('')),
});
