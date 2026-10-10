// client/src/components/dashboard/DistributionList.jsx
// "How many of each": a labelled list of real counts, each with its share of the total. The numbers are TEXT (the bar beside them is
// decorative and hidden from assistive technology), so nothing depends on colour or on seeing a graphic. The share is plain arithmetic
// on two counts the server returned — nothing is estimated or rounded up to look better.

import React from 'react';
import { SectionNote } from './DashboardSection';
import { formatCount, sharePercent } from '../../utils/dashboardPresentation';

/**
 * @param {{ label: string, rows: Array<{ key: string, label: string, count: number }>, emptyText?: string }} props
 */
export const DistributionList = ({ label, rows, emptyText = 'Nothing to show yet.' }) => {
  const total = Array.isArray(rows) ? rows.reduce((sum, r) => sum + r.count, 0) : 0;
  if (!Array.isArray(rows) || rows.length === 0 || total === 0) return <SectionNote title="None yet">{emptyText}</SectionNote>;

  return (
    <ul aria-label={label} className="space-y-3">
      {rows.map((row) => {
        const share = sharePercent(row.count, total);
        return (
          <li key={row.key}>
            <div className="flex items-baseline justify-between gap-3 text-sm">
              <span className="min-w-0 break-words text-slate-800">{row.label}</span>
              <span className="shrink-0 font-medium text-slate-900">
                {formatCount(row.count)}{' '}
                <span className="text-xs font-normal text-slate-600">({share}%)</span>
              </span>
            </div>
            <div aria-hidden="true" className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
              <div className="h-full rounded-full bg-primary-500" style={{ width: `${share}%` }} />
            </div>
          </li>
        );
      })}
    </ul>
  );
};

export default DistributionList;
