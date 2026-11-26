// client/src/pages/academicSessions/AcademicSessionEditPage.jsx
// /dashboard/academic-sessions/:sessionId/edit

import React from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { DashboardLayout } from '../../layouts';
import { Button, PageTitle } from '../../components/ui';
import { Alert, useToast } from '../../components/feedback';
import { EmptyState, Skeleton } from '../../components/data-display';
import { AcademicSessionForm } from '../../components/academicSessions';
import { useAcademicSession } from '../../hooks/useAcademicSession';
import { STATUS_NOTICE } from '../../utils/academicSessionLifecycle';

export const AcademicSessionEditPage = () => {
  const { sessionId } = useParams();
  const navigate = useNavigate();
  const toast = useToast();
  const { status, session, error, reload } = useAcademicSession(sessionId);

  const back = `/dashboard/academic-sessions/${sessionId}`;

  let content;
  if (status === 'loading') {
    content = (
      <div className="space-y-4" aria-busy="true" aria-label="Loading academic session">
        {[0, 1, 2].map((i) => <Skeleton key={i} className="h-32 w-full rounded-xl" />)}
      </div>
    );
  } else if (status === 'notFound') {
    content = (
      <EmptyState
        title="Academic session not found"
        description="It may not exist, or you may not have access to it."
        action={(
          <Link to="/dashboard/academic-sessions" className="text-sm font-medium text-primary-700 hover:underline">
            Back to academic sessions
          </Link>
        )}
      />
    );
  } else if (status === 'error') {
    content = (
      <Alert variant="error" title="Could not load this academic session">
        <p>{error ? error.message : 'Something went wrong. Please try again.'}</p>
        <Button size="sm" variant="secondary" className="mt-2" onClick={reload}>Try again</Button>
      </Alert>
    );
  } else if (!session.permissions?.update) {
    content = (
      <EmptyState
        title="This session can’t be edited"
        description={STATUS_NOTICE[session.status] || 'You don’t have permission to edit this academic session.'}
        action={<Link to={back} className="text-sm font-medium text-primary-700 hover:underline">Back to session</Link>}
      />
    );
  } else {
    content = (
      <AcademicSessionForm
        mode="edit"
        session={session}
        onCancel={() => navigate(back)}
        onSaved={(saved) => {
          toast.success('Academic session updated.');
          navigate(`/dashboard/academic-sessions/${saved.id}`);
        }}
      />
    );
  }

  return (
    <DashboardLayout>
      <div className="mx-auto max-w-3xl">
        <nav aria-label="Breadcrumb" className="mb-3 text-sm text-slate-500">
          <Link to="/dashboard/academic-sessions" className="hover:text-primary-700 hover:underline">Academic sessions</Link>
          <span aria-hidden="true"> / </span>
          {session ? <Link to={back} className="hover:text-primary-700 hover:underline">{session.name}</Link> : <span>Session</span>}
          <span aria-hidden="true"> / </span>
          <span aria-current="page">Edit</span>
        </nav>
        <PageTitle subtitle={session ? `${session.name} (${session.sessionCode})` : undefined}>
          Edit academic session
        </PageTitle>
        {content}
      </div>
    </DashboardLayout>
  );
};

export default AcademicSessionEditPage;
