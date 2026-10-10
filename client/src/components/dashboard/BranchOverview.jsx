// client/src/components/dashboard/BranchOverview.jsx
// The institute's branches at a glance: up to five (head office first), exactly as the server returned them. Counts and rows come from
// real branch documents. A branch name links to its details page only when its id is one of ours (branchPath), and the list says when
// there are more than it shows.

import React from 'react';
import { Link } from 'react-router-dom';
import { Badge } from '../data-display';
import { SectionNote } from './DashboardSection';
import { branchPath, branchStatusMeta, joinLocation } from '../../utils/dashboardPresentation';

export const BranchOverview = ({ branches }) => {
  if (!branches || !Array.isArray(branches.overview)) return null;
  const { counts, overview, hasMore } = branches;

  if (overview.length === 0) {
    const onlyArchived = counts && counts.total > 0;
    return (
      <SectionNote title={onlyArchived ? 'No active or suspended branches' : 'No branches yet'}>
        {onlyArchived ? 'All of your branches are archived.' : 'Create your first branch from the Branches page.'}
      </SectionNote>
    );
  }

  return (
    <div>
      <ul className="divide-y divide-slate-100" aria-label="Branches">
        {overview.map((b) => {
          const to = branchPath(b.id);
          const status = branchStatusMeta(b.status);
          const place = joinLocation(b.city, b.state);
          return (
            <li key={b.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 py-3 first:pt-0 last:pb-0">
              <div className="min-w-0">
                {/* no truncation: it would clip the link's focus ring, and a long branch name is better wrapped than cut */}
                <p className="break-words text-sm font-medium text-slate-900">
                  {to ? <Link to={to} className="-my-2 inline-block rounded py-2 hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-500">{b.name}</Link> : b.name}
                </p>
                <p className="text-xs text-slate-600">
                  <span>{b.code}</span>
                  {place && <span> · {place}</span>}
                </p>
              </div>
              <div className="flex items-center gap-2">
                {b.isHeadOffice && <Badge variant="primary" size="sm">Head office</Badge>}
                <Badge variant={status.variant} size="sm">{status.label}</Badge>
              </div>
            </li>
          );
        })}
      </ul>
      {hasMore && <p className="mt-3 text-xs text-slate-600">Showing the first {overview.length}. The Branches page lists them all.</p>}
    </div>
  );
};

export default BranchOverview;
