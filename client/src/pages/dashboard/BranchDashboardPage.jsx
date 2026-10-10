// client/src/pages/dashboard/BranchDashboardPage.jsx
// /branch/dashboard — one branch. Which branch is decided by the server: an explicit ?branch= id (validated against the caller's
// institute AND branch scope; out of scope is a 404 shown as "not found") or the server-validated active branch from the switcher.
// A client-selected branch id is never proof of access.
//
// Every figure is what the server returned for THIS branch; the page holds no institute-wide data. The team size is shown only when
// the server included it (the caller may read the branch's members) — otherwise the card is simply not there.

import React, { useCallback } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { DashboardLayout } from '../../layouts';
import { EmptyState } from '../../components/data-display';
import { Alert } from '../../components/feedback';
import {
  ActivityFeed,
  BranchConfiguration,
  BranchProfile,
  DashboardBodySkeleton,
  DashboardFrame,
  DashboardHeader,
  DashboardSection,
  MetricCard,
  MetricGrid,
  QuickActions,
  RefreshButton,
} from '../../components/dashboard';
import { useDashboard } from '../../hooks/useDashboard';
import { getBranchDashboard } from '../../services/dashboardService';
import { useBranches } from '../../context/BranchContext';
import { branchStatusMeta, describeBranchReason, operationalNote } from '../../utils/dashboardPresentation';
import { formatDate } from '../../utils/subscriptionPresentation';

const LINK = 'text-sm font-medium text-primary-700 hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 rounded';

const BranchBody = ({ data }) => {
  if (!data.branch) {
    const reason = describeBranchReason(data.reason);
    return (
      <EmptyState
        headingLevel={2}
        title={reason.title}
        description={reason.description}
        action={data.reason === 'NO_BRANCHES' ? <Link to="/dashboard/branches" className={LINK}>Go to branches</Link> : null}
      />
    );
  }

  const { branch } = data;
  const status = branchStatusMeta(branch.status);
  const note = operationalNote(branch);
  const created = formatDate(branch.createdAt);

  return (
    <div className="space-y-6">
      {note && <Alert variant="warning" title="Not operational">{note}</Alert>}

      <MetricGrid label="Branch at a glance">
        <MetricCard
          label="Status"
          value={status.label}
          tone={branch.operational ? 'success' : branch.status === 'suspended' ? 'warning' : 'default'}
          hint={branch.operational ? 'Operational' : 'Not operational'}
        />
        {data.team && <MetricCard label="Team members" value={data.team.total} hint="Active on this branch" />}
        <MetricCard label="Type" value={branch.isHeadOffice ? 'Head office' : 'Branch'} />
        <MetricCard label="Created" value={created === '—' ? null : created} />
      </MetricGrid>

      <QuickActions actions={data.quickActions} columns="sm:grid-cols-2 lg:grid-cols-4" />

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="space-y-6">
          <DashboardSection title="Branch details">
            <BranchProfile branch={branch} />
          </DashboardSection>
          <DashboardSection title="Configuration" description="The settings this branch uses, and where each one comes from.">
            <BranchConfiguration configuration={data.configuration} />
          </DashboardSection>
        </div>
        <div className="space-y-6">
          <DashboardSection title="Recent activity">
            <ActivityFeed activity={data.activity} />
          </DashboardSection>
        </div>
      </div>
    </div>
  );
};

export const BranchDashboardPage = () => {
  const [params] = useSearchParams();
  const branch = params.get('branch') || undefined;
  // Switching the active branch in the header re-reads the dashboard (the server re-validates the new hint). With an explicit ?branch=
  // the server ignores the hint, so a change of the active branch must not trigger a second, identical request.
  const { activeBranchId } = useBranches();
  const hintKey = branch ? null : activeBranchId;
  const fetcher = useCallback(() => getBranchDashboard({ branch }), [branch, hintKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const { status, data, error, reload } = useDashboard(fetcher);

  const institute = data && data.context && data.context.institute ? data.context.institute.name : null;

  return (
    <DashboardLayout>
      <div className="mx-auto max-w-6xl">
        <DashboardHeader
          title={data && data.branch ? data.branch.name : 'Branch dashboard'}
          subtitle={institute ? `${institute} · One branch at a glance.` : 'One branch at a glance.'}
          actions={data ? <RefreshButton onRefresh={reload} refreshing={status === 'refreshing'} /> : null}
        />
        <DashboardFrame status={status} error={error} onRetry={reload} skeleton={<DashboardBodySkeleton />} label="branch dashboard">
          {data && <BranchBody data={data} />}
        </DashboardFrame>
      </div>
    </DashboardLayout>
  );
};

export default BranchDashboardPage;
