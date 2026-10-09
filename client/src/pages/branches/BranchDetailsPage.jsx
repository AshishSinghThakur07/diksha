// client/src/pages/branches/BranchDetailsPage.jsx
// /dashboard/branches/:branchId  (?tab=overview|settings|members)

import React, { useEffect, useRef } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { DashboardLayout } from '../../layouts';
import { Button, Card, Tabs } from '../../components/ui';
import { tabId, tabPanelId } from '../../components/ui/Tabs';
import { Alert } from '../../components/feedback';
import { Badge, EmptyState, Skeleton, StatusBadge } from '../../components/data-display';
import {
  BranchDashboardFoundation, BranchLifecycleActions, BranchMembersPanel, BranchSettingsPanel,
} from '../../components/branches';
import { useBranch } from '../../hooks/useBranch';
import { useBranches } from '../../context/BranchContext';
import { STATUS_NOTICE } from '../../utils/branchLifecycle';

const PREFIX = 'branch';

const Field = ({ label, children }) => (
  <div>
    <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">{label}</dt>
    <dd className="mt-0.5 break-words text-sm text-slate-900">{children || <span className="text-slate-500">Not provided</span>}</dd>
  </div>
);

const Overview = ({ branch }) => {
  const a = branch.address;
  const address = [a.line1, a.line2, [a.city, a.pincode].filter(Boolean).join(' '), a.state, a.country].filter(Boolean).join(', ');
  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <Card>
          <Card.Header><h2 className="text-sm font-semibold text-slate-900">Contact</h2></Card.Header>
          <Card.Body>
            <dl className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Field label="Phone">{branch.phone}</Field>
              <Field label="Email">{branch.email}</Field>
              <Field label="Contact person">{branch.contactPerson.name}</Field>
              <Field label="Contact person phone">{branch.contactPerson.phone}</Field>
            </dl>
          </Card.Body>
        </Card>
        <Card>
          <Card.Header><h2 className="text-sm font-semibold text-slate-900">Address</h2></Card.Header>
          <Card.Body>
            <dl className="grid grid-cols-1 gap-4">
              <Field label="Address">{address}</Field>
            </dl>
          </Card.Body>
        </Card>
      </div>
      {branch.description && (
        <Card>
          <Card.Header><h2 className="text-sm font-semibold text-slate-900">About</h2></Card.Header>
          <Card.Body><p className="whitespace-pre-line break-words text-sm text-slate-700">{branch.description}</p></Card.Body>
        </Card>
      )}
      <BranchDashboardFoundation branch={branch} />
    </div>
  );
};

export const BranchDetailsPage = () => {
  const { branchId } = useParams();
  const [params, setParams] = useSearchParams();
  const { reload: reloadContext } = useBranches();
  const { status, branch, error, reload, setBranch } = useBranch(branchId);
  const headingRef = useRef(null);

  const canSeeMembers = Boolean(branch && branch.permissions.includes('branch.read_members'));
  const tabs = [
    { id: 'overview', label: 'Overview' },
    { id: 'settings', label: 'Settings' },
    ...(canSeeMembers ? [{ id: 'members', label: 'Members' }] : []),
  ];
  const requested = params.get('tab') || 'overview';
  const tab = tabs.some((t) => t.id === requested) ? requested : 'overview';

  useEffect(() => {
    if (status === 'ready') headingRef.current?.focus();
  }, [status, branchId]);

  const onChanged = async (updated) => {
    if (updated) setBranch(updated);
    else await reload(); // the branch moved under us - show the truth
    reloadContext(); // keep the switcher and counts in sync
  };

  let body;
  if (status === 'loading') {
    body = <div className="space-y-4" aria-busy="true" aria-label="Loading branch"><Skeleton className="h-24 w-full rounded-xl" /><Skeleton className="h-64 w-full rounded-xl" /></div>;
  } else if (status === 'notFound') {
    body = <EmptyState title="Branch not found" description="It may not exist, or you may not have access to it." action={<Link to="/dashboard/branches" className="text-sm font-medium text-primary-700 hover:underline">Back to branches</Link>} />;
  } else if (status === 'error') {
    body = (
      <Alert variant="error" title="Could not load this branch">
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
              {branch.name}
            </h1>
            <p className="mt-2 flex flex-wrap items-center gap-2 text-sm text-slate-500">
              <span className="font-mono">{branch.code}</span>
              <StatusBadge status={branch.status} />
              {branch.isHeadOffice && <Badge variant="primary">Head office</Badge>}
            </p>
          </div>
          <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:justify-end">
            {branch.permissions.includes('branch.update') && (
              <Link to={`/dashboard/branches/${branch.id}/edit`} className="block"><Button variant="secondary" className="w-full sm:w-auto">Edit</Button></Link>
            )}
            <BranchLifecycleActions branch={branch} onChanged={onChanged} />
          </div>
        </header>

        {STATUS_NOTICE[branch.status] && (
          <Alert variant="warning" className="mb-5" message={STATUS_NOTICE[branch.status]} />
        )}

        <Tabs
          tabs={tabs}
          value={tab}
          onChange={(id) => setParams(id === 'overview' ? {} : { tab: id }, { replace: true })}
          idPrefix={PREFIX}
          label="Branch sections"
        />
        <div
          role="tabpanel"
          id={tabPanelId(PREFIX, tab)}
          aria-labelledby={tabId(PREFIX, tab)}
          tabIndex={0}
          className="pt-5 focus:outline-none"
        >
          {tab === 'overview' && <Overview branch={branch} />}
          {tab === 'settings' && <BranchSettingsPanel key={branch.id} branch={branch} />}
          {tab === 'members' && canSeeMembers && <BranchMembersPanel key={branch.id} branch={branch} />}
        </div>
      </>
    );
  }

  return (
    <DashboardLayout>
      <div className="mx-auto max-w-5xl">
        <nav aria-label="Breadcrumb" className="mb-3 text-sm text-slate-500">
          <Link to="/dashboard/branches" className="hover:text-primary-700 hover:underline">Branches</Link>
          <span aria-hidden="true"> / </span>
          <span aria-current="page">{branch ? branch.name : 'Branch'}</span>
        </nav>
        {body}
      </div>
    </DashboardLayout>
  );
};

export default BranchDetailsPage;
