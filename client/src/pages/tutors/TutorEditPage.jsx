// client/src/pages/tutors/TutorEditPage.jsx
// /dashboard/teachers/:tutorId/edit

import React from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { DashboardLayout } from '../../layouts';
import { Button, PageTitle } from '../../components/ui';
import { Alert, useToast } from '../../components/feedback';
import { EmptyState, Skeleton } from '../../components/data-display';
import { TutorForm } from '../../components/tutors';
import { useTutor } from '../../hooks/useTutor';

export const TutorEditPage = () => {
  const { tutorId } = useParams();
  const navigate = useNavigate();
  const toast = useToast();
  const { status, tutor, error, reload } = useTutor(tutorId);

  const back = `/dashboard/teachers/${tutorId}`;

  let content;
  if (status === 'loading') {
    content = <div className="space-y-4" aria-busy="true" aria-label="Loading tutor">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-32 w-full rounded-xl" />)}</div>;
  } else if (status === 'notFound') {
    content = <EmptyState title="Tutor not found" description="It may not exist, or you may not have access to it." action={<Link to="/dashboard/teachers" className="text-sm font-medium text-primary-700 hover:underline">Back to teachers</Link>} />;
  } else if (status === 'error') {
    content = (
      <Alert variant="error" title="Could not load this tutor">
        <p>{error.message}</p>
        <Button size="sm" variant="secondary" className="mt-2" onClick={reload}>Try again</Button>
      </Alert>
    );
  } else if (!tutor.permissions.update) {
    content = (
      <EmptyState
        title="This tutor can’t be edited"
        description={tutor.archived ? 'This tutor is archived and read-only.' : 'You don’t have permission to edit this tutor.'}
        action={<Link to={back} className="text-sm font-medium text-primary-700 hover:underline">Back to tutor</Link>}
      />
    );
  } else {
    content = (
      <TutorForm
        mode="edit"
        tutor={tutor}
        onCancel={() => navigate(back)}
        onSaved={async () => {
          toast.success('Tutor updated.');
          navigate(back);
        }}
      />
    );
  }

  return (
    <DashboardLayout>
      <div className="mx-auto max-w-3xl">
        <nav aria-label="Breadcrumb" className="mb-3 text-sm text-slate-500">
          <Link to="/dashboard/teachers" className="hover:text-primary-700 hover:underline">Teachers</Link>
          <span aria-hidden="true"> / </span>
          {tutor ? <Link to={back} className="hover:text-primary-700 hover:underline">{tutor.fullName}</Link> : <span>Tutor</span>}
          <span aria-hidden="true"> / </span>
          <span aria-current="page">Edit</span>
        </nav>
        <PageTitle subtitle={tutor ? tutor.tutorCode : undefined}>Edit tutor</PageTitle>
        {content}
      </div>
    </DashboardLayout>
  );
};

export default TutorEditPage;
