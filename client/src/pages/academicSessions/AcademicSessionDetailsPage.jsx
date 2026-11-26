// client/src/pages/academicSessions/AcademicSessionDetailsPage.jsx
// /dashboard/academic-sessions/:sessionId

import React, { useEffect, useRef } from 'react';
import { Link, useParams } from 'react-router-dom';
import { DashboardLayout } from '../../layouts';
import { Button, Card } from '../../components/ui';
import { Alert } from '../../components/feedback';
import { EmptyState, Skeleton } from '../../components/data-display';
import { AcademicSessionLifecycleActions, AcademicSessionStatusBadge } from '../../components/academicSessions';
import { useAcademicSession } from '../../hooks/useAcademicSession';
import { STATUS_NOTICE } from '../../utils/academicSessionLifecycle';
import { dateRange, formatDay } from '../../utils/academicSessionPresentation';

const Field = ({ label, children }) => (
  <div>
    <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">{label}</dt>
    <dd className="mt-0.5 break-words text-sm text-slate-900">
      {children || <span className="text-slate-500">Not provided</span>}
    </dd>
  </div>
);

export const AcademicSessionDetailsPage = () => {
  const { sessionId } = useParams();
  const { status, session, error, reload, setSession } = useAcademicSession(sessionId);
  const headingRef = useRef(null);

  useEffect(() => {
    if (status === 'ready') headingRef.current?.focus();
  }, [status, sessionId]);

  const onChanged = async (updated) => {
    if (updated) setSession(updated);
    else await reload();
  };

  let body;
  if (status === 'loading') {
    body = (
      <div className="space-y-4" aria-busy="true" aria-label="Loading academic session">
        <Skeleton className="h-24 w-full rounded-xl" />
        <Skeleton className="h-56 w-full rounded-xl" />
      </div>
    );
  } else if (status === 'notFound') {
    body = (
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
    body = (
      <Alert variant="error" title="Could not load this academic session">
        <p>{error ? error.message : 'Something went wrong. Please try again.'}</p>
        <Button size="sm" variant="secondary" className="mt-2" onClick={reload}>Try again</Button>
      </Alert>
    );
  } else {
    body = (
      <>
        <header className="mb-5 flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
          <div className="min-w-0">
            <h1
              ref={headingRef}
              tabIndex={-1}
              className="break-words text-2xl font-bold tracking-tight text-slate-900 focus:outline-none sm:text-3xl"
            >
              {session.name}
            </h1>
            <div className="mt-2 flex flex-wrap items-center gap-2 text-sm text-slate-500">
              <span className="font-mono">{session.sessionCode}</span>
              <AcademicSessionStatusBadge status={session.status} isCurrent={session.isCurrent} />
            </div>
          </div>
          <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:justify-end">
            {session.permissions?.update && (
              <Link to={`/dashboard/academic-sessions/${session.id}/edit`} className="block">
                <Button variant="secondary" className="w-full sm:w-auto">Edit</Button>
              </Link>
            )}
            <AcademicSessionLifecycleActions session={session} onChanged={onChanged} />
          </div>
        </header>

        {STATUS_NOTICE[session.status] && (
          <Alert variant="warning" className="mb-5" message={STATUS_NOTICE[session.status]} />
        )}

        <div className="space-y-6">
          <Card>
            <Card.Header><h2 className="text-sm font-semibold text-slate-900">Session details</h2></Card.Header>
            <Card.Body>
              <dl className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                <Field label="Schedule">{dateRange(session)}</Field>
                <Field label="Start date">{formatDay(session.startDate)}</Field>
                <Field label="End date">{formatDay(session.endDate)}</Field>
                <Field label="Scope">
                  {session.branch ? (
                    <Link to={`/dashboard/branches/${session.branch.id}`} className="text-primary-700 hover:underline">
                      {session.branch.name} ({session.branch.code})
                    </Link>
                  ) : 'Institute-wide'}
                </Field>
                <Field label="Current session">{session.isCurrent ? 'Yes (default for institute)' : 'No'}</Field>
                <Field label="Last updated">{formatDay(session.updatedAt)}</Field>
              </dl>
            </Card.Body>
          </Card>

          {session.description && (
            <Card>
              <Card.Header><h2 className="text-sm font-semibold text-slate-900">Description</h2></Card.Header>
              <Card.Body>
                <p className="whitespace-pre-line break-words text-sm text-slate-700">{session.description}</p>
              </Card.Body>
            </Card>
          )}
        </div>
      </>
    );
  }

  return (
    <DashboardLayout>
      <div className="mx-auto max-w-5xl">
        <nav aria-label="Breadcrumb" className="mb-3 text-sm text-slate-500">
          <Link to="/dashboard/academic-sessions" className="hover:text-primary-700 hover:underline">Academic sessions</Link>
          <span aria-hidden="true"> / </span>
          <span aria-current="page">{session ? session.name : 'Session'}</span>
        </nav>
        {body}
      </div>
    </DashboardLayout>
  );
};

export default AcademicSessionDetailsPage;
