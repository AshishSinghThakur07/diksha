// client/src/components/dashboard/DashboardSection.jsx
// A titled card on a dashboard. The title is an h2 (the page's h1 is the dashboard title), the section is a labelled region, and an
// optional action sits beside the title (e.g. "View all"). Section bodies decide their own empty / unavailable states.

import React, { useId } from 'react';
import { Card } from '../ui';

export const DashboardSection = ({ title, description, action = null, children, className = '' }) => {
  const id = useId();
  return (
    <section aria-labelledby={id} className={className}>
      <Card className="h-full">
        <Card.Body>
          <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1">
            <div className="min-w-0">
              <h2 id={id} className="text-lg font-semibold leading-tight tracking-tight text-ink">{title}</h2>
              {description && <p className="mt-0.5 text-sm text-slate-600">{description}</p>}
            </div>
            {action}
          </div>
          <div className="mt-4">{children}</div>
        </Card.Body>
      </Card>
    </section>
  );
};

/** A calm, honest state for a section with nothing to show (empty) or that could not be loaded (unavailable). */
export const SectionNote = ({ title, children, tone = 'empty' }) => (
  <div className={`rounded-lg border border-dashed p-4 text-sm ${tone === 'unavailable' ? 'border-amber-300 bg-amber-50 text-amber-900' : 'border-slate-300 bg-slate-50 text-slate-700'}`}>
    <p className="font-medium">{title}</p>
    {children && <p className="mt-1">{children}</p>}
  </div>
);

export default DashboardSection;
