// client/src/components/dashboard/DashboardSkeletons.jsx
// Loading placeholders shaped like the real content (same grid, same card heights), so nothing jumps when the data arrives.
// They are decorative: the DashboardFrame that wraps them announces "Loading …" once (aria-busy), so these are hidden from assistive tech.

import React from 'react';
import { Skeleton } from '../data-display';

export const MetricGridSkeleton = ({ count = 4 }) => (
  <div aria-hidden="true" className="grid grid-cols-1 gap-3 min-[420px]:grid-cols-2 lg:grid-cols-4">
    {Array.from({ length: count }, (_, i) => (
      <div key={i} className="rounded-xl border border-slate-200 bg-white p-4 shadow-card">
        <Skeleton className="h-3 w-24" />
        <Skeleton className="mt-3 h-7 w-16" />
      </div>
    ))}
  </div>
);

export const SectionSkeleton = ({ lines = 3, className = '' }) => (
  <div aria-hidden="true" className={`rounded-xl border border-slate-200 bg-white p-5 shadow-card sm:p-6 ${className}`}>
    <Skeleton className="h-5 w-40" />
    <div className="mt-5 space-y-3">
      {Array.from({ length: lines }, (_, i) => (
        <Skeleton key={i} className={`h-4 ${i % 2 ? 'w-3/4' : 'w-full'}`} />
      ))}
    </div>
  </div>
);

export const QuickActionsSkeleton = ({ count = 4 }) => (
  <div aria-hidden="true" className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
    {Array.from({ length: count }, (_, i) => (
      <Skeleton key={i} className="h-11 w-full rounded-xl" />
    ))}
  </div>
);

/** Layout used by the institute and branch dashboards: a metric row, a row of shortcuts, then a wide column and a narrow column. */
export const DashboardBodySkeleton = () => (
  <div className="space-y-6">
    <MetricGridSkeleton />
    <QuickActionsSkeleton />
    <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1fr)_20rem]">
      <div className="space-y-6">
        <SectionSkeleton lines={4} />
        <SectionSkeleton lines={3} />
      </div>
      <div className="space-y-6">
        <SectionSkeleton lines={3} />
        <SectionSkeleton lines={2} />
      </div>
    </div>
  </div>
);

export default DashboardBodySkeleton;
