// client/src/pages/dashboard/PlatformDashboardPage.jsx
// /platform/dashboard — the platform administrator's dashboard (aggregates only). Wrapped in PlatformOnly at the route; the server
// independently requires dashboard.platform.

import React from 'react';
import { DashboardLayout } from '../../layouts';
import { Skeleton } from '../../components/data-display';
import { DashboardFrame, DashboardHeader } from '../../components/dashboard';
import { useDashboard } from '../../hooks/useDashboard';
import { getPlatformDashboard } from '../../services/dashboardService';

const PlatformSkeleton = () => (
  <div className="space-y-4">
    <Skeleton className="h-24 w-full rounded-xl" />
    <Skeleton className="h-48 w-full rounded-xl" />
  </div>
);

export const PlatformDashboardPage = () => {
  const { status, data, error, reload } = useDashboard(getPlatformDashboard);

  return (
    <DashboardLayout>
      <div className="mx-auto max-w-6xl">
        <DashboardHeader title="Platform dashboard" subtitle="Institutes, branches and subscriptions across DIKSHA." />
        <DashboardFrame status={status} error={error} onRetry={reload} skeleton={<PlatformSkeleton />} label="platform dashboard">
          {data && null}
        </DashboardFrame>
      </div>
    </DashboardLayout>
  );
};

export default PlatformDashboardPage;
