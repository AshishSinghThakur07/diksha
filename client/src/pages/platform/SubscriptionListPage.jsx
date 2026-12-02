// client/src/pages/platform/SubscriptionListPage.jsx
// /platform/subscriptions — every institute's subscription, plus the institutes that have none yet (so a plan can be assigned).
// Platform administrators only; the server refuses everyone else.

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { DashboardLayout } from '../../layouts';
import { Button, PageTitle } from '../../components/ui';
import { SearchInput, Select } from '../../components/forms';
import { Alert } from '../../components/feedback';
import { EmptyState, Skeleton, Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '../../components/data-display';
import { SubscriptionStatusBadge } from '../../components/subscription';
import { describeError, listSubscriptions, listUnsubscribedInstitutes } from '../../services/subscriptionService';
import { formatDate } from '../../utils/subscriptionPresentation';

const STATUSES = ['trialing', 'active', 'past_due', 'paused', 'cancelled', 'expired'];
const PAGE_SIZE = 20;

const endsOn = (s) => (s.status === 'trialing' ? s.trialEnd : s.currentPeriodEnd);

const InstituteLink = ({ id, name }) => (
  <Link to={`/platform/subscriptions/${id}`} className="font-medium text-primary-700 hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 rounded">
    {name || 'Unnamed institute'}
  </Link>
);

const Pager = ({ pagination, onPage }) => (
  pagination && pagination.pages > 1 ? (
    <nav aria-label="Pagination" className="mt-4 flex flex-wrap items-center justify-between gap-3">
      <p className="text-sm text-slate-500" role="status">Page {pagination.page} of {pagination.pages} · {pagination.total} in total</p>
      <div className="flex gap-2">
        <Button variant="secondary" size="sm" disabled={pagination.page <= 1} onClick={() => onPage(pagination.page - 1)}>Previous</Button>
        <Button variant="secondary" size="sm" disabled={pagination.page >= pagination.pages} onClick={() => onPage(pagination.page + 1)}>Next</Button>
      </div>
    </nav>
  ) : null
);

export const SubscriptionListPage = () => {
  const [params, setParams] = useSearchParams();
  const search = params.get('search') || '';
  const statusParam = params.get('status') || '';
  const status = STATUSES.includes(statusParam) ? statusParam : '';
  const page = Math.min(100000, Math.max(1, parseInt(params.get('page'), 10) || 1));
  const upage = Math.min(100000, Math.max(1, parseInt(params.get('upage'), 10) || 1));

  const [searchText, setSearchText] = useState(search);
  const [main, setMain] = useState({ status: 'loading', data: null, error: null });
  const [none, setNone] = useState({ status: 'loading', data: null, error: null });
  const headingRef = useRef(null);

  const update = useCallback(
    (changes) => {
      const next = new URLSearchParams(params);
      Object.entries(changes).forEach(([k, v]) => (v ? next.set(k, v) : next.delete(k)));
      if (!('page' in changes) && !('upage' in changes)) { next.delete('page'); next.delete('upage'); }
      setParams(next, { replace: true });
    },
    [params, setParams]
  );

  useEffect(() => {
    if (searchText === search) return undefined;
    const timer = setTimeout(() => update({ search: searchText.trim() }), 300);
    return () => clearTimeout(timer);
  }, [searchText, search, update]);

  const loadMain = useCallback(async () => {
    setMain((s) => ({ ...s, status: s.data ? 'refreshing' : 'loading', error: null }));
    try {
      setMain({ status: 'ready', data: await listSubscriptions({ search, status, page, limit: PAGE_SIZE }), error: null });
    } catch (e) {
      setMain({ status: 'error', data: null, error: describeError(e) });
    }
  }, [search, status, page]);

  const loadNone = useCallback(async () => {
    setNone((s) => ({ ...s, status: s.data ? 'refreshing' : 'loading', error: null }));
    try {
      setNone({ status: 'ready', data: await listUnsubscribedInstitutes({ search, page: upage, limit: 10 }), error: null });
    } catch (e) {
      setNone({ status: 'error', data: null, error: describeError(e) });
    }
  }, [search, upage]);

  useEffect(() => { loadMain(); }, [loadMain]);
  useEffect(() => { loadNone(); }, [loadNone]);
  useEffect(() => { headingRef.current?.focus(); }, []);

  const forbidden = main.status === 'error' && main.error.kind === 'forbidden';
  const rows = main.data ? main.data.subscriptions : [];
  const institutes = none.data ? none.data.institutes : [];

  return (
    <DashboardLayout>
      <div className="mx-auto max-w-6xl">
        <PageTitle subtitle="Every institute’s plan and status.">
          <span ref={headingRef} tabIndex={-1} className="focus:outline-none">Subscriptions</span>
        </PageTitle>

        {forbidden ? (
          <EmptyState title="Subscription management is for platform administrators" description="You do not have access to this area." />
        ) : (
          <>
            <form role="search" aria-label="Filter subscriptions" onSubmit={(e) => e.preventDefault()} className="mb-5 grid grid-cols-1 gap-3 rounded-xl border border-line bg-surface p-3 shadow-card sm:grid-cols-[1fr_12rem]">
              <SearchInput
                aria-label="Search institutes"
                placeholder="Search by institute name or slug"
                value={searchText}
                onChange={(e) => setSearchText(e.target.value)}
                onClear={() => { setSearchText(''); update({ search: '' }); }}
                maxLength={100}
              />
              <Select aria-label="Filter by status" placeholder="" value={status} onChange={(e) => update({ status: e.target.value })}>
                <option value="">All statuses</option>
                {STATUSES.map((s) => <option key={s} value={s}>{s.replace('_', ' ').replace(/^./, (c) => c.toUpperCase())}</option>)}
              </Select>
            </form>

            {main.status === 'error' && (
              <Alert variant="error" title="Could not load subscriptions">
                <p>{main.error.message}</p>
                <Button size="sm" variant="secondary" className="mt-2" onClick={loadMain}>Try again</Button>
              </Alert>
            )}
            {main.status === 'loading' && (
              <div className="space-y-3" aria-busy="true" aria-label="Loading subscriptions">
                {[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-14 w-full rounded-xl" />)}
              </div>
            )}

            {main.data && rows.length === 0 && (
              <EmptyState
                title={search || status ? 'No subscriptions match your filters' : 'No subscriptions yet'}
                description={search || status ? 'Try a different search or status.' : 'Assign a plan to an institute below.'}
              />
            )}

            {rows.length > 0 && (
              <div className={main.status === 'refreshing' ? 'opacity-80 transition-opacity' : ''} aria-busy={main.status === 'refreshing'}>
                <div className="hidden md:block">
                  <Table aria-label="Subscriptions">
                    <TableHeader>
                      <TableRow hover={false}>
                        <TableHead>Institute</TableHead>
                        <TableHead>Plan</TableHead>
                        <TableHead>Status</TableHead>
                        <TableHead>Ends</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {rows.map((s) => (
                        <TableRow key={s.id}>
                          <TableCell><InstituteLink id={s.institute.id} name={s.institute.name} /></TableCell>
                          <TableCell>{s.plan ? s.plan.name : '—'}</TableCell>
                          <TableCell>
                            <SubscriptionStatusBadge status={s.status} />
                            {s.cancelAtPeriodEnd && s.isCurrent && <span className="ml-2 text-xs text-slate-500">cancelling</span>}
                          </TableCell>
                          <TableCell className="whitespace-nowrap text-slate-600">{formatDate(endsOn(s))}</TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
                <ul className="space-y-3 md:hidden" aria-label="Subscriptions">
                  {rows.map((s) => (
                    <li key={s.id} className="rounded-xl border border-line bg-surface p-4 shadow-card">
                      <div className="flex items-start justify-between gap-3">
                        <InstituteLink id={s.institute.id} name={s.institute.name} />
                        <SubscriptionStatusBadge status={s.status} className="shrink-0" />
                      </div>
                      <p className="mt-1 text-sm text-slate-600">{s.plan ? s.plan.name : '—'} · ends {formatDate(endsOn(s))}</p>
                    </li>
                  ))}
                </ul>
                <Pager pagination={main.data.pagination} onPage={(p) => update({ page: String(p) })} />
              </div>
            )}

            {/* institutes with nothing yet */}
            <section aria-labelledby="none-heading" className="mt-10">
              <h2 id="none-heading" className="text-lg font-semibold text-slate-900">Institutes without a subscription</h2>
              <p className="mb-4 text-sm text-slate-500">Open one to assign a plan.</p>
              {none.status === 'error' && <Alert variant="error">{none.error.message}</Alert>}
              {none.data && institutes.length === 0 && <EmptyState title="Every institute has a subscription" description={search ? 'Nothing matches this search.' : ''} />}
              {institutes.length > 0 && (
                <>
                  <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white" aria-label="Institutes without a subscription">
                    {institutes.map((i) => (
                      <li key={i.id} className="flex items-center justify-between gap-3 px-4 py-3">
                        <div className="min-w-0">
                          <InstituteLink id={i.id} name={i.name} />
                          <p className="text-xs text-slate-500">{i.slug}{i.hadSubscription ? ' · previous subscription ended' : ''}</p>
                        </div>
                        <Link to={`/platform/subscriptions/${i.id}`}>
                          <Button size="sm" variant="secondary">Assign plan<span className="sr-only"> to {i.name}</span></Button>
                        </Link>
                      </li>
                    ))}
                  </ul>
                  <Pager pagination={none.data.pagination} onPage={(p) => update({ upage: String(p) })} />
                </>
              )}
            </section>
          </>
        )}
      </div>
    </DashboardLayout>
  );
};

export default SubscriptionListPage;
