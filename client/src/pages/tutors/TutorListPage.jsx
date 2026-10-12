// client/src/pages/tutors/TutorListPage.jsx
// /dashboard/teachers - searchable, filterable, sortable, paginated tutor list.
// Table on wide screens, cards on phones. Loading, empty, error and "no results" states are all explicit.

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { DashboardLayout } from '../../layouts';
import { Button, PageTitle } from '../../components/ui';
import { Select, SearchInput } from '../../components/forms';
import { Alert } from '../../components/feedback';
import {
  Badge, EmptyState, Skeleton, StatusBadge, Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from '../../components/data-display';
import { useBranches } from '../../context/BranchContext';
import { useSubscription } from '../../context/SubscriptionContext';
import { usageText } from '../../utils/subscriptionPresentation';
import { describeError, listTutors } from '../../services/tutorService';

const SORTS = [
  { value: 'name', label: 'Name (A–Z)' },
  { value: '-name', label: 'Name (Z–A)' },
  { value: 'tutorCode', label: 'Tutor code' },
  { value: '-createdAt', label: 'Newest first' },
  { value: 'createdAt', label: 'Oldest first' },
];
const STATUSES = ['active', 'inactive', 'suspended', 'archived'];
const EMPLOYMENT_LABELS = { full_time: 'Full-time', part_time: 'Part-time', contract: 'Contract', visiting: 'Visiting' };
const PAGE_SIZE = 10;

const NameCell = ({ t }) => (
  <div className="min-w-0">
    <Link to={`/dashboard/teachers/${t.id}`} className="font-medium text-primary-700 hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 rounded">
      {t.fullName}
    </Link>
    <p className="mt-0.5 text-xs text-slate-500">
      <span className="font-mono">{t.tutorCode}</span>
      {t.employmentType && <span className="ml-2">{EMPLOYMENT_LABELS[t.employmentType] || t.employmentType}</span>}
    </p>
  </div>
);

const BranchChips = ({ branches }) => {
  if (!branches || branches.length === 0) return <span className="text-slate-500">Unassigned</span>;
  return (
    <div className="flex flex-wrap gap-1">
      {branches.slice(0, 2).map((b) => <Badge key={b.id} size="sm">{b.name}</Badge>)}
      {branches.length > 2 && <Badge size="sm" variant="default">+{branches.length - 2}</Badge>}
    </div>
  );
};

export const TutorListPage = () => {
  const { can, branches: myBranches } = useBranches();
  const plan = useSubscription();
  const tutorLimit = plan.entitlement('tutors.max');
  const atLimit = can('tutor.create') && plan.isAtLimit('tutors.max');
  const overLimit = Boolean(tutorLimit && tutorLimit.limit !== null && tutorLimit.used !== null && tutorLimit.used > tutorLimit.limit);
  const [params, setParams] = useSearchParams();

  const search = params.get('search') || '';
  const statusParam = params.get('status') || '';
  const sortParam = params.get('sort') || 'name';
  const branchParam = params.get('branch') || '';
  const status = STATUSES.includes(statusParam) ? statusParam : '';
  const sort = SORTS.some((s) => s.value === sortParam) ? sortParam : 'name';
  const branch = myBranches.some((b) => b.id === branchParam) ? branchParam : '';
  const page = Math.min(10000, Math.max(1, parseInt(params.get('page'), 10) || 1));

  const [searchText, setSearchText] = useState(search);
  const [state, setState] = useState({ status: 'loading', data: null, error: null });
  const headingRef = useRef(null);

  const update = useCallback(
    (changes) => {
      const next = new URLSearchParams(params);
      Object.entries(changes).forEach(([k, v]) => (v ? next.set(k, v) : next.delete(k)));
      if (!('page' in changes)) next.delete('page');
      setParams(next, { replace: true });
    },
    [params, setParams]
  );

  useEffect(() => {
    if (searchText === search) return undefined;
    const timer = setTimeout(() => update({ search: searchText.trim() }), 300);
    return () => clearTimeout(timer);
  }, [searchText, search, update]);

  const load = useCallback(async () => {
    setState((s) => ({ ...s, status: s.data ? 'refreshing' : 'loading', error: null }));
    try {
      const data = await listTutors({ search, status, branch, sort, page, limit: PAGE_SIZE });
      setState({ status: 'ready', data, error: null });
    } catch (e) {
      setState({ status: 'error', data: null, error: describeError(e) });
    }
  }, [search, status, branch, sort, page]);

  useEffect(() => { load(); }, [load]);
  useEffect(() => { headingRef.current?.focus(); }, []);

  const filtering = Boolean(search || status || branch);
  const data = state.data;
  const tutors = data ? data.tutors : [];
  const pagination = data ? data.pagination : null;

  return (
    <DashboardLayout>
      <div className="mx-auto max-w-6xl">
        <PageTitle
          subtitle="The tutors of your institute."
          actions={can('tutor.create') ? <Link to="/dashboard/teachers/new"><Button>New tutor</Button></Link> : null}
        >
          <span ref={headingRef} tabIndex={-1} className="focus:outline-none">Teachers</span>
        </PageTitle>

        {tutorLimit && plan.active && can('tutor.create') && (
          <p className="-mt-3 mb-4 text-sm text-slate-600" role="status">
            {overLimit
              ? `Your institute has more tutors than your plan allows (${usageText(tutorLimit)}). Existing tutors keep working; adding more is paused. `
              : atLimit
                ? `You have used all the tutors your plan allows (${usageText(tutorLimit)}). `
                : `Plan usage: ${usageText(tutorLimit)}. `}
            {atLimit && plan.can('subscription.read') && (
              <> <Link to="/dashboard/subscription" className="font-medium text-primary-700 underline underline-offset-2 hover:no-underline">View your plan</Link></>
            )}
          </p>
        )}

        <form role="search" aria-label="Filter tutors" onSubmit={(e) => e.preventDefault()} className="mb-5 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-[1fr_10rem_10rem_12rem]">
          <SearchInput
            aria-label="Search tutors"
            placeholder="Search by name or tutor code"
            value={searchText}
            onChange={(e) => setSearchText(e.target.value)}
            onClear={() => { setSearchText(''); update({ search: '' }); }}
            maxLength={100}
          />
          <Select aria-label="Filter by status" placeholder="" value={status} onChange={(e) => update({ status: e.target.value })}>
            <option value="">All statuses</option>
            <option value="active">Active</option>
            <option value="inactive">Inactive</option>
            <option value="suspended">Suspended</option>
            <option value="archived">Archived</option>
          </Select>
          {myBranches.length > 1 && (
            <Select aria-label="Filter by branch" placeholder="" value={branch} onChange={(e) => update({ branch: e.target.value })}>
              <option value="">All branches</option>
              {myBranches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
            </Select>
          )}
          <Select aria-label="Sort by" placeholder="" value={sort} onChange={(e) => update({ sort: e.target.value === 'name' ? '' : e.target.value })}>
            {SORTS.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
          </Select>
        </form>

        {state.status === 'error' && (
          <Alert variant="error" title="Could not load tutors">
            <p>{state.error.message}</p>
            <Button size="sm" variant="secondary" className="mt-2" onClick={load}>Try again</Button>
          </Alert>
        )}

        {state.status === 'loading' && (
          <div className="space-y-3" aria-busy="true" aria-label="Loading tutors">
            {[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-16 w-full rounded-xl" />)}
          </div>
        )}

        {data && tutors.length === 0 && (
          <EmptyState
            title={filtering ? 'No tutors match your filters' : 'No tutors yet'}
            description={filtering ? 'Try a different search or clear the filters.' : can('tutor.create') ? 'Add your first tutor to get started.' : 'No tutors have been added to your branches yet.'}
            action={
              filtering
                ? <Button variant="secondary" onClick={() => { setSearchText(''); setParams({}, { replace: true }); }}>Clear filters</Button>
                : can('tutor.create') ? <Link to="/dashboard/teachers/new"><Button>New tutor</Button></Link> : null
            }
          />
        )}

        {data && tutors.length > 0 && (
          <div className={state.status === 'refreshing' ? 'opacity-60 transition-opacity' : ''} aria-busy={state.status === 'refreshing'}>
            <div className="hidden md:block">
              <Table aria-label="Tutors">
                <TableHeader>
                  <TableRow hover={false}>
                    <TableHead>Tutor</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>Specialization</TableHead>
                    <TableHead>Branches</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {tutors.map((t) => (
                    <TableRow key={t.id}>
                      <TableCell><NameCell t={t} /></TableCell>
                      <TableCell><StatusBadge status={t.status} /></TableCell>
                      <TableCell>{t.specialization || '—'}</TableCell>
                      <TableCell><BranchChips branches={t.branches} /></TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>

            <ul className="space-y-3 md:hidden" aria-label="Tutors">
              {tutors.map((t) => (
                <li key={t.id} className="rounded-xl border border-slate-200 bg-white p-4 shadow-card">
                  <div className="flex items-start justify-between gap-3">
                    <NameCell t={t} />
                    <StatusBadge status={t.status} className="shrink-0" />
                  </div>
                  <p className="mt-2 text-sm text-slate-600">{t.specialization || 'No specialization listed'}</p>
                  <div className="mt-2"><BranchChips branches={t.branches} /></div>
                </li>
              ))}
            </ul>

            {pagination && (
              <nav aria-label="Pagination" className="mt-4 flex flex-col items-center justify-between gap-3 sm:flex-row">
                <p className="text-sm text-slate-500" role="status">
                  Showing {(pagination.page - 1) * pagination.limit + 1}–{(pagination.page - 1) * pagination.limit + tutors.length} of {pagination.total}
                </p>
                <div className="flex gap-2">
                  <Button variant="secondary" size="sm" disabled={pagination.page <= 1} onClick={() => update({ page: String(pagination.page - 1) })}>Previous</Button>
                  <span className="self-center px-2 text-sm text-slate-600">Page {pagination.page} of {pagination.pages}</span>
                  <Button variant="secondary" size="sm" disabled={pagination.page >= pagination.pages} onClick={() => update({ page: String(pagination.page + 1) })}>Next</Button>
                </div>
              </nav>
            )}
          </div>
        )}
      </div>
    </DashboardLayout>
  );
};

export default TutorListPage;
