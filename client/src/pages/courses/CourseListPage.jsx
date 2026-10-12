// client/src/pages/courses/CourseListPage.jsx
// /dashboard/courses — searchable, filterable, sortable, paginated course list.

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { DashboardLayout } from '../../layouts';
import { Button, PageTitle } from '../../components/ui';
import { Select, SearchInput } from '../../components/forms';
import { Alert } from '../../components/feedback';
import { EmptyState, Skeleton, StatusBadge, Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '../../components/data-display';
import { describeError, listCourses } from '../../services/courseService';

const SORTS = [
  { value: 'name', label: 'Name (A–Z)' },
  { value: '-name', label: 'Name (Z–A)' },
  { value: 'courseCode', label: 'Code' },
  { value: '-createdAt', label: 'Newest first' },
];
const STATUSES = ['active', 'inactive', 'archived'];
const PAGE_SIZE = 10;

const canManage = (role) => role === 'owner';

const CourseRow = ({ c }) => (
  <div className="min-w-0">
    <Link to={`/dashboard/courses/${c.id}`} className="font-medium text-primary-700 hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 rounded">
      {c.name}
    </Link>
    <p className="mt-0.5 text-xs text-slate-500 font-mono">{c.courseCode}</p>
  </div>
);

export const CourseListPage = () => {
  const { user } = useAuth();
  const [params, setParams] = useSearchParams();

  const search = params.get('search') || '';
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
      const data = await listCourses({ search, status, sort, page, limit: PAGE_SIZE });
      setState({ status: 'ready', data, error: null });
    } catch (e) {
      setState({ status: 'error', data: null, error: describeError(e) });
    }
  }, [search, status, sort, page]);

  useEffect(() => { load(); }, [load]);
  useEffect(() => { headingRef.current?.focus(); }, []);

  const filtering = Boolean(search || status);
  const data = state.data;
  const courses = data ? data.courses : [];
  const pagination = data ? data.pagination : null;
  const mayCreate = canManage(user?.role);

  return (
    <DashboardLayout>
      <div className="mx-auto max-w-6xl">
        <PageTitle
          subtitle="The courses your institute offers."
          actions={mayCreate ? <Link to="/dashboard/courses/new"><Button>New course</Button></Link> : null}
        >
          <span ref={headingRef} tabIndex={-1} className="focus:outline-none">Courses</span>
        </PageTitle>

        <form role="search" aria-label="Filter courses" onSubmit={(e) => e.preventDefault()} className="mb-5 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-[1fr_12rem_12rem]">
          <SearchInput
            aria-label="Search courses"
            placeholder="Search by name or code"
            value={searchText}
            onChange={(e) => setSearchText(e.target.value)}
            onClear={() => { setSearchText(''); update({ search: '' }); }}
            maxLength={100}
          />
          <Select aria-label="Filter by status" value={status} onChange={(e) => update({ status: e.target.value })}>
            <option value="">All statuses</option>
            <option value="active">Active</option>
            <option value="inactive">Inactive</option>
            <option value="archived">Archived</option>
          </Select>
          <Select aria-label="Sort by" value={sort} onChange={(e) => update({ sort: e.target.value === 'name' ? '' : e.target.value })}>
            {SORTS.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
          </Select>
        </form>

        {state.status === 'error' && (
          <Alert variant="error" title="Could not load courses">
            <p>{state.error.message}</p>
            <Button size="sm" variant="secondary" className="mt-2" onClick={load}>Try again</Button>
          </Alert>
        )}

        {state.status === 'loading' && (
          <div className="space-y-3" aria-busy="true" aria-label="Loading courses">
            {[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-14 w-full rounded-xl" />)}
          </div>
        )}

        {data && courses.length === 0 && (
          <EmptyState
            title={filtering ? 'No courses match your filters' : 'No courses yet'}
            description={filtering ? 'Try a different search or clear the filters.' : mayCreate ? 'Create your first course to get started.' : 'No courses have been added yet.'}
            action={
              filtering
                ? <Button variant="secondary" onClick={() => { setSearchText(''); setParams({}, { replace: true }); }}>Clear filters</Button>
                : mayCreate ? <Link to="/dashboard/courses/new"><Button>New course</Button></Link> : null
            }
          />
        )}

        {data && courses.length > 0 && (
          <div className={state.status === 'refreshing' ? 'opacity-60 transition-opacity' : ''} aria-busy={state.status === 'refreshing'}>
            <div className="hidden md:block">
              <Table aria-label="Courses">
                <TableHeader>
                  <TableRow hover={false}>
                    <TableHead>Course</TableHead>
                    <TableHead>Level</TableHead>
                    <TableHead>Duration</TableHead>
                    <TableHead>Status</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {courses.map((c) => (
                    <TableRow key={c.id}>
                      <TableCell><CourseRow c={c} /></TableCell>
                      <TableCell className="capitalize text-slate-600">{c.level || '—'}</TableCell>
                      <TableCell className="text-slate-600">{c.duration || '—'}</TableCell>
                      <TableCell><StatusBadge status={c.status} /></TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>

            <ul className="space-y-3 md:hidden" aria-label="Courses">
              {courses.map((c) => (
                <li key={c.id} className="rounded-xl border border-slate-200 bg-white p-4 shadow-card">
                  <div className="flex items-start justify-between gap-3">
                    <CourseRow c={c} />
                    <StatusBadge status={c.status} className="shrink-0" />
                  </div>
                  <p className="mt-2 text-sm text-slate-600 capitalize">{c.level || '—'}{c.duration ? ` · ${c.duration}` : ''}</p>
                </li>
              ))}
            </ul>

            {pagination && pagination.pages > 1 && (
              <nav aria-label="Pagination" className="mt-4 flex flex-col items-center justify-between gap-3 sm:flex-row">
                <p className="text-sm text-slate-500" role="status">
                  Showing {(pagination.page - 1) * pagination.limit + 1}–{(pagination.page - 1) * pagination.limit + courses.length} of {pagination.total}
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

export default CourseListPage;
