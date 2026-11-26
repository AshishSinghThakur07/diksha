// client/src/pages/tutors/TutorDetailsPage.jsx
// /dashboard/teachers/:tutorId  (?tab=overview|professional|branches)

import React, { useEffect, useRef } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { DashboardLayout } from '../../layouts';
import { Button, Card, Tabs } from '../../components/ui';
import { tabId, tabPanelId } from '../../components/ui/Tabs';
import { Alert } from '../../components/feedback';
import { EmptyState, Skeleton, StatusBadge } from '../../components/data-display';
import { TutorLifecycleActions, TutorBranchAssociationsPanel, TutorExpertisePanel, TutorAccountLinkPanel } from '../../components/tutors';
import { useTutor } from '../../hooks/useTutor';

const PREFIX = 'tutor';
const EMPLOYMENT_LABELS = { full_time: 'Full-time', part_time: 'Part-time', contract: 'Contract', visiting: 'Visiting' };

const Field = ({ label, children }) => (
  <div>
    <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">{label}</dt>
    <dd className="mt-0.5 break-words text-sm text-slate-900">{children || <span className="text-slate-500">Not provided</span>}</dd>
  </div>
);

const fmtDate = (v) => (v ? new Date(v).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) : '');

const Overview = ({ tutor }) => (
  <div className="space-y-6">
    <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
      <Card>
        <Card.Header><h2 className="text-sm font-semibold text-slate-900">Contact</h2></Card.Header>
        <Card.Body>
          <dl className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field label="Phone">{tutor.phone}</Field>
            <Field label="Email">{tutor.email}</Field>
            {'alternatePhone' in tutor && <Field label="Alternate phone">{tutor.alternatePhone}</Field>}
            {'dateOfBirth' in tutor && <Field label="Date of birth">{fmtDate(tutor.dateOfBirth)}</Field>}
          </dl>
        </Card.Body>
      </Card>
      <Card>
        <Card.Header><h2 className="text-sm font-semibold text-slate-900">Professional</h2></Card.Header>
        <Card.Body>
          <dl className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field label="Qualification">{tutor.qualificationSummary}</Field>
            <Field label="Experience">{tutor.experienceYears !== null && tutor.experienceYears !== undefined ? `${tutor.experienceYears} years` : ''}</Field>
            <Field label="Specialization">{tutor.specialization}</Field>
          </dl>
        </Card.Body>
      </Card>
    </div>
    {tutor.bio && (
      <Card>
        <Card.Header><h2 className="text-sm font-semibold text-slate-900">Bio</h2></Card.Header>
        <Card.Body><p className="whitespace-pre-line break-words text-sm text-slate-700">{tutor.bio}</p></Card.Body>
      </Card>
    )}
    {'internalNotes' in tutor && tutor.internalNotes && (
      <Card>
        <Card.Header><h2 className="text-sm font-semibold text-slate-900">Internal notes</h2></Card.Header>
        <Card.Body><p className="whitespace-pre-line break-words text-sm text-slate-700">{tutor.internalNotes}</p></Card.Body>
      </Card>
    )}
  </div>
);

const Employment = ({ tutor }) => (
  <Card>
    <Card.Header><h2 className="text-sm font-semibold text-slate-900">Employment</h2></Card.Header>
    <Card.Body>
      <dl className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field label="Employment type">{tutor.employmentType ? EMPLOYMENT_LABELS[tutor.employmentType] : ''}</Field>
        <Field label="Joining date">{fmtDate(tutor.joiningDate)}</Field>
        <Field label="Employment end date">{fmtDate(tutor.employmentEndDate)}</Field>
      </dl>
    </Card.Body>
  </Card>
);

export const TutorDetailsPage = () => {
  const { tutorId } = useParams();
  const [params, setParams] = useSearchParams();
  const { status, tutor, error, reload, setTutor } = useTutor(tutorId);
  const headingRef = useRef(null);

  const tabs = [
    { id: 'overview', label: 'Overview' },
    { id: 'professional', label: 'Employment' },
    { id: 'branches', label: 'Branches' },
  ];
  const requested = params.get('tab') || 'overview';
  const tab = tabs.some((t) => t.id === requested) ? requested : 'overview';

  useEffect(() => { if (status === 'ready') headingRef.current?.focus(); }, [status, tutorId]);

  const onChanged = async (updated) => {
    if (updated) setTutor(updated);
    else await reload();
  };

  let body;
  if (status === 'loading') {
    body = <div className="space-y-4" aria-busy="true" aria-label="Loading tutor"><Skeleton className="h-24 w-full rounded-xl" /><Skeleton className="h-64 w-full rounded-xl" /></div>;
  } else if (status === 'notFound') {
    body = <EmptyState title="Tutor not found" description="It may not exist, or you may not have access to it." action={<Link to="/dashboard/teachers" className="text-sm font-medium text-primary-700 hover:underline">Back to teachers</Link>} />;
  } else if (status === 'error') {
    body = (
      <Alert variant="error" title="Could not load this tutor">
        <p>{error.message}</p>
        <Button size="sm" variant="secondary" className="mt-2" onClick={reload}>Try again</Button>
      </Alert>
    );
  } else {
    body = (
      <>
        <header className="mb-5 flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
          <div className="min-w-0">
            <h1 ref={headingRef} tabIndex={-1} className="break-words text-2xl font-bold tracking-tight text-slate-900 focus:outline-none sm:text-3xl">
              {tutor.fullName}
            </h1>
            <p className="mt-2 flex flex-wrap items-center gap-2 text-sm text-slate-500">
              <span className="font-mono">{tutor.tutorCode}</span>
              <StatusBadge status={tutor.status} />
            </p>
          </div>
          <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:justify-end">
            {tutor.permissions.update && (
              <Link to={`/dashboard/teachers/${tutor.id}/edit`} className="block"><Button variant="secondary" className="w-full sm:w-auto">Edit</Button></Link>
            )}
            <TutorLifecycleActions tutor={tutor} onChanged={onChanged} />
          </div>
        </header>

        {tutor.archived && <Alert variant="warning" className="mb-5" message="This tutor is archived and read-only." />}

        <Tabs tabs={tabs} value={tab} onChange={(id) => setParams(id === 'overview' ? {} : { tab: id }, { replace: true })} idPrefix={PREFIX} label="Tutor sections" />
        <div role="tabpanel" id={tabPanelId(PREFIX, tab)} aria-labelledby={tabId(PREFIX, tab)} tabIndex={0} className="pt-5 focus:outline-none">
          {tab === 'overview' && (
            <div className="space-y-6">
              <Overview tutor={tutor} />
              <TutorAccountLinkPanel tutor={tutor} onChanged={onChanged} />
              {tutor.permissions.update && <TutorExpertisePanel tutor={tutor} onChanged={onChanged} />}
            </div>
          )}
          {tab === 'professional' && <Employment tutor={tutor} />}
          {tab === 'branches' && <TutorBranchAssociationsPanel key={tutor.id} tutor={tutor} onChanged={onChanged} />}
        </div>
      </>
    );
  }

  return (
    <DashboardLayout>
      <div className="mx-auto max-w-5xl">
        <nav aria-label="Breadcrumb" className="mb-3 text-sm text-slate-500">
          <Link to="/dashboard/teachers" className="hover:text-primary-700 hover:underline">Teachers</Link>
          <span aria-hidden="true"> / </span>
          <span aria-current="page">{tutor ? tutor.fullName : 'Tutor'}</span>
        </nav>
        {body}
      </div>
    </DashboardLayout>
  );
};

export default TutorDetailsPage;
