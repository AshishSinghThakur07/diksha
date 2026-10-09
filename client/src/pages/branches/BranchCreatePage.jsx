// client/src/pages/branches/BranchCreatePage.jsx
// /dashboard/branches/new

import React from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { DashboardLayout } from '../../layouts';
import { PageTitle } from '../../components/ui';
import { EmptyState } from '../../components/data-display';
import { useToast } from '../../components/feedback';
import { BranchForm } from '../../components/branches';
import { useBranches } from '../../context/BranchContext';

export const BranchCreatePage = () => {
  const navigate = useNavigate();
  const toast = useToast();
  const { can, status, reload } = useBranches();

  // UI convenience only: the server refuses creation for anyone without branch.create.
  const allowed = status !== 'ready' || can('branch.create');

  return (
    <DashboardLayout>
      <div className="mx-auto max-w-3xl">
        <nav aria-label="Breadcrumb" className="mb-3 text-sm text-slate-500">
          <Link to="/dashboard/branches" className="hover:text-primary-700 hover:underline">Branches</Link>
          <span aria-hidden="true"> / </span>
          <span aria-current="page">New branch</span>
        </nav>
        <PageTitle subtitle="Add a new location to your institute.">New branch</PageTitle>

        {allowed ? (
          <BranchForm
            mode="create"
            onCancel={() => navigate('/dashboard/branches')}
            onSaved={async (branch) => {
              toast.success(`${branch.name} created.`);
              await reload();
              navigate(`/dashboard/branches/${branch.id}`);
            }}
          />
        ) : (
          <EmptyState
            title="You can’t create branches"
            description="Only institute administrators can add branches."
            action={<Link to="/dashboard/branches" className="text-sm font-medium text-primary-700 hover:underline">Back to branches</Link>}
          />
        )}
      </div>
    </DashboardLayout>
  );
};

export default BranchCreatePage;
