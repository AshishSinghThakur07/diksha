// client/src/components/announcements/AnnouncementEmptyState.jsx
import React from 'react';
import { Archive, CalendarClock, Megaphone, Plus } from 'lucide-react';
import { Button } from '../ui';

const CONFIG = {
  feed: {
    icon: Megaphone,
    title: 'No announcements in your feed',
    message: 'Important updates from your coaching institute, batches, and teachers will appear here.',
  },
  filtered: {
    icon: Megaphone,
    title: 'No matching announcements',
    message: 'No notices matched your active search, category, priority, or unread filters.',
  },
  manage: {
    icon: Megaphone,
    title: 'No announcements created yet',
    message: 'Create your first draft or broadcast an announcement to students, parents, or faculty.',
  },
  scheduled: {
    icon: CalendarClock,
    title: 'No scheduled announcements',
    message: 'Scheduled notices waiting for automatic publishing will show up in this queue.',
  },
  archived: {
    icon: Archive,
    title: 'No archived announcements',
    message: 'Archived notices and expired broadcasts retained for audit visibility appear here.',
  },
};

export const AnnouncementEmptyState = ({
  variant = 'feed',
  hasActiveFilters = false,
  onClearFilters,
  onCreateNew,
}) => {
  const effective = hasActiveFilters ? CONFIG.filtered : CONFIG[variant] || CONFIG.feed;
  const Icon = effective.icon;

  return (
    <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-slate-300 bg-white px-6 py-12 text-center">
      <div className="mb-3 rounded-full bg-slate-100 p-3 text-slate-500">
        <Icon className="h-6 w-6" aria-hidden="true" />
      </div>
      <h3 className="text-base font-semibold text-slate-900">{effective.title}</h3>
      <p className="mt-1 max-w-md text-sm text-slate-500">{effective.message}</p>

      <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
        {hasActiveFilters && onClearFilters && (
          <Button type="button" size="sm" variant="secondary" onClick={onClearFilters}>
            Clear Filters
          </Button>
        )}
        {!hasActiveFilters && onCreateNew && (
          <Button type="button" size="sm" variant="primary" onClick={onCreateNew}>
            <Plus className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
            Create Announcement
          </Button>
        )}
      </div>
    </div>
  );
};

export default AnnouncementEmptyState;
