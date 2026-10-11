// client/src/components/students/StudentFilters.jsx
// Search and filters of the student list. The state lives in the URL (the page owns it); this component only renders the controls and reports
// changes. Every control has a visible or programmatic label. On phones the secondary filters sit behind a "Filters" disclosure so the list is not
// pushed off the screen; from the "md" breakpoint they are always shown.
//
// What it filters is decided by the SERVER: a branch that is not the caller's, or any odd value, is refused there. The options offered here
// (the caller's own branches) are a convenience.

import React, { useId, useState } from 'react';
import { Button } from '../ui';
import { Input, Select, SearchInput } from '../forms';
import { ARCHIVED_OPTIONS, SORT_OPTIONS, STATUS_META, STATUSES, hasActiveFilters } from '../../utils/studentPresentation';

export const StudentFilters = ({ filters, searchText, onSearchText, onSearchClear, onChange, onClear, branches = [], busy = false }) => {
  const [open, setOpen] = useState(false);
  const panelId = useId();
  const active = hasActiveFilters(filters);

  return (
    <form role="search" aria-label="Search and filter students" onSubmit={(e) => e.preventDefault()} className="mb-5 space-y-3">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-[1fr_14rem]">
        <SearchInput
          aria-label="Search students by name or admission number"
          placeholder="Search by name or admission number"
          value={searchText}
          onChange={(e) => onSearchText(e.target.value)}
          onClear={onSearchClear}
          maxLength={100}
          autoComplete="off"
        />
        <Select aria-label="Sort students" placeholder="" value={filters.sort} onChange={(e) => onChange({ sort: e.target.value })}>
          {SORT_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
        </Select>
      </div>

      <div className="md:hidden">
        <Button
          type="button"
          variant="secondary"
          size="sm"
          className="min-h-[44px]"
          aria-expanded={open}
          aria-controls={panelId}
          onClick={() => setOpen((o) => !o)}
        >
          {open ? 'Hide filters' : 'Filters'}
          {active && !open && <span className="ml-1.5 rounded-full bg-primary-600 px-1.5 text-[11px] text-white" aria-label="filters are on">on</span>}
        </Button>
      </div>

      <div id={panelId} className={`${open ? 'grid' : 'hidden'} grid-cols-1 gap-3 sm:grid-cols-2 md:grid lg:grid-cols-5`}>
        <Select label="Status" placeholder="" value={filters.status} onChange={(e) => onChange({ status: e.target.value })}>
          <option value="">All statuses</option>
          {STATUSES.map((s) => <option key={s} value={s}>{STATUS_META[s].label}</option>)}
        </Select>

        {branches.length > 1 && (
          <Select label="Branch" placeholder="" value={filters.branch} onChange={(e) => onChange({ branch: e.target.value })}>
            <option value="">All branches</option>
            {branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
          </Select>
        )}

        <Input label="Admitted from" type="date" value={filters.from} max={filters.to || undefined} onChange={(e) => onChange({ from: e.target.value })} />
        <Input label="Admitted to" type="date" value={filters.to} min={filters.from || undefined} onChange={(e) => onChange({ to: e.target.value })} />

        <Select label="Show" placeholder="" value={filters.archived} onChange={(e) => onChange({ archived: e.target.value })}>
          {ARCHIVED_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
        </Select>
      </div>

      <div className="flex items-center justify-between gap-3">
        <p className="text-sm text-slate-600" role="status" aria-live="polite">{busy ? 'Updating the list…' : ''}</p>
        {active && (
          <Button type="button" variant="ghost" size="sm" className="min-h-[44px]" onClick={onClear}>Clear filters</Button>
        )}
      </div>
    </form>
  );
};

export default StudentFilters;
