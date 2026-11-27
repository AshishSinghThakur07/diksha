// client/src/pages/batches/BatchDetailsPage.jsx
// /dashboard/batches/:batchId  (?tab=overview|students|tutors)

import React, { useEffect, useRef, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { DashboardLayout } from '../../layouts';
import { Button, Card, Tabs } from '../../components/ui';
import { tabId, tabPanelId } from '../../components/ui/Tabs';
import { Alert, ConfirmationDialog, useToast } from '../../components/feedback';
import { EmptyState, Skeleton, StatusBadge } from '../../components/data-display';
import { BatchForm, BatchRosterPanel } from '../../components/batches';
import { useBatch } from '../../hooks/useBatch';
import { archiveBatch, describeError } from '../../services/batchService';

const PREFIX = 'batch';

const Field = ({ label, children }) => (
  <div>
    <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">{label}</dt>
    <dd className="mt-0.5 break-words text-sm text-slate-900">{children || <span className="text-slate-500">Not set</span>}</dd>
  </div>
);

const dated = (iso) => (iso ? new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) : null);

const Overview = ({ batch, onEdit }) => (
  <div className="space-y-6">
    <Card>
      <Card.Header className="flex items-center justify-between">
        <h2 className="text-sm font-semibold text-slate-900">Batch details</h2>
        {batch.permissions.update && <Button size="sm" variant="secondary" onClick={onEdit}>Edit</Button>}
      </Card.Header>
      <Card.Body>
        <dl className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label="Branch">{batch.branch ? batch.branch.name : null}</Field>
          <Field label="Capacity">{batch.capacity === null ? 'No limit' : `${batch.seatsUsed} / ${batch.capacity}`}</Field>
          <Field label="Start date">{dated(batch.startDate)}</Field>
          <Field label="End date">{dated(batch.endDate)}</Field>
        </dl>
        {batch.description && (
          <div className="mt-4">
            <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">Description</dt>
            <dd className="mt-1 whitespace-pre-line break-words text-sm text-slate-700">{batch.description}</dd>
          </div>
        )}
      </Card.Body>
    </Card>
  </div>
);

