// client/src/components/dashboard/RolePlaceholder.jsx
// What roles WITHOUT an administrator dashboard (tutor, student, parent) see at /dashboard. It is the application's previous dashboard
// home, kept as it was: a greeting, the caller's current branch (from the branch context — their own branches only) and an honest
// "coming soon" for the portal that arrives with their module. No institute-wide data, no invented figures.

import React from 'react';
import { Link } from 'react-router-dom';
import { Card } from '../ui';
import { StatusBadge, Skeleton } from '../data-display';
import { BranchDashboardFoundation } from '../branches';
import { useAuth } from '../../context/AuthContext';
import { useBranches } from '../../context/BranchContext';
import DashboardHeader from './DashboardHeader';
import { branchPath } from '../../utils/dashboardPresentation';

export const RolePlaceholder = () => {
  const { user } = useAuth();
  const { activeBranch, branches, status, can } = useBranches();
  const firstName = user?.fullName?.split(' ')[0];

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <DashboardHeader title={`Welcome${firstName ? `, ${firstName}` : ''}`} subtitle="Your own portal arrives with its module." />

      <Card>
        <Card.Body>
          <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-500">Current branch</h2>
          {status === 'loading' ? (
            <Skeleton className="mt-3 h-6 w-48" />
          ) : activeBranch ? (
            <div className="mt-2 flex flex-wrap items-center gap-3">
              <p className="text-lg font-semibold text-slate-900">{activeBranch.name}</p>
              <StatusBadge status={activeBranch.status} />
              {branchPath(activeBranch.id) && (
                <Link to={branchPath(activeBranch.id)} className="text-sm font-medium text-primary-700 hover:underline">
                  View branch
                </Link>
              )}
            </div>
          ) : (
            <p className="mt-2 text-sm text-slate-600">
              {branches.length > 0
                ? 'Showing all branches. Pick one from the switcher in the header to focus on it.'
                : can('branch.create')
                  ? 'You have no branches yet.'
                  : 'You have not been added to a branch yet. Ask your institute administrator.'}
            </p>
          )}
        </Card.Body>
      </Card>

      {activeBranch && <BranchDashboardFoundation branch={activeBranch} />}
    </div>
  );
};

export default RolePlaceholder;
