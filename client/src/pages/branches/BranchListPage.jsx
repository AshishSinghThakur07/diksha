// client/src/pages/branches/BranchListPage.jsx
// /dashboard/branches - searchable, filterable, sortable, paginated branch list.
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
import { describeError, listBranches } from '../../services/branchService';

const SORTS = [
  { value: 'name', label: 'Name (A–Z)' },
  { value: '-name', label: 'Name (Z–A)' },
  { value: 'code', label: 'Code' },
  { value: '-createdAt', label: 'Newest first' },
  { value: 'createdAt', label: 'Oldest first' },
  { value: 'status', label: 'Status' },
];
const STATUSES = ['active', 'suspended', 'archived'];
const PAGE_SIZE = 10;

const place = (b) => [b.address.city, b.address.state].filter(Boolean).join(', ') || '—';
const updated = (b) => new Date(b.updatedAt).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });

const NameCell = ({ b }) => (
  <div className="min-w-0">
    <Link to={`/dashboard/branches/${b.id}`} className="font-medium text-primary-700 hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 rounded">
      {b.name}
    </Link>
    <p className="mt-0.5 text-xs text-slate-500">
      <span className="font-mono">{b.code}</span>
      {b.isHeadOffice && <Badge size="sm" variant="primary" className="ml-2">Head office</Badge>}
    </p>
  </div>
);

