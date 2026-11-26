// client/src/pages/batches/BatchCreatePage.jsx
// /dashboard/batches/new

import React from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { DashboardLayout } from '../../layouts';
import { PageTitle } from '../../components/ui';
import { EmptyState } from '../../components/data-display';
import { useToast } from '../../components/feedback';
import { BatchForm } from '../../components/batches';
import { useBranches } from '../../context/BranchContext';

export const BatchCreatePage = () => {
  const navigate = useNavigate();
  const toast = useToast();
  const { can, status } = useBranches();

  // UI convenience only: the server refuses creation for anyone without batch.create.
  const allowed = status !== 'ready' || can('batch.create');

  return (
    <DashboardLayout>
      <div className="mx-auto max-w-3xl">
        <nav aria-label="Breadcrumb" className="mb-3 text-sm text-slate-500">
          <Link to="/dashboard/batches" className="hover:text-primary-700 hover:underline">Batches</Link>
          <span aria-hidden="true"> / </span>
          <span aria-current="page">New batch</span>
        </nav>
        <PageTitle subtitle="Group students of one branch under tutors.">New batch</PageTitle>

        {allowed ? (
          <BatchForm
            mode="create"
            onCancel={() => navigate('/dashboard/batches')}
            onSaved={(batch) => {
              toast.success(`${batch.name} created.`);
              navigate(`/dashboard/batches/${batch.id}`);
            }}
          />
        ) : (
          <EmptyState
            title="You can’t create batches"
            description="Only institute and branch administrators can create batches."
            action={<Link to="/dashboard/batches" className="text-sm font-medium text-primary-700 hover:underline">Back to batches</Link>}
          />
        )}
      </div>
    </DashboardLayout>
  );
};

export default BatchCreatePage;
