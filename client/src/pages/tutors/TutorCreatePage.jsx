// client/src/pages/tutors/TutorCreatePage.jsx
// /dashboard/teachers/new

import React from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { DashboardLayout } from '../../layouts';
import { PageTitle } from '../../components/ui';
import { EmptyState } from '../../components/data-display';
import { useToast } from '../../components/feedback';
import { TutorForm } from '../../components/tutors';
import { useBranches } from '../../context/BranchContext';

export const TutorCreatePage = () => {
  const navigate = useNavigate();
  const toast = useToast();
  const { can, status } = useBranches();

  // UI convenience only: the server refuses creation for anyone without tutor.create.
  const allowed = status !== 'ready' || can('tutor.create');

  return (
    <DashboardLayout>
      <div className="mx-auto max-w-3xl">
        <nav aria-label="Breadcrumb" className="mb-3 text-sm text-slate-500">
          <Link to="/dashboard/teachers" className="hover:text-primary-700 hover:underline">Teachers</Link>
          <span aria-hidden="true"> / </span>
          <span aria-current="page">New tutor</span>
        </nav>
        <PageTitle subtitle="Add a new tutor to your institute.">New tutor</PageTitle>

        {allowed ? (
          <TutorForm
            mode="create"
            onCancel={() => navigate('/dashboard/teachers')}
            onSaved={async (tutor) => {
              toast.success(`${tutor.fullName} created.`);
              navigate(`/dashboard/teachers/${tutor.id}`);
            }}
          />
        ) : (
          <EmptyState
            title="You can’t create tutors"
            description="Only institute and branch administrators can add tutors."
            action={<Link to="/dashboard/teachers" className="text-sm font-medium text-primary-700 hover:underline">Back to teachers</Link>}
          />
        )}
      </div>
    </DashboardLayout>
  );
};

export default TutorCreatePage;
