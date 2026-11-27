// client/src/components/community/CommunityFilters.jsx
import React from 'react';
import { RefreshCw, Search } from 'lucide-react';
import { Button, Card } from '../ui';
import { Input, Select } from '../forms';

export const CommunityFilters = ({
  filters,
  onChange,
  onRefresh,
  postTypes = [],
  loading = false,
}) => {
  const update = (key, value) => onChange({ ...filters, [key]: value, page: 1 });

  return (
    <Card>
      <Card.Body>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4 items-end">
          <div className="lg:col-span-2">
            <Input
              label="Search Batch Discussions"
              value={filters.search || ''}
              onChange={(e) => update('search', e.target.value)}
              placeholder="Search topic, doubt, or study resource..."
              icon={<Search className="h-4 w-4 text-slate-400" />}
            />
          </div>

          <Select
            label="Post Type"
            value={filters.postType || ''}
            onChange={(e) => update('postType', e.target.value)}
            options={[
              { value: '', label: 'All Post Types' },
              ...postTypes.map((pt) => ({ value: pt, label: pt })),
            ]}
          />

          <div className="flex flex-wrap items-center justify-between gap-2 pb-1">
            <label className="inline-flex cursor-pointer items-center gap-2 text-sm text-slate-700">
              <input
                type="checkbox"
                checked={Boolean(filters.pinnedOnly)}
                onChange={(e) => update('pinnedOnly', e.target.checked)}
                className="rounded border-slate-300 text-primary-600 focus:ring-primary-500"
              />
              Pinned only
            </label>

            <Button type="button" size="sm" variant="secondary" disabled={loading} onClick={onRefresh}>
              <RefreshCw className={`mr-1.5 h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
              Refresh
            </Button>
          </div>
        </div>
      </Card.Body>
    </Card>
  );
};

export default CommunityFilters;
