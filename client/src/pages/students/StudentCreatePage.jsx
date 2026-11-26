// client/src/pages/students/StudentCreatePage.jsx
// /dashboard/students/new — admission. The server decides the admission number, the status and whether the plan has room.

import React from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { DashboardLayout } from '../../layouts';
import { PageTitle } from '../../components/ui';
import { EmptyState } from '../../components/data-display';
import { useToast } from '../../components/feedback';
import { StudentForm } from '../../components/students';
import { useBranches } from '../../context/BranchContext';
import { useSubscription } from '../../context/SubscriptionContext';
import { studentPath } from '../../utils/studentPresentation';

export const StudentCreatePage = () => {
  const navigate = useNavigate();
  const toast = useToast();
  const { can, status, branches } = useBranches();
  const plan = useSubscription();

  // UI convenience only: the server refuses admission for anyone without student.create.
  const allowed = status !== 'ready' || can('student.create');

  return (
    <DashboardLayout>
      <div className="mx-auto max-w-3xl">
        <nav aria-label="Breadcrumb" className="mb-3 text-sm text-slate-600">
          <Link to="/dashboard/students" className="hover:text-primary-700 hover:underline">Students</Link>
          <span aria-hidden="true"> / </span>
          <span aria-current="page">Add student</span>
        </nav>
        <PageTitle subtitle="Admit a student to one of your branches.">Add student</PageTitle>

        {allowed ? (
          <StudentForm
            mode="create"
            branches={branches}
            onCancel={() => navigate('/dashboard/students')}
            onSaved={async (student) => {
              toast.success(`${student.fullName} admitted — admission number ${student.admissionNumber}.`);
              await plan.reload(); // the plan usage changed
              navigate(studentPath(student.id) || '/dashboard/students'); // the new student's own page
            }}
          />
        ) : (
          <EmptyState
            headingLevel={2}
            title="You can’t admit students"
            description="Only institute and branch administrators can admit students."
            action={<Link to="/dashboard/students" className="text-sm font-medium text-primary-700 hover:underline">Back to students</Link>}
          />
        )}
      </div>
    </DashboardLayout>
  );
};

export default StudentCreatePage;