export const BatchDetailsPage = () => {
  const { batchId } = useParams();
  const [params, setParams] = useSearchParams();
  const { status, batch, error, reload, setBatch } = useBatch(batchId);
  const toast = useToast();
  const headingRef = useRef(null);
  const [editing, setEditing] = useState(false);
  const [confirmArchive, setConfirmArchive] = useState(false);
  const [archiving, setArchiving] = useState(false);
  const [archiveError, setArchiveError] = useState(null);

  const tabs = [
    { id: 'overview', label: 'Overview' },
    { id: 'students', label: 'Students' },
    { id: 'tutors', label: 'Tutors' },
  ];
  const requested = params.get('tab') || 'overview';
  const tab = tabs.some((t) => t.id === requested) ? requested : 'overview';

  useEffect(() => {
    if (status === 'ready') headingRef.current?.focus();
  }, [status, batchId]);

  const handleArchive = async () => {
    setArchiving(true);
    setArchiveError(null);
    try {
      const updated = await archiveBatch(batch.id);
      setBatch(updated);
      setConfirmArchive(false);
      toast.success('Batch archived.');
    } catch (e) {
      setArchiveError(describeError(e).message);
    } finally {
      setArchiving(false);
    }
  };

  let body;
  if (status === 'loading') {
    body = <div className="space-y-4" aria-busy="true" aria-label="Loading batch"><Skeleton className="h-24 w-full rounded-xl" /><Skeleton className="h-64 w-full rounded-xl" /></div>;
  } else if (status === 'notFound') {
    body = <EmptyState title="Batch not found" description="It may not exist, or you may not have access to it." action={<Link to="/dashboard/batches" className="text-sm font-medium text-primary-700 hover:underline">Back to batches</Link>} />;
  } else if (status === 'error') {
    body = (
      <Alert variant="error" title="Could not load this batch">
        <p>{error.message}</p>
        <Button size="sm" variant="secondary" className="mt-2" onClick={reload}>Try again</Button>
      </Alert>
    );
  } else if (editing) {
    body = (
      <>
        <PageHeading batch={batch} />
        <BatchForm
          mode="edit"
          batch={batch}
          onCancel={() => setEditing(false)}
          onSaved={(updated) => { setBatch(updated); setEditing(false); toast.success('Batch updated.'); }}
        />
      </>
    );
  } else {
    body = (
      <>
        <header className="mb-5 flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
          <div className="min-w-0">
            <h1 ref={headingRef} tabIndex={-1} className="break-words text-2xl font-bold tracking-tight text-slate-900 focus:outline-none sm:text-3xl">
              {batch.name}
            </h1>
            <p className="mt-2 flex flex-wrap items-center gap-2 text-sm text-slate-500">
              <span className="font-mono">{batch.batchCode}</span>
              <StatusBadge status={batch.status} />
            </p>
          </div>
          <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:justify-end">
            {!batch.archived && (
              <>
                <Link to="/dashboard/material">
                  <Button variant="secondary" className="w-full sm:w-auto">Study Materials</Button>
                </Link>
                <Link to="/dashboard/assignments">
                  <Button variant="secondary" className="w-full sm:w-auto">Assignments</Button>
                </Link>
                <Link to="/dashboard/communities">
                  <Button variant="secondary" className="w-full sm:w-auto">Batch Community</Button>
                </Link>
              </>
            )}
            {batch.permissions.archive && !batch.archived && (
              <Button variant="secondary" className="w-full sm:w-auto" onClick={() => setConfirmArchive(true)}>Archive</Button>
            )}
          </div>
        </header>

        {batch.archived && (
          <Alert variant="warning" className="mb-5" message="This batch is archived and read-only. Nothing about it can be changed, and no student or tutor can be added." />
        )}
        {archiveError && <Alert variant="error" className="mb-5" message={archiveError} onClose={() => setArchiveError(null)} />}

        <Tabs tabs={tabs} value={tab} onChange={(id) => setParams(id === 'overview' ? {} : { tab: id }, { replace: true })} idPrefix={PREFIX} label="Batch sections" />
        <div role="tabpanel" id={tabPanelId(PREFIX, tab)} aria-labelledby={tabId(PREFIX, tab)} tabIndex={0} className="pt-5 focus:outline-none">
          {tab === 'overview' && <Overview batch={batch} onEdit={() => setEditing(true)} />}
          {tab === 'students' && <BatchRosterPanel key={`${batch.id}-students`} batch={batch} kind="students" canManage={batch.permissions.manageStudents && !batch.archived} onChanged={setBatch} />}
          {tab === 'tutors' && <BatchRosterPanel key={`${batch.id}-tutors`} batch={batch} kind="tutors" canManage={batch.permissions.manageTutors && !batch.archived} onChanged={setBatch} />}
        </div>

        <ConfirmationDialog
          isOpen={confirmArchive}
          onClose={() => setConfirmArchive(false)}
          onConfirm={handleArchive}
          title="Archive this batch?"
          message="It will become read-only: no edits, and no students or tutors can be added. This cannot be undone from here."
          confirmText={archiving ? 'Archiving…' : 'Archive'}
          cancelText="Cancel"
          isDangerous
        />
      </>
    );
  }

  return (
    <DashboardLayout>
      <div className="mx-auto max-w-5xl">
        <nav aria-label="Breadcrumb" className="mb-3 text-sm text-slate-500">
          <Link to="/dashboard/batches" className="hover:text-primary-700 hover:underline">Batches</Link>
          <span aria-hidden="true"> / </span>
          <span aria-current="page">{batch ? batch.name : 'Batch'}</span>
        </nav>
        {body}
      </div>
    </DashboardLayout>
  );
};

const PageHeading = ({ batch }) => (
  <h1 className="mb-5 break-words text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">Edit {batch.name}</h1>
);

export default BatchDetailsPage;
