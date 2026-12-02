// client/src/components/dashboard/DashboardFrame.jsx
// What every dashboard page renders for the NON-happy states, so each one looks and behaves the same:
//
//   loading     a skeleton shaped like the page (supplied by the page) with aria-busy — no layout shift when data arrives
//   forbidden   the server refused this dashboard for this caller. A plain "not for you" with a link to /dashboard — NEVER an automatic
//               redirect: only the entry route redirects, and it never redirects to itself, so role-aware routing cannot loop
//   notFound    out of scope or missing (the server answers both the same way on purpose)
//   error       network / server problem, with a retry
//   ready       the page's content; while a reload is in flight it stays visible, dimmed, and announced as busy

import React from 'react';
import { Link } from 'react-router-dom';
import { Button } from '../ui';
import { Alert } from '../feedback';
import { EmptyState } from '../data-display';

export const DashboardFrame = ({ status, error, onRetry, skeleton, label = 'dashboard', children }) => {
  if (status === 'loading') {
    return (
      <div aria-busy="true" aria-live="polite" aria-label={`Loading ${label}`}>
        {skeleton}
      </div>
    );
  }

  if (status === 'forbidden') {
    return (
      <EmptyState
        headingLevel={2}
        title="This dashboard is not for your role"
        description="You do not have access to it. Your own dashboard is one click away."
        action={<Link to="/dashboard" className="text-sm font-medium text-primary-700 hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 rounded">Go to my dashboard</Link>}
      />
    );
  }

  if (status === 'notFound') {
    return (
      <EmptyState
        headingLevel={2}
        title="We could not find that"
        description="It may have been removed, or you may not have access to it."
        action={<Link to="/dashboard" className="text-sm font-medium text-primary-700 hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 rounded">Go to my dashboard</Link>}
      />
    );
  }

  if (status === 'error') {
    return (
      <Alert variant="error" title={`Could not load the ${label}`}>
        <p>{error ? error.message : 'Something went wrong. Please try again.'}</p>
        <Button size="sm" variant="secondary" className="mt-2" onClick={onRetry}>Try again</Button>
      </Alert>
    );
  }

  return (
    <div className={status === 'refreshing' ? 'opacity-80 transition-opacity' : ''} aria-busy={status === 'refreshing'}>
      {children}
    </div>
  );
};

export default DashboardFrame;
