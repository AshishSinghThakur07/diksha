// client/src/pages/dashboard/InstituteDashboardPage.jsx
// /institute/dashboard — the institute administrator's dashboard for THEIR institute. The server derives the institute from the
// session; nothing about it is sent from here, and every figure shown is what the server counted (or "Unavailable").
//
// Reading order: the page title → branch counts → quick actions → the setup checklist, branches and institute profile (main column)
// → the subscription with its plan usage, and recent activity (side column, which sits below the main column on narrow screens).

import React from 'react';
import { Link } from 'react-router-dom';
import { DashboardLayout } from '../../layouts';
import {
  ActivityFeed,
  BranchOverview,
  DashboardBodySkeleton,
  DashboardFrame,
  DashboardHeader,
  DashboardSection,
  InstituteProfile,
  MetricCard,
  MetricGrid,
  QuickActions,
  RefreshButton,
  SetupChecklist,
  SubscriptionSummary,
} from '../../components/dashboard';
import { useDashboard } from '../../hooks/useDashboard';
import { getInstituteDashboard } from '../../services/dashboardService';
import { joinLocation } from '../../utils/dashboardPresentation';

// padding and an equal negative margin give a 44px-high target without making the section header any taller
const LINK = 'inline-flex items-center py-3 -my-3 px-1 -mx-1 text-sm font-medium text-primary-700 hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 rounded';

export const InstituteDashboardPage = () => {
  const { status, data, error, reload } = useDashboard(getInstituteDashboard);
  const where = data && data.institute.location ? joinLocation(data.institute.location.city, data.institute.location.state) : '';

  return (
    <DashboardLayout>
      <div className="mx-auto max-w-6xl">
        <DashboardHeader
          title={data ? data.institute.name : 'Institute dashboard'}
          subtitle={where ? `${where} · Your institute at a glance.` : 'Your institute at a glance.'}
          actions={data ? <RefreshButton onRefresh={reload} refreshing={status === 'refreshing'} /> : null}
        />
        <DashboardFrame status={status} error={error} onRetry={reload} skeleton={<DashboardBodySkeleton />} label="institute dashboard">
          {data && (
            <div className="space-y-6">
              <MetricGrid label="Branches">
                <MetricCard label="Branches" value={data.branches.counts.total} hint="Including archived" to="/dashboard/branches" />
                <MetricCard label="Active" value={data.branches.counts.active} tone="success" />
                <MetricCard label="Suspended" value={data.branches.counts.suspended} tone={data.branches.counts.suspended > 0 ? 'warning' : 'default'} />
                <MetricCard label="Archived" value={data.branches.counts.archived} />
              </MetricGrid>

              <QuickActions actions={data.quickActions} columns="sm:grid-cols-2 lg:grid-cols-4" />

              <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1fr)_20rem]">
                <div className="space-y-6">
                  <DashboardSection title="Setup checklist" description="What is left to get your institute ready.">
                    <SetupChecklist checklist={data.checklist} />
                  </DashboardSection>
                  <DashboardSection
                    title="Branches"
                    description="Head office first."
                    action={<Link to="/dashboard/branches" className={LINK}>View all branches</Link>}
                  >
                    <BranchOverview branches={data.branches} />
                  </DashboardSection>
                  <DashboardSection title="Institute profile">
                    <InstituteProfile institute={data.institute} />
                  </DashboardSection>
                </div>

                <div className="space-y-6">
                  <DashboardSection
                    title="Subscription"
                    action={<Link to="/dashboard/subscription" className={LINK}>Manage</Link>}
                  >
                    <SubscriptionSummary subscription={data.subscription} usage={data.usage} />
                  </DashboardSection>
                  <DashboardSection title="Recent activity">
                    <ActivityFeed activity={data.activity} />
                  </DashboardSection>
                </div>
              </div>
            </div>
          )}
        </DashboardFrame>
      </div>
    </DashboardLayout>
  );
};

export default InstituteDashboardPage;
