// client/src/components/announcements/AnnouncementFilters.jsx
import React from 'react';
import { RefreshCw, Search } from 'lucide-react';
import { Button, Card } from '../ui';
import { Input, Select } from '../forms';

export const AnnouncementFilters = ({
  filters,
  onChange,
  onRefresh,
  categories = [],
  loading = false,
  showUnreadToggle = true,
  showStatusFilter = false,
}) => {
  const update = (key, value) => onChange({ ...filters, [key]: value, page: 1 });

  return (
    <Card>
      <Card.Body className="space-y-3">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5 items-end">
          <div className="lg:col-span-2">
            <Input
              label="Search Notices"
              value={filters.search || ''}
              onChange={(e) => update('search', e.target.value)}
              placeholder="Search title, instructions, or category..."
              icon={<Search className="h-4 w-4 text-slate-400" />}
            />
          </div>

          <Select
            label="Category"
            value={filters.category || ''}
            onChange={(e) => update('category', e.target.value)}
            options={[
              { value: '', label: 'All Categories' },
              ...categories.map((c) => ({ value: c, label: c })),
            ]}
          />

          <Select
            label="Priority"
            value={filters.priority || ''}
            onChange={(e) => update('priority', e.target.value)}
            options={[
              { value: '', label: 'All Priorities' },
              { value: 'urgent', label: 'Urgent' },
              { value: 'high', label: 'High' },
              { value: 'normal', label: 'Normal' },
              { value: 'low', label: 'Low' },
            ]}
          />

          {showStatusFilter ? (
            <Select
              label="Status"
              value={filters.status || ''}
              onChange={(e) => update('status', e.target.value)}
              options={[
                { value: '', label: 'Active Statuses' },
                { value: 'draft', label: 'Draft' },
                { value: 'scheduled', label: 'Scheduled' },
                { value: 'published', label: 'Published' },
                { value: 'expired', label: 'Expired' },
                { value: 'archived', label: 'Archived' },
              ]}
            />
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-2 pb-1">
              {showUnreadToggle && (
                <label className="inline-flex cursor-pointer items-center gap-2 text-sm text-slate-700">
                  <input
                    type="checkbox"
                    checked={Boolean(filters.unreadOnly)}
                    onChange={(e) => update('unreadOnly', e.target.checked)}
                    className="rounded border-slate-300 text-primary-600 focus:ring-primary-500"
                  />
                  Unread only
                </label>
              )}
              <Button type="button" size="sm" variant="secondary" onClick={onRefresh} disabled={loading}>
                <RefreshCw className={`mr-1.5 h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
                Refresh
              </Button>
            </div>
          )}
        </div>
      </Card.Body>
    </Card>
  );
};

export default AnnouncementFilters;
