// client/src/pages/students/StudentEditPage.jsx
// /dashboard/students/:studentId/edit — change a student's details. The branch, the admission number and the status are NOT editable here: the
// branch and the number never change, and a status changes only through the lifecycle (with a confirmation that says what it does).

import React, { useEffect, useRef } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { DashboardLayout } from '../../layouts';
import { Button, PageTitle } from '../../components/ui';
import { Alert, useToast } from '../../components/feedback';
import { EmptyState, Skeleton } from '../../components/data-display';
import { StudentForm } from '../../components/students';
import { useStudent } from '../../hooks/useStudent';
import { studentPath } from '../../utils/studentPresentation';
import { recordNotice } from '../../utils/studentLifecycle';

const LINK = 'text-sm font-medium text-primary-700 hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 rounded';

export const StudentEditPage = () => {
  const { studentId } = useParams();
  const navigate = useNavigate();
  const toast = useToast();
  const { status, student, error, reload } = useStudent(studentId);
  const headingRef = useRef(null);

  const back = studentPath(studentId) || '/dashboard/students';

  useEffect(() => {
    if (status === 'ready') headingRef.current?.focus();
  }, [status, studentId]);

  let body;
  if (status === 'loading') {
    body = <div className="space-y-4" aria-busy="true" aria-label="Loading student"><Skeleton className="h-24 w-full rounded-xl" /><Skeleton className="h-64 w-full rounded-xl" /></div>;
  } else if (status === 'notFound') {
    body = (
      <EmptyState
        headingLevel={2}
        title="Student not found"
        description="It may not exist, or you may not have access to it."
        action={<Link to="/dashboard/students" className={LINK}>Back to students</Link>}
      />
    );
  } else if (status === 'forbidden') {
    body = (
      <EmptyState
        headingLevel={2}
        title="Students are not available for your role"
        description="You do not have access to student records."
        action={<Link to="/dashboard" className={LINK}>Go to my dashboard</Link>}
      />
    );
  } else if (status === 'error') {
    body = (
      <Alert variant="error" title="Could not load this student">
        <p>{error ? error.message : 'Something went wrong. Please try again.'}</p>
        <Button size="sm" variant="secondary" className="mt-2" onClick={reload}>Try again</Button>
      </Alert>
    );
  } else if (!student.permissions.update) {
    // The server's hint (a convenience): it refuses the save too. An archived record, a suspended or archived branch, or a role without the permission.
    const notice = recordNotice(student);
    body = (
      <EmptyState
        headingLevel={2}
        title="This student cannot be edited"
        description={notice && notice.variant ? notice.message : 'You do not have permission to edit this student.'}
        action={<Link to={back} className={LINK}>Back to the student</Link>}
      />
    );
  } else {
    body = (
      <StudentForm
        mode="edit"
        student={student}
        onCancel={() => navigate(back)}
        onSaved={(saved) => {
          toast.success('Changes saved.');
          navigate(studentPath(saved.id) || '/dashboard/students');
        }}
      />
    );
  }

  return (
    <DashboardLayout>
      <div className="mx-auto max-w-3xl">
        <nav aria-label="Breadcrumb" className="mb-3 text-sm text-slate-600">
          <Link to="/dashboard/students" className="hover:text-primary-700 hover:underline">Students</Link>
          <span aria-hidden="true"> / </span>
          {student ? <Link to={back} className="hover:text-primary-700 hover:underline">{student.fullName}</Link> : <span>Student</span>}
          <span aria-hidden="true"> / </span>
          <span aria-current="page">Edit</span>
        </nav>
        <PageTitle subtitle={student ? `${student.admissionNumber} · changes are saved to the student’s record.` : undefined}>
          <span ref={headingRef} tabIndex={-1} className="focus:outline-none">Edit student</span>
        </PageTitle>
        {body}
      </div>
    </DashboardLayout>
  );
};

export default StudentEditPage;
