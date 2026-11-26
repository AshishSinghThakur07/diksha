// client/src/pages/dashboard/DashboardEntryPage.jsx
// /dashboard — the ENTRY route. It asks the server which dashboard applies to the signed-in caller and sends them there.
//
//   • the answer comes from the server (built from the authenticated user); this page never looks at the role it holds locally
//   • it navigates to a path from the client's own table (constants/dashboardPaths.js), not to a string taken from the response
//   • it only redirects AWAY from itself, and the dashboards never redirect back, so there is no redirect loop; a refused dashboard
//     shows a "not for you" state with a link here instead of bouncing
//   • roles without an administrator dashboard (tutor, student, parent) keep the existing placeholder

import React, { useEffect } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { DashboardLayout } from '../../layouts';
import { Skeleton } from '../../components/data-display';
import { DashboardFrame, RolePlaceholder } from '../../components/dashboard';
import ParentPortalDashboard from '../parents/ParentPortalDashboard';
import { useAuth } from '../../context/AuthContext';
import { useDashboard } from '../../hooks/useDashboard';
import { resolveDashboard } from '../../services/dashboardService';
import { pathForDashboard } from '../../constants/dashboardPaths';

const EntrySkeleton = () => (
  <div className="mx-auto max-w-5xl space-y-4">
    <Skeleton className="h-9 w-64" />
    <Skeleton className="h-4 w-80" />
    <Skeleton className="h-32 w-full rounded-xl" />
  </div>
);

export const DashboardEntryPage = () => {
  const { pathname } = useLocation();
  const { user } = useAuth();
  const { status, data, error, reload } = useDashboard(resolveDashboard);
  const isParentPortal = user?.role === 'parent' || data?.role === 'PARENT';

  useEffect(() => {
    if (status === 'ready' && data && data.dashboard && !pathForDashboard(data.dashboard)) {
      // The server named a dashboard this client does not know: stay here and say so, instead of guessing a destination.
      console.error('[dashboard] unknown dashboard type from the server');
    }
  }, [status, data]);

  if (status === 'ready' && data) {
    const target = pathForDashboard(data.dashboard);
    if (target && target !== pathname) return <Navigate to={target} replace />;
  }

  return (
    <DashboardLayout>
      <DashboardFrame status={status} error={error} onRetry={reload} skeleton={<EntrySkeleton />} label="your dashboard">
        {/* Parents enter their Parent Portal directly at /dashboard; tutors/students keep RolePlaceholder until their modules land */}
        {data && pathForDashboard(data.dashboard) === null && (
          isParentPortal ? <ParentPortalDashboard /> : <RolePlaceholder />
        )}
      </DashboardFrame>
    </DashboardLayout>
  );
};

export default DashboardEntryPage;
