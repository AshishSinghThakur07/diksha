// client/src/pages/dashboard/PlatformDashboardPage.jsx
// /platform/dashboard — the platform administrator's dashboard (aggregates only). Wrapped in PlatformOnly at the route; the server
// independently requires dashboard.platform.
//
// COUNTS ONLY: the server never sends an institute's name, contact, branches or data to this page, so there is nothing here to leak.
// Every figure is what the server counted at the time shown under the title; a count that could not be produced reads "Unavailable".

import React from 'react';
import { DashboardLayout } from '../../layouts';
import {
  DashboardBodySkeleton,
  DashboardFrame,
  DashboardHeader,
  DashboardSection,
  DistributionList,
  MetricCard,
  MetricGrid,
  PlatformAlerts,
  QuickActions,
  RefreshButton,
} from '../../components/dashboard';
import { useDashboard } from '../../hooks/useDashboard';
import { getPlatformDashboard } from '../../services/dashboardService';
import { branchStatusMeta, distributionRows, formatActivityTime, instituteStatusLabel } from '../../utils/dashboardPresentation';
import { statusMeta } from '../../utils/subscriptionPresentation';

const PlatformBody = ({ data }) => {
  const { institutes, branches, subscriptions } = data;
  const planRows = subscriptions.byPlan.map((p, i) => ({ key: `${p.code || 'unknown'}-${i}`, label: p.name, count: p.count }));

  return (
    <div className="space-y-6">
      <MetricGrid label="Platform totals">
        <MetricCard label="Institutes" value={institutes.total} />
        <MetricCard label="Branches" value={branches.total} />
        <MetricCard label="Current subscriptions" value={subscriptions.current.total} to="/platform/subscriptions" />
        <MetricCard
          label="Without a subscription"
          value={subscriptions.withoutSubscription}
          tone={subscriptions.withoutSubscription > 0 ? 'warning' : 'default'}
          hint="Institutes with no current subscription"
        />
      </MetricGrid>

      <DashboardSection title="Needs attention" description="Only what is true right now.">
        <PlatformAlerts alerts={data.alerts} />
      </DashboardSection>

      <QuickActions actions={data.quickActions} columns="sm:grid-cols-2 lg:grid-cols-3" />

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <DashboardSection title="Subscriptions by status" description="The current subscription of each institute, by its recorded status.">
          <DistributionList
            label="Subscriptions by status"
            rows={distributionRows(subscriptions.current.byStatus, (key) => statusMeta(key).label)}
            emptyText="No institute has a current subscription."
          />
        </DashboardSection>
        <DashboardSection title="Subscriptions by plan">
          <DistributionList label="Subscriptions by plan" rows={planRows} emptyText="No institute is on a plan yet." />
        </DashboardSection>
        <DashboardSection title="Institutes by status">
          <DistributionList label="Institutes by status" rows={distributionRows(institutes.byStatus, instituteStatusLabel)} emptyText="No institutes yet." />
        </DashboardSection>
        <DashboardSection title="Branches by status">
          <DistributionList label="Branches by status" rows={distributionRows(branches.byStatus, (key) => branchStatusMeta(key).label)} emptyText="No branches yet." />
        </DashboardSection>
      </div>
    </div>
  );
};

export const PlatformDashboardPage = () => {
  const { status, data, error, reload } = useDashboard(getPlatformDashboard);
  const asOf = data ? formatActivityTime(data.generatedAt) : '';

  return (
    <DashboardLayout>
      <div className="mx-auto max-w-6xl">
        <DashboardHeader
          title="Platform dashboard"
          subtitle={asOf ? `Institutes, branches and subscriptions across DIKSHA · as of ${asOf}` : 'Institutes, branches and subscriptions across DIKSHA.'}
          actions={data ? <RefreshButton onRefresh={reload} refreshing={status === 'refreshing'} /> : null}
        />
        <DashboardFrame status={status} error={error} onRetry={reload} skeleton={<DashboardBodySkeleton />} label="platform dashboard">
          {data && <PlatformBody data={data} />}
        </DashboardFrame>
      </div>
    </DashboardLayout>
  );
};

export default PlatformDashboardPage;
