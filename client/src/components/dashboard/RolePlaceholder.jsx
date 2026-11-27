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

      {user?.role === 'student' && (
        <Card>
          <Card.Body className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-slate-900">DIKSHA Learning Hub</h2>
              <p className="text-xs text-slate-600">
                Open your study materials, browse by subject and chapter, or manage saved offline resources.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Link to="/dashboard/learn" className="rounded-lg bg-primary-600 px-3 py-2 text-xs font-semibold text-white hover:bg-primary-700">
                Open Learning Hub
              </Link>
              <Link to="/dashboard/learn/offline" className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50">
                Offline Library
              </Link>
              <Link to="/dashboard/assignments" className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50">
                Assignments
              </Link>
            </div>
          </Card.Body>
        </Card>
      )}
    </div>
  );
};

export default RolePlaceholder;
