// client/src/components/dashboard/DashboardHeader.jsx
// Page title block of every dashboard: one h1 (which takes focus on arrival, so keyboard and screen-reader users start at the page),
// a contextual line saying WHOSE data this is, and optional actions. Uses the design-system PageTitle.

import React, { useEffect, useRef } from 'react';
import { PageTitle } from '../ui';

export const DashboardHeader = ({ title, subtitle, actions = null }) => {
  const headingRef = useRef(null);
  useEffect(() => {
    headingRef.current?.focus();
  }, []);

  return (
    <PageTitle subtitle={subtitle} actions={actions}>
      <span ref={headingRef} tabIndex={-1} className="focus:outline-none">{title}</span>
    </PageTitle>
  );
};

export default DashboardHeader;
