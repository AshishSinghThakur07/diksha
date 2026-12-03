// client/src/pages/students/StudentCreatePage.jsx
// /dashboard/students/new — admission. The server decides the admission number, the status and whether the plan has room.

import React from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { DashboardLayout } from '../../layouts';
import { Button, PageTitle } from '../../components/ui';
import { EmptyState } from '../../components/data-display';
import { useToast } from '../../components/feedback';
import { StudentForm } from '../../components/students';
import { useBranches } from '../../context/BranchContext';
import { useSubscription } from '../../context/SubscriptionContext';
import { studentPath } from '../../utils/studentPresentation';

export const StudentCreatePage = () => {
  const navigate = useNavigate();
  const toast = useToast();
  const { can, status, role, branches, reload } = useBranches();
  const plan = useSubscription();

  // Context already scopes the branches. Match the server's admission status gate.
  const eligibleBranches = branches.filter((branch) => branch.status === 'active' ||
    (role === 'INSTITUTE_ADMIN' && branch.status === 'suspended'));
  const loading = status === 'idle' || status === 'loading';

  return (
    <DashboardLayout>
      <div className="mx-auto max-w-3xl">
        <nav aria-label="Breadcrumb" className="mb-3 text-sm text-slate-600">
          <Link to="/dashboard/students" className="hover:text-primary-700 hover:underline">Students</Link>
          <span aria-hidden="true"> / </span>
          <span aria-current="page">Add student</span>
        </nav>
        <PageTitle subtitle="Admit a student to one of your branches.">Add student</PageTitle>

        {loading ? (
          <p role="status" className="text-sm text-slate-600">Loading branches…</p>
        ) : status === 'error' ? (
          <EmptyState
            headingLevel={2}
            title="Could not load branches"
            description="Retry to load the branches available to you."
            action={<Button onClick={reload}>Retry</Button>}
          />
        ) : !can('student.create') ? (
          <EmptyState
            headingLevel={2}
            title="You can’t admit students"
            description="Only institute and branch administrators can admit students."
            action={<Link to="/dashboard/students" className="text-sm font-medium text-primary-700 hover:underline">Back to students</Link>}
          />
        ) : eligibleBranches.length === 0 ? (
          <EmptyState
            headingLevel={2}
            title="No branches available for admission"
            description={can('branch.create')
              ? 'Create or reactivate a branch before admitting a student. If your plan does not allow a branch yet, check your subscription.'
              : 'Ask your institute owner to give you access to an active branch.'}
            action={can('branch.create') && (
              <div className="flex flex-wrap justify-center gap-4 text-sm font-medium text-primary-700">
                <Link to="/dashboard/branches" className="focus-ring hover:underline">Manage branches</Link>
                {can('subscription.read') && <Link to="/dashboard/subscription" className="focus-ring hover:underline">View subscription</Link>}
              </div>
            )}
          />
        ) : (
          <StudentForm
            mode="create"
            branches={eligibleBranches}
            onCancel={() => navigate('/dashboard/students')}
            onSaved={async (student) => {
              toast.success(`${student.fullName} admitted — admission number ${student.admissionNumber}.`);
              await plan.reload(); // the plan usage changed
              navigate(studentPath(student.id) || '/dashboard/students'); // the new student's own page
            }}
          />
        )}
      </div>
    </DashboardLayout>
  );
};

export default StudentCreatePage;
