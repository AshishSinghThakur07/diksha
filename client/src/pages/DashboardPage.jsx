// client/src/pages/DashboardPage.jsx
// Dashboard home inside the application shell (sidebar, branch switcher, user menu).
// Business metrics arrive with their modules; until then the slots say "Coming soon" - no fake numbers.

import React from 'react';
import { Link } from 'react-router-dom';
import { DashboardLayout } from '../layouts';
import { useAuth } from '../context/AuthContext';
import { useBranches } from '../context/BranchContext';
import { Card, PageTitle } from '../components/ui';
import { StatusBadge, Skeleton } from '../components/data-display';
import { BranchDashboardFoundation } from '../components/branches';

const DashboardPage = () => {
  const { user } = useAuth();
  const { activeBranch, branches, status, can } = useBranches();
  const firstName = user?.fullName?.split(' ')[0];

  return (
    <DashboardLayout>
      <div className="mx-auto max-w-5xl space-y-6">
        <PageTitle subtitle="Here is your institute at a glance.">
          Welcome back{firstName ? `, ${firstName}` : ''}
        </PageTitle>

        <Card>
          <Card.Body>
            <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-500">Current branch</h2>
            {status === 'loading' ? (
              <Skeleton className="mt-3 h-6 w-48" />
            ) : activeBranch ? (
              <div className="mt-2 flex flex-wrap items-center gap-3">
                <p className="text-lg font-semibold text-slate-900">{activeBranch.name}</p>
                <StatusBadge status={activeBranch.status} />
                <Link to={`/dashboard/branches/${activeBranch.id}`} className="text-sm font-medium text-primary-700 hover:underline">
                  View branch
                </Link>
              </div>
            ) : (
              <p className="mt-2 text-sm text-slate-600">
                {branches.length > 0
                  ? 'Showing all branches. Pick one from the switcher in the header to focus on it.'
                  : can('branch.create')
                    ? 'You have no branches yet.'
                    : 'You have not been added to a branch yet. Ask your institute administrator.'}
                {can('branch.create') && branches.length === 0 && (
                  <> <Link to="/dashboard/branches/new" className="font-medium text-primary-700 hover:underline">Create a branch</Link>.</>
                )}
              </p>
            )}
          </Card.Body>
        </Card>

        {activeBranch && <BranchDashboardFoundation branch={activeBranch} />}
      </div>
    </DashboardLayout>
  );
};

export default DashboardPage;
