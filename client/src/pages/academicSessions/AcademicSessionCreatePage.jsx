// client/src/pages/academicSessions/AcademicSessionCreatePage.jsx
// /dashboard/academic-sessions/new

import React from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { DashboardLayout } from '../../layouts';
import { PageTitle } from '../../components/ui';
import { EmptyState } from '../../components/data-display';
import { useToast } from '../../components/feedback';
import { AcademicSessionForm } from '../../components/academicSessions';
import { useAuth } from '../../context/AuthContext';

const OBJECT_ID = /^[a-f\d]{24}$/i;

export const AcademicSessionCreatePage = () => {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const toast = useToast();
  const { user } = useAuth();

  const rawBranch = params.get('branch');
  const branchId = OBJECT_ID.test(rawBranch || '') ? rawBranch : null;

  // UI convenience only: the server enforces session.create (INSTITUTE_ADMIN / owner only).
  const allowed = Boolean(user) && user.role === 'owner';

  return (
    <DashboardLayout>
      <div className="mx-auto max-w-3xl">
        <nav aria-label="Breadcrumb" className="mb-3 text-sm text-slate-500">
          <Link to="/dashboard/academic-sessions" className="hover:text-primary-700 hover:underline">Academic sessions</Link>
          <span aria-hidden="true"> / </span>
          <span aria-current="page">New session</span>
        </nav>
        <PageTitle subtitle="Define an academic year, term, or cohort cycle for your institute.">
          New academic session
        </PageTitle>

        {allowed ? (
          <AcademicSessionForm
            mode="create"
            branchId={branchId}
            onCancel={() => navigate('/dashboard/academic-sessions')}
            onSaved={(session) => {
              toast.success(`${session.name} created.`);
              navigate(`/dashboard/academic-sessions/${session.id}`);
            }}
          />
        ) : (
          <EmptyState
            title="You can’t create academic sessions"
            description="Only institute administrators can add academic sessions."
            action={(
              <Link to="/dashboard/academic-sessions" className="text-sm font-medium text-primary-700 hover:underline">
                Back to academic sessions
              </Link>
            )}
          />
        )}
      </div>
    </DashboardLayout>
  );
};

export default AcademicSessionCreatePage;
