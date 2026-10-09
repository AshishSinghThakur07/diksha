// client/src/pages/branches/BranchEditPage.jsx
// /dashboard/branches/:branchId/edit

import React from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { DashboardLayout } from '../../layouts';
import { Button, PageTitle } from '../../components/ui';
import { Alert, useToast } from '../../components/feedback';
import { EmptyState, Skeleton } from '../../components/data-display';
import { BranchForm } from '../../components/branches';
import { useBranch } from '../../hooks/useBranch';
import { useBranches } from '../../context/BranchContext';
import { STATUS_NOTICE } from '../../utils/branchLifecycle';

export const BranchEditPage = () => {
  const { branchId } = useParams();
  const navigate = useNavigate();
  const toast = useToast();
  const { reload } = useBranches();
  const { status, branch, error, reload: reloadBranch } = useBranch(branchId);

  const back = `/dashboard/branches/${branchId}`;

  let content;
  if (status === 'loading') {
    content = <div className="space-y-4" aria-busy="true" aria-label="Loading branch">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-32 w-full rounded-xl" />)}</div>;
  } else if (status === 'notFound') {
    content = <EmptyState title="Branch not found" description="It may not exist, or you may not have access to it." action={<Link to="/dashboard/branches" className="text-sm font-medium text-primary-700 hover:underline">Back to branches</Link>} />;
  } else if (status === 'error') {
    content = (
      <Alert variant="error" title="Could not load this branch">
        <p>{error.message}</p>
        <Button size="sm" variant="secondary" className="mt-2" onClick={reloadBranch}>Try again</Button>
      </Alert>
    );
  } else if (!branch.permissions.includes('branch.update')) {
    // The server enforces this too; the page just explains instead of offering a form that would fail.
    content = (
      <EmptyState
        title="This branch can’t be edited"
        description={STATUS_NOTICE[branch.status] || 'You don’t have permission to edit this branch.'}
        action={<Link to={back} className="text-sm font-medium text-primary-700 hover:underline">Back to branch</Link>}
      />
    );
  } else {
    content = (
      <BranchForm
        mode="edit"
        branch={branch}
        onCancel={() => navigate(back)}
        onSaved={async (saved) => {
          toast.success('Branch updated.');
          await reload();
          navigate(`/dashboard/branches/${saved.id}`);
        }}
      />
    );
  }

  return (
    <DashboardLayout>
      <div className="mx-auto max-w-3xl">
        <nav aria-label="Breadcrumb" className="mb-3 text-sm text-slate-500">
          <Link to="/dashboard/branches" className="hover:text-primary-700 hover:underline">Branches</Link>
          <span aria-hidden="true"> / </span>
          {branch ? <Link to={back} className="hover:text-primary-700 hover:underline">{branch.name}</Link> : <span>Branch</span>}
          <span aria-hidden="true"> / </span>
          <span aria-current="page">Edit</span>
        </nav>
        <PageTitle subtitle={branch ? `${branch.name} (${branch.code})` : undefined}>Edit branch</PageTitle>
        {content}
      </div>
    </DashboardLayout>
  );
};

export default BranchEditPage;
