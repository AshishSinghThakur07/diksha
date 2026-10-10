// client/src/pages/dashboard/BranchDashboardPage.jsx
// /branch/dashboard — one branch. Which branch is decided by the server: an explicit ?branch= id (validated against the caller's
// institute AND branch scope; out of scope is a 404 shown as "not found") or the server-validated active branch from the switcher.
// A client-selected branch id is never proof of access.

import React, { useCallback } from 'react';
import { useSearchParams } from 'react-router-dom';
import { DashboardLayout } from '../../layouts';
import { Skeleton } from '../../components/data-display';
import { DashboardFrame, DashboardHeader } from '../../components/dashboard';
import { useDashboard } from '../../hooks/useDashboard';
import { getBranchDashboard } from '../../services/dashboardService';
import { useBranches } from '../../context/BranchContext';

const BranchSkeleton = () => (
  <div className="space-y-4">
    <Skeleton className="h-24 w-full rounded-xl" />
    <Skeleton className="h-48 w-full rounded-xl" />
  </div>
);

export const BranchDashboardPage = () => {
  const [params] = useSearchParams();
  const branch = params.get('branch') || undefined;
  // Switching the active branch in the header re-reads the dashboard (the server re-validates the new hint)
  const { activeBranchId } = useBranches();
  const fetcher = useCallback(() => getBranchDashboard({ branch }), [branch, activeBranchId]); // eslint-disable-line react-hooks/exhaustive-deps
  const { status, data, error, reload } = useDashboard(fetcher);

  return (
    <DashboardLayout>
      <div className="mx-auto max-w-6xl">
        <DashboardHeader title={data && data.branch ? data.branch.name : 'Branch dashboard'} subtitle="One branch at a glance." />
        <DashboardFrame status={status} error={error} onRetry={reload} skeleton={<BranchSkeleton />} label="branch dashboard">
          {data && null}
        </DashboardFrame>
      </div>
    </DashboardLayout>
  );
};

export default BranchDashboardPage;
