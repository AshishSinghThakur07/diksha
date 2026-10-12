// client/src/pages/academicSessions/AcademicSessionListPage.jsx
// /dashboard/academic-sessions — searchable, filterable, sortable, paginated session list.
// Table on wide screens, cards on phones. Loading, empty, error and "no results" states are all explicit.
// Mirrors pages/branches/BranchListPage.jsx.

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { DashboardLayout } from '../../layouts';
import { Button, PageTitle } from '../../components/ui';
import { Select, SearchInput } from '../../components/forms';
import { Alert } from '../../components/feedback';
import { EmptyState, Skeleton, Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '../../components/data-display';
import { AcademicSessionStatusBadge } from '../../components/academicSessions';
import { listAcademicSessions, describeError } from '../../services/academicSessionService';
import { SORT_OPTIONS, STATUSES, dateRange, hasActiveFilters, rangeText, readFilters, statusMeta, toApiParams, toUrlParams } from '../../utils/academicSessionPresentation';
import { useAuth } from '../../context/AuthContext';

const NameCell = ({ s }) => (
  <div className="min-w-0">
    <Link to={`/dashboard/academic-sessions/${s.id}`} className="font-medium text-primary-700 hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 rounded">
      {s.name}
    </Link>
    <p className="mt-0.5 text-xs text-slate-500"><span className="font-mono">{s.sessionCode}</span></p>
  </div>
);

export const AcademicSessionListPage = () => {
  const { user } = useAuth();
  // UI convenience only: the server refuses creation for anyone without session.create (only institute
  // administrators — legacy role "owner" — hold it; see server/src/authorization/permissions.js).
  const canCreate = Boolean(user) && user.role === 'owner';
  const [params, setParams] = useSearchParams();
  const filters = readFilters(params);
  const [searchText, setSearchText] = useState(filters.search);
  const [state, setState] = useState({ status: 'loading', data: null, error: null });
  const headingRef = useRef(null);

  const update = useCallback(
    (changes) => {
      const next = toUrlParams({ ...filters, ...changes, page: 'page' in changes ? changes.page : 1 });
      setParams(next, { replace: true });
    },
    [filters, setParams]
  );

  useEffect(() => {
    if (searchText === filters.search) return undefined;
    const timer = setTimeout(() => update({ search: searchText.trim() }), 300);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchText]);

  const load = useCallback(async () => {
    setState((s) => ({ ...s, status: s.data ? 'refreshing' : 'loading', error: null }));
    try {
      const data = await listAcademicSessions(toApiParams(filters));
      setState({ status: 'ready', data, error: null });
    } catch (e) {
      setState({ status: 'error', data: null, error: describeError(e) });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filters.search, filters.status, filters.branch, filters.current, filters.sort, filters.page]);

  useEffect(() => { load(); }, [load]);
  useEffect(() => { headingRef.current?.focus(); }, []);

  const filtering = hasActiveFilters(filters);
  const data = state.data;
  const sessions = data ? data.sessions : [];
  const pagination = data ? data.pagination : null;

  return (
    <DashboardLayout>
      <div className="mx-auto max-w-6xl">
        <PageTitle
          subtitle="The academic calendar your institute runs on."
          actions={canCreate ? <Link to="/dashboard/academic-sessions/new"><Button>New session</Button></Link> : null}
        >
          <span ref={headingRef} tabIndex={-1} className="focus:outline-none">Academic sessions</span>
        </PageTitle>

        <form role="search" aria-label="Filter sessions" onSubmit={(e) => e.preventDefault()} className="mb-5 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-[1fr_10rem_10rem_12rem]">
          <SearchInput
            aria-label="Search sessions"
            placeholder="Search by name or code"
            value={searchText}
            onChange={(e) => setSearchText(e.target.value)}
            onClear={() => { setSearchText(''); update({ search: '' }); }}
            maxLength={100}
          />
          <Select aria-label="Filter by status" placeholder="" value={filters.status} onChange={(e) => update({ status: e.target.value })}>
            <option value="">All statuses</option>
            {STATUSES.map((s) => <option key={s} value={s}>{statusMeta(s).label}</option>)}
          </Select>
          <Select aria-label="Filter by current" placeholder="" value={filters.current} onChange={(e) => update({ current: e.target.value })}>
            <option value="">Current or not</option>
            <option value="true">Current only</option>
            <option value="false">Not current</option>
          </Select>
          <Select aria-label="Sort by" placeholder="" value={filters.sort} onChange={(e) => update({ sort: e.target.value })}>
            {SORT_OPTIONS.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
          </Select>
        </form>

        {state.status === 'error' && (
          <Alert variant="error" title="Could not load academic sessions">
            <p>{state.error.message}</p>
            <Button size="sm" variant="secondary" className="mt-2" onClick={load}>Try again</Button>
          </Alert>
        )}

        {state.status === 'loading' && (
          <div className="space-y-3" aria-busy="true" aria-label="Loading academic sessions">
            {[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-16 w-full rounded-xl" />)}
          </div>
        )}

        {data && sessions.length === 0 && (
          <EmptyState
            title={filtering ? 'No sessions match your filters' : 'No academic sessions yet'}
            description={filtering ? 'Try a different search or clear the filters.' : canCreate ? 'Create your first academic session to get started.' : 'Ask your institute administrator to set up the academic calendar.'}
            action={
              filtering
                ? <Button variant="secondary" onClick={() => { setSearchText(''); setParams({}, { replace: true }); }}>Clear filters</Button>
                : canCreate ? <Link to="/dashboard/academic-sessions/new"><Button>New session</Button></Link> : null
            }
          />
        )}

        {data && sessions.length > 0 && (
          <div className={state.status === 'refreshing' ? 'opacity-60 transition-opacity' : ''} aria-busy={state.status === 'refreshing'}>
            <div className="hidden md:block">
              <Table aria-label="Academic sessions">
                <TableHeader>
                  <TableRow hover={false}>
                    <TableHead>Session</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>Dates</TableHead>
                    <TableHead>Scope</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {sessions.map((s) => (
                    <TableRow key={s.id}>
                      <TableCell><NameCell s={s} /></TableCell>
                      <TableCell><AcademicSessionStatusBadge status={s.status} isCurrent={s.isCurrent} /></TableCell>
                      <TableCell className="whitespace-nowrap text-slate-600">{dateRange(s)}</TableCell>
                      <TableCell className="text-slate-500">{s.branch ? s.branch.name : 'Institute-wide'}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>

            <ul className="space-y-3 md:hidden" aria-label="Academic sessions">
              {sessions.map((s) => (
                <li key={s.id} className="rounded-xl border border-slate-200 bg-white p-4 shadow-card">
                  <div className="flex items-start justify-between gap-3">
                    <NameCell s={s} />
                    <AcademicSessionStatusBadge status={s.status} isCurrent={s.isCurrent} className="shrink-0" />
                  </div>
                  <p className="mt-2 text-sm text-slate-600">{dateRange(s)}</p>
                  <p className="text-sm text-slate-500">{s.branch ? s.branch.name : 'Institute-wide'}</p>
                </li>
              ))}
            </ul>

            {pagination && (
              <nav aria-label="Pagination" className="mt-4 flex flex-col items-center justify-between gap-3 sm:flex-row">
                <p className="text-sm text-slate-500" role="status">{rangeText(pagination, sessions.length)}</p>
                <div className="flex gap-2">
                  <Button variant="secondary" size="sm" disabled={pagination.page <= 1} onClick={() => update({ page: pagination.page - 1 })}>Previous</Button>
                  <span className="self-center px-2 text-sm text-slate-600">Page {pagination.page} of {pagination.pages}</span>
                  <Button variant="secondary" size="sm" disabled={pagination.page >= pagination.pages} onClick={() => update({ page: pagination.page + 1 })}>Next</Button>
                </div>
              </nav>
            )}
          </div>
        )}
      </div>
    </DashboardLayout>
  );
};

export default AcademicSessionListPage;
