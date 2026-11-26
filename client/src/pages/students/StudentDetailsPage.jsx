// client/src/pages/students/StudentDetailsPage.jsx
// /dashboard/students/:studentId — the profile of one student, with the actions the caller may take.
//
// The id in the URL is the only thing the page knows; the record comes from the server, which applies the caller's institute and branch scope — a
// student of another institute, or of a branch the caller cannot see, is simply "not found" (the same answer as one that does not exist). The record
// is held in memory only. Which buttons appear comes from the `permissions` the server attached to this record; the server re-checks every action.

import React, { useEffect, useRef } from 'react';
import { Link, useParams } from 'react-router-dom';
import { DashboardLayout } from '../../layouts';
import { Button } from '../../components/ui';
import { Alert } from '../../components/feedback';
import { EmptyState, Skeleton } from '../../components/data-display';
import { StudentLifecycleActions, StudentProfile, StudentStatusBadge, StudentGuardiansPanel, StudentAccountPanel } from '../../components/students';
import { useStudent } from '../../hooks/useStudent';
import { studentEditPath } from '../../utils/studentPresentation';
import { recordNotice } from '../../utils/studentLifecycle';

const LINK = 'text-sm font-medium text-primary-700 hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 rounded';

export const StudentDetailsPage = () => {
  const { studentId } = useParams();
  const { status, student, error, reload, setStudent } = useStudent(studentId);
  const headingRef = useRef(null);

  useEffect(() => {
    if (status === 'ready') headingRef.current?.focus();
  }, [status, studentId]);

  const onChanged = (updated) => {
    if (updated) setStudent(updated);
    else reload(); // the record moved under us — show the truth
    // The dialog gives focus back to the button that opened it; if that button is gone (the move removed it), land on the heading.
    requestAnimationFrame(() => {
      if (!document.activeElement || document.activeElement === document.body) headingRef.current?.focus();
    });
  };

  const editPath = student && student.permissions.update ? studentEditPath(student.id) : null;
  const notice = student ? recordNotice(student) : null;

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
  } else {
    body = (
      <>
        <header className="mb-5 flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
          <div className="min-w-0">
            <h1 ref={headingRef} tabIndex={-1} className="break-words text-2xl font-bold tracking-tight text-slate-900 focus:outline-none sm:text-3xl">
              {student.fullName}
            </h1>
            <p className="mt-2 flex flex-wrap items-center gap-2 text-sm text-slate-600">
              <span className="font-mono">{student.admissionNumber}</span>
              <StudentStatusBadge status={student.status} archived={student.archived} />
            </p>
          </div>
          <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:justify-end">
            {editPath && <Link to={editPath} className="block"><Button variant="secondary" className="min-h-[44px] w-full sm:w-auto">Edit</Button></Link>}
            <StudentLifecycleActions student={student} onChanged={onChanged} />
          </div>
        </header>

        {notice && <Alert variant={notice.variant} className="mb-5" message={notice.message} />}

        <StudentProfile student={student} />
        <StudentGuardiansPanel student={student} />
        <StudentAccountPanel student={student} />
      </>
    );
  }

  return (
    <DashboardLayout>
      <div className="mx-auto max-w-5xl">
        <nav aria-label="Breadcrumb" className="mb-3 text-sm text-slate-600">
          <Link to="/dashboard/students" className="hover:text-primary-700 hover:underline">Students</Link>
          <span aria-hidden="true"> / </span>
          <span aria-current="page">{student ? student.fullName : 'Student'}</span>
        </nav>
        {body}
      </div>
    </DashboardLayout>
  );
};

export default StudentDetailsPage;