export const BranchListPage = () => {
  const { can } = useBranches();
  const plan = useSubscription();
  const branchLimit = plan.entitlement('branches.max');
  const atLimit = can('branch.create') && plan.isAtLimit('branches.max');
  const overLimit = Boolean(branchLimit && branchLimit.limit !== null && branchLimit.used !== null && branchLimit.used > branchLimit.limit);
  const [params, setParams] = useSearchParams();

  const search = params.get('search') || '';
  // URL parameters are untrusted input too: anything unexpected falls back to the default instead of erroring
  const statusParam = params.get('status') || '';
  const sortParam = params.get('sort') || 'name';
  const status = STATUSES.includes(statusParam) ? statusParam : '';
  const sort = SORTS.some((s) => s.value === sortParam) ? sortParam : 'name';
  const page = Math.min(10000, Math.max(1, parseInt(params.get('page'), 10) || 1));

  const [searchText, setSearchText] = useState(search);
  const [state, setState] = useState({ status: 'loading', data: null, error: null });
  const headingRef = useRef(null);

  const update = useCallback(
    (changes) => {
      const next = new URLSearchParams(params);
      Object.entries(changes).forEach(([k, v]) => (v ? next.set(k, v) : next.delete(k)));
      if (!('page' in changes)) next.delete('page'); // any filter change goes back to page 1
      setParams(next, { replace: true });
    },
    [params, setParams]
  );

  // Debounce typing into the URL
  useEffect(() => {
    if (searchText === search) return undefined;
    const timer = setTimeout(() => update({ search: searchText.trim() }), 300);
    return () => clearTimeout(timer);
  }, [searchText, search, update]);

  const load = useCallback(async () => {
    setState((s) => ({ ...s, status: s.data ? 'refreshing' : 'loading', error: null }));
    try {
      const data = await listBranches({ search, status, sort, page, limit: PAGE_SIZE });
      setState({ status: 'ready', data, error: null });
    } catch (e) {
      setState({ status: 'error', data: null, error: describeError(e) });
    }
  }, [search, status, sort, page]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    headingRef.current?.focus();
  }, []);

  const filtering = Boolean(search || status);
  const data = state.data;
  const branches = data ? data.branches : [];
  const pagination = data ? data.pagination : null;

  return (
    <DashboardLayout>
      <div className="mx-auto max-w-6xl">
        <PageTitle
          subtitle="The locations of your institute."
          actions={can('branch.create') ? <Link to="/dashboard/branches/new"><Button>New branch</Button></Link> : null}
        >
          <span ref={headingRef} tabIndex={-1} className="focus:outline-none">Branches</span>
        </PageTitle>

        {branchLimit && plan.active && can('branch.create') && (
          <p className="-mt-3 mb-4 text-sm text-slate-600" role="status">
            {overLimit
              ? `Your institute has more branches than your plan allows (${usageText(branchLimit)}). Existing branches keep working; adding more is paused. `
              : atLimit
                ? `You have used all the branches your plan allows (${usageText(branchLimit)}). `
                : `Plan usage: ${usageText(branchLimit)}. `}
            {atLimit && plan.can('subscription.read') && (
              <> <Link to="/dashboard/subscription" className="font-medium text-primary-700 underline underline-offset-2 hover:no-underline">View your plan</Link></>
            )}
          </p>
        )}

        <form role="search" aria-label="Filter branches" onSubmit={(e) => e.preventDefault()} className="mb-5 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-[1fr_12rem_12rem]">
          <SearchInput
            aria-label="Search branches"
            placeholder="Search by name, code or city"
            value={searchText}
            onChange={(e) => setSearchText(e.target.value)}
            onClear={() => { setSearchText(''); update({ search: '' }); }}
            maxLength={100}
          />
          <Select aria-label="Filter by status" placeholder="" value={status} onChange={(e) => update({ status: e.target.value })}>
            <option value="">All statuses</option>
            <option value="active">Active</option>
            <option value="suspended">Suspended</option>
            <option value="archived">Archived</option>
          </Select>
          <Select aria-label="Sort by" placeholder="" value={sort} onChange={(e) => update({ sort: e.target.value === 'name' ? '' : e.target.value })}>
            {SORTS.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
          </Select>
        </form>

        {state.status === 'error' && (
          <Alert variant="error" title="Could not load branches">
            <p>{state.error.message}</p>
            <Button size="sm" variant="secondary" className="mt-2" onClick={load}>Try again</Button>
          </Alert>
        )}

        {state.status === 'loading' && (
          <div className="space-y-3" aria-busy="true" aria-label="Loading branches">
            {[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-16 w-full rounded-xl" />)}
          </div>
        )}

        {data && branches.length === 0 && (
          <EmptyState
            title={filtering ? 'No branches match your filters' : 'No branches yet'}
            description={filtering ? 'Try a different search or clear the filters.' : can('branch.create') ? 'Create your first branch to get started.' : 'You have not been added to a branch yet. Ask your institute administrator.'}
            action={
              filtering
                ? <Button variant="secondary" onClick={() => { setSearchText(''); setParams({}, { replace: true }); }}>Clear filters</Button>
                : can('branch.create') ? <Link to="/dashboard/branches/new"><Button>New branch</Button></Link> : null
            }
          />
        )}

        {data && branches.length > 0 && (
          <div className={state.status === 'refreshing' ? 'opacity-60 transition-opacity' : ''} aria-busy={state.status === 'refreshing'}>
            {/* Wide screens: table */}
            <div className="hidden md:block">
              <Table aria-label="Branches">
                <TableHeader>
                  <TableRow hover={false}>
                    <TableHead>Branch</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>Location</TableHead>
                    <TableHead>Phone</TableHead>
                    <TableHead>Updated</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {branches.map((b) => (
                    <TableRow key={b.id}>
                      <TableCell><NameCell b={b} /></TableCell>
                      <TableCell><StatusBadge status={b.status} /></TableCell>
                      <TableCell>{place(b)}</TableCell>
                      <TableCell>{b.phone || '—'}</TableCell>
                      <TableCell className="whitespace-nowrap text-slate-500">{updated(b)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>

            {/* Phones: cards */}
            <ul className="space-y-3 md:hidden" aria-label="Branches">
              {branches.map((b) => (
                <li key={b.id} className="rounded-xl border border-slate-200 bg-white p-4 shadow-card">
                  <div className="flex items-start justify-between gap-3">
                    <NameCell b={b} />
                    <StatusBadge status={b.status} className="shrink-0" />
                  </div>
                  <p className="mt-2 text-sm text-slate-600">{place(b)}</p>
                  {b.phone && <p className="text-sm text-slate-600">{b.phone}</p>}
                </li>
              ))}
            </ul>

            {pagination && (
              <nav aria-label="Pagination" className="mt-4 flex flex-col items-center justify-between gap-3 sm:flex-row">
                <p className="text-sm text-slate-500" role="status">
                  Showing {(pagination.page - 1) * pagination.limit + 1}–{(pagination.page - 1) * pagination.limit + branches.length} of {pagination.total}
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

export default BranchListPage;
