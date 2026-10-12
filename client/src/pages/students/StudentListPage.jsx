// client/src/pages/students/StudentListPage.jsx
// /dashboard/students — searchable, filterable, sortable, paginated student list.
//
// The server decides everything: it applies the caller's institute and branch scope, validates every parameter and paginates (the browser never
// holds the whole table). The filters (status, branch, dates, sort, page) live in the URL (shareable, survives a reload, works with Back); URL
// parameters are untrusted input and are sanitized before use. The SEARCH TEXT does not: it is usually a student's name, and personal information
// must not reach the address bar, the history or a shared link — it is kept in memory only. Typing is debounced. A table on wide screens, cards on
// phones. Loading, empty, "no results", forbidden and error states are all explicit. Nothing here is stored in the browser.

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { DashboardLayout } from '../../layouts';
import { Button, PageTitle } from '../../components/ui';
import { Alert } from '../../components/feedback';
import { EmptyState, Skeleton } from '../../components/data-display';
import { ListPagination, StudentFilters, StudentList } from '../../components/students';
import { useBranches } from '../../context/BranchContext';
import { useSubscription } from '../../context/SubscriptionContext';
import { useDebouncedValue } from '../../hooks/useDebouncedValue';
import { useStudentList } from '../../hooks/useStudentList';
import { usageText } from '../../utils/subscriptionPresentation';
import { describeFilters, hasActiveFilters, readFilters, studentPath, toApiParams, toUrlParams } from '../../utils/studentPresentation';

const LINK = 'font-medium text-primary-700 underline underline-offset-2 hover:no-underline focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 rounded';

export const StudentListPage = () => {
  const { can, branches } = useBranches();
  const plan = useSubscription();
  const [params, setParams] = useSearchParams();
  const urlFilters = readFilters(params);

  // ── search text: in memory only, debounced; the rest of the filters come from the URL ──
  const [searchText, setSearchText] = useState('');
  const search = useDebouncedValue(searchText, 300).trim();
  const filters = { ...urlFilters, search };

  const update = useCallback(
    (changes) => {
      const next = { ...urlFilters, ...changes };
      if (!('page' in changes)) next.page = 1; // any filter change goes back to page 1
      setParams(toUrlParams(next), { replace: true });
    },
    [urlFilters, setParams]
  );

  // a new search goes back to page 1 (but the first render is not a "new search")
  const previousSearch = useRef(search);
  useEffect(() => {
    if (previousSearch.current === search) return;
    previousSearch.current = search;
    if (urlFilters.page > 1) update({ page: 1 });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search]);

  const { status, data, error, reload } = useStudentList(toApiParams(filters));

  const headingRef = useRef(null);
  useEffect(() => {
    headingRef.current?.focus();
  }, []);

  // The pagination button the user just pressed may disable itself (the last page) or scroll out of view as the list is replaced, which would
  // drop keyboard and screen-reader focus on <body>. Moving focus to the page heading puts them at the top of the new page of results.
  const goToPage = (page) => {
    update({ page });
    headingRef.current?.focus();
  };

  const clearAll = () => {
    setSearchText('');
    setParams({}, { replace: true });
  };

  const students = data ? data.students : [];
  const pagination = data ? data.pagination : null;
  const filtering = hasActiveFilters(filters);
  const chosenBranch = branches.find((b) => b.id === filters.branch);
  const studentLimit = plan.entitlement('students.max');
  const atLimit = can('student.create') && plan.isAtLimit('students.max');

  return (
    <DashboardLayout>
      <div className="mx-auto max-w-6xl">
        <PageTitle
          subtitle="The students of your institute."
          actions={can('student.create') ? <Link to="/dashboard/students/new"><Button className="min-h-[44px]">Add student</Button></Link> : null}
        >
          <span ref={headingRef} tabIndex={-1} className="focus:outline-none">Students</span>
        </PageTitle>

        {studentLimit && plan.active && can('student.create') && (
          <p className="-mt-3 mb-4 text-sm text-slate-600" role="status">
            {atLimit ? `You have used all the students your plan allows (${usageText(studentLimit)}). ` : `Plan usage: ${usageText(studentLimit)}. `}
            {atLimit && plan.can('subscription.read') && <Link to="/dashboard/subscription" className={LINK}>View your plan</Link>}
          </p>
        )}

        {status !== 'forbidden' && (
          <StudentFilters
            filters={filters}
            searchText={searchText}
            onSearchText={setSearchText}
            onSearchClear={() => setSearchText('')}
            onChange={update}
            onClear={clearAll}
            branches={branches}
            busy={status === 'refreshing'}
          />
        )}

        {status === 'forbidden' && (
          <EmptyState
            headingLevel={2}
            title="Students are not available for your role"
            description="You do not have access to student records."
            action={<Link to="/dashboard" className={LINK}>Go to my dashboard</Link>}
          />
        )}

        {status === 'notFound' && (
          <EmptyState
            headingLevel={2}
            title="That branch is not available"
            description="It may have been removed, or you may not have access to it."
            action={<Button variant="secondary" onClick={clearAll}>Clear filters</Button>}
          />
        )}

        {status === 'error' && (
          <Alert variant="error" title="Could not load students">
            <p>{error ? error.message : 'Something went wrong. Please try again.'}</p>
            <Button size="sm" variant="secondary" className="mt-2" onClick={reload}>Try again</Button>
          </Alert>
        )}

        {status === 'loading' && (
          <div className="space-y-3" aria-busy="true" aria-label="Loading students">
            {[0, 1, 2, 3, 4].map((i) => <Skeleton key={i} className="h-16 w-full rounded-xl" />)}
          </div>
        )}

        {data && students.length === 0 && (
          <EmptyState
            headingLevel={2}
            title={filtering ? 'No students match' : 'No students yet'}
            description={
              filtering
                ? `No students ${describeFilters(filters, { branchName: chosenBranch && chosenBranch.name })}. Try a different search or clear the filters.`
                : can('student.create') ? 'Admit your first student to get started.' : 'There are no students in your branches yet.'
            }
            action={
              filtering
                ? <Button variant="secondary" onClick={clearAll}>Clear filters</Button>
                : can('student.create') ? <Link to="/dashboard/students/new"><Button>Add student</Button></Link> : null
            }
          />
        )}

        {data && students.length > 0 && (
          <div className={status === 'refreshing' ? 'opacity-60 transition-opacity' : ''} aria-busy={status === 'refreshing'}>
            <StudentList students={students} getHref={(s) => studentPath(s.id)} />
            <ListPagination pagination={pagination} shown={students.length} onPage={goToPage} label="Students pagination" />
          </div>
        )}
      </div>
    </DashboardLayout>
  );
};

export default StudentListPage;
