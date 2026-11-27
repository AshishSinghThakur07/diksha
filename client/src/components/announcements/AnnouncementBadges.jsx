// client/src/components/announcements/AnnouncementBadges.jsx
import React from 'react';
import { AlertTriangle, Bell, Pin, Tag } from 'lucide-react';
import { priorityMeta, statusMeta } from '../../utils/announcementPresentation';

export const AnnouncementCategoryBadge = ({ category = 'General Notice' }) => (
  <span className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-slate-50 px-2.5 py-0.5 text-xs font-medium text-slate-700">
    <Tag className="h-3 w-3 text-slate-500" aria-hidden="true" />
    {category}
  </span>
);

export const AnnouncementPriorityBadge = ({ priority = 'normal' }) => {
  const meta = priorityMeta(priority);
  return (
    <span className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-semibold ${meta.tone}`}>
      {priority === 'urgent' ? (
        <AlertTriangle className="h-3 w-3" aria-hidden="true" />
      ) : (
        <Bell className="h-3 w-3" aria-hidden="true" />
      )}
      {meta.label}
    </span>
  );
};

export const AnnouncementStatusBadge = ({ status = 'draft' }) => {
  const meta = statusMeta(status);
  return (
    <span className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium ${meta.tone}`}>
      {meta.label}
    </span>
  );
};

export const PinnedBadge = () => (
  <span className="inline-flex items-center gap-1 rounded-full border border-primary-200 bg-primary-50 px-2.5 py-0.5 text-xs font-semibold text-primary-700">
    <Pin className="h-3 w-3" aria-hidden="true" />
    Pinned
  </span>
);
