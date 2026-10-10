// client/src/pages/dashboard/InstituteDashboardPage.jsx
// /institute/dashboard — the institute administrator's dashboard for THEIR institute. The server derives the institute from the
// session; nothing about it is sent from here.

import React from 'react';
import { DashboardLayout } from '../../layouts';
import { Skeleton } from '../../components/data-display';
import { DashboardFrame, DashboardHeader } from '../../components/dashboard';
import { useDashboard } from '../../hooks/useDashboard';
import { getInstituteDashboard } from '../../services/dashboardService';

const InstituteSkeleton = () => (
  <div className="space-y-4">
    <Skeleton className="h-24 w-full rounded-xl" />
    <Skeleton className="h-48 w-full rounded-xl" />
  </div>
);

export const InstituteDashboardPage = () => {
  const { status, data, error, reload } = useDashboard(getInstituteDashboard);

  return (
    <DashboardLayout>
      <div className="mx-auto max-w-6xl">
        <DashboardHeader title={data ? data.institute.name : 'Institute dashboard'} subtitle="Your institute at a glance." />
        <DashboardFrame status={status} error={error} onRetry={reload} skeleton={<InstituteSkeleton />} label="institute dashboard">
          {data && null}
        </DashboardFrame>
      </div>
    </DashboardLayout>
  );
};

export default InstituteDashboardPage;
