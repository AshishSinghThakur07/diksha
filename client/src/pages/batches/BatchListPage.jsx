// client/src/pages/batches/BatchListPage.jsx
// /dashboard/batches - filterable, sortable, paginated batch list. Table on wide screens, cards on phones.

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { DashboardLayout } from '../../layouts';
import { Button, PageTitle } from '../../components/ui';
import { Select } from '../../components/forms';
import { Alert } from '../../components/feedback';
import { EmptyState, Skeleton, StatusBadge, Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '../../components/data-display';
import { useBranches } from '../../context/BranchContext';
import { describeError, listBatches } from '../../services/batchService';

const SORTS = [
  { value: '-createdAt', label: 'Newest first' },
  { value: 'createdAt', label: 'Oldest first' },
  { value: 'name', label: 'Name (A–Z)' },
  { value: '-name', label: 'Name (Z–A)' },
  { value: 'batchCode', label: 'Batch code' },
];
const STATUSES = ['active', 'archived'];
const PAGE_SIZE = 10;

const NameCell = ({ b }) => (
  <div className="min-w-0">
    <Link to={`/dashboard/batches/${b.id}`} className="font-medium text-primary-700 hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 rounded">
      {b.name}
    </Link>
    <p className="mt-0.5 text-xs text-slate-500">
      <span className="font-mono">{b.batchCode}</span>
      {b.branch && <span className="ml-2">{b.branch.name}</span>}
    </p>
  </div>
);

const seats = (b) => (b.capacity === null ? `${b.studentCount} enrolled` : `${b.studentCount} / ${b.capacity}`);

export const BatchListPage = () => {
  const { can } = useBranches();
  const [params, setParams] = useSearchParams();

  const statusParam = params.get('status') || '';
  const sortParam = params.get('sort') || '-createdAt';
  const status = STATUSES.includes(statusParam) ? statusParam : '';
  const sort = SORTS.some((s) => s.value === sortParam) ? sortParam : '-createdAt';
  const page = Math.min(10000, Math.max(1, parseInt(params.get('page'), 10) || 1));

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

  const load = useCallback(async () => {
    setState((s) => ({ ...s, status: s.data ? 'refreshing' : 'loading', error: null }));
    try {
      const data = await listBatches({ status, sort, page, limit: PAGE_SIZE });
      setState({ status: 'ready', data, error: null });
    } catch (e) {
      setState({ status: 'error', data: null, error: describeError(e) });
    }
  }, [status, sort, page]);

  useEffect(() => { load(); }, [load]);
  useEffect(() => { headingRef.current?.focus(); }, []);

  const data = state.data;
  const batches = data ? data.batches : [];
  const pagination = data ? data.pagination : null;
  const filtering = Boolean(status);

  return (
    <DashboardLayout>
      <div className="mx-auto max-w-6xl">
        <PageTitle
          subtitle="Groups of students and their assigned tutors."
          actions={can('batch.create') ? <Link to="/dashboard/batches/new"><Button>New batch</Button></Link> : null}
        >
          <span ref={headingRef} tabIndex={-1} className="focus:outline-none">Batches</span>
        </PageTitle>

        <form role="search" aria-label="Filter batches" onSubmit={(e) => e.preventDefault()} className="mb-5 grid grid-cols-1 gap-3 rounded-xl border border-line bg-surface p-3 shadow-card sm:grid-cols-2 lg:grid-cols-[12rem_12rem]">
          <Select aria-label="Filter by status" placeholder="" value={status} onChange={(e) => update({ status: e.target.value })}>
            <option value="">All statuses</option>
            <option value="active">Active</option>
            <option value="archived">Archived</option>
          </Select>
          <Select aria-label="Sort by" placeholder="" value={sort} onChange={(e) => update({ sort: e.target.value === '-createdAt' ? '' : e.target.value })}>
            {SORTS.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
          </Select>
        </form>

        {state.status === 'error' && (
          <Alert variant="error" title="Could not load batches">
            <p>{state.error.message}</p>
            <Button size="sm" variant="secondary" className="mt-2" onClick={load}>Try again</Button>
          </Alert>
        )}

        {state.status === 'loading' && (
          <div className="space-y-3" aria-busy="true" aria-label="Loading batches">
            {[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-16 w-full rounded-xl" />)}
          </div>
        )}

        {data && batches.length === 0 && (
          <EmptyState
            title={filtering ? 'No batches match your filters' : 'No batches yet'}
            description={filtering ? 'Try a different filter.' : can('batch.create') ? 'Create your first batch to get started.' : 'No batches have been created for your branch yet.'}
            action={
              filtering
                ? <Button variant="secondary" onClick={() => setParams({}, { replace: true })}>Clear filters</Button>
                : can('batch.create') ? <Link to="/dashboard/batches/new"><Button>New batch</Button></Link> : null
            }
          />
        )}

        {data && batches.length > 0 && (
          <div className={state.status === 'refreshing' ? 'opacity-60 transition-opacity' : ''} aria-busy={state.status === 'refreshing'}>
            <div className="hidden md:block">
              <Table aria-label="Batches">
                <TableHeader>
                  <TableRow hover={false}>
                    <TableHead>Batch</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>Students</TableHead>
                    <TableHead>Tutors</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {batches.map((b) => (
                    <TableRow key={b.id}>
                      <TableCell><NameCell b={b} /></TableCell>
                      <TableCell><StatusBadge status={b.status} /></TableCell>
                      <TableCell>{seats(b)}</TableCell>
                      <TableCell>{b.tutorCount}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>

            <ul className="space-y-3 md:hidden" aria-label="Batches">
              {batches.map((b) => (
                <li key={b.id} className="rounded-xl border border-slate-200 bg-white p-4 shadow-card">
                  <div className="flex items-start justify-between gap-3">
                    <NameCell b={b} />
                    <StatusBadge status={b.status} className="shrink-0" />
                  </div>
                  <p className="mt-2 text-sm text-slate-600">{seats(b)} students · {b.tutorCount} tutors</p>
                </li>
              ))}
            </ul>

            {pagination && (
              <nav aria-label="Pagination" className="mt-4 flex flex-col items-center justify-between gap-3 sm:flex-row">
                <p className="text-sm text-slate-500" role="status">
                  Showing {(pagination.page - 1) * pagination.limit + 1}–{(pagination.page - 1) * pagination.limit + batches.length} of {pagination.total}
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

export default BatchListPage;
