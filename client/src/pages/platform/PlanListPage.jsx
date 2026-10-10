// client/src/pages/platform/PlanListPage.jsx
// /platform/plans — every plan (platform administrators only; the server refuses everyone else).

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { DashboardLayout } from '../../layouts';
import { Button, PageTitle } from '../../components/ui';
import { Select } from '../../components/forms';
import { Alert } from '../../components/feedback';
import { EmptyState, Skeleton, Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '../../components/data-display';
import { PlanStatusBadge } from '../../components/subscription';
import { describeError, listPlans } from '../../services/planService';
import { intervalText, priceText } from '../../utils/subscriptionPresentation';

const STATUSES = ['active', 'inactive', 'archived'];

const summary = (plan) => {
  const limit = (key) => plan.entitlements.find((e) => e.key === key);
  const branches = limit('branches.max');
  const students = limit('students.max');
  const part = (e, one, many) => (!e ? '—' : e.limit === null ? `unlimited ${many}` : `${e.limit} ${e.limit === 1 ? one : many}`);
  return `${part(branches, 'branch', 'branches')} · ${part(students, 'student', 'students')}`;
};

export const PlanListPage = () => {
  const [status, setStatus] = useState('');
  const [state, setState] = useState({ status: 'loading', plans: [], error: null });
  const headingRef = useRef(null);

  const load = useCallback(async () => {
    setState((s) => ({ ...s, status: s.plans.length ? 'refreshing' : 'loading', error: null }));
    try {
      const data = await listPlans({ status, limit: 100 });
      setState({ status: 'ready', plans: data.plans, error: null });
    } catch (e) {
      setState({ status: 'error', plans: [], error: describeError(e) });
    }
  }, [status]);

  useEffect(() => {
    load();
  }, [load]);
  useEffect(() => {
    headingRef.current?.focus();
  }, []);

  const forbidden = state.status === 'error' && state.error.kind === 'forbidden';

  return (
    <DashboardLayout>
      <div className="mx-auto max-w-6xl">
        <PageTitle
          subtitle="The plans institutes can subscribe to."
          actions={!forbidden ? <Link to="/platform/plans/new"><Button>New plan</Button></Link> : null}
        >
          <span ref={headingRef} tabIndex={-1} className="focus:outline-none">Plans</span>
        </PageTitle>

        {forbidden ? (
          <EmptyState title="Plan management is for platform administrators" description="You do not have access to this area." />
        ) : (
          <>
            <div className="mb-5 max-w-xs">
              <Select aria-label="Filter by status" placeholder="" value={status} onChange={(e) => setStatus(e.target.value)}>
                <option value="">All statuses</option>
                {STATUSES.map((s) => <option key={s} value={s}>{s === 'active' ? 'On offer' : s === 'inactive' ? 'Draft' : 'Archived'}</option>)}
              </Select>
            </div>

            {state.status === 'error' && (
              <Alert variant="error" title="Could not load plans">
                <p>{state.error.message}</p>
                <Button size="sm" variant="secondary" className="mt-2" onClick={load}>Try again</Button>
              </Alert>
            )}

            {state.status === 'loading' && (
              <div className="space-y-3" aria-busy="true" aria-label="Loading plans">
                {[0, 1, 2].map((i) => <Skeleton key={i} className="h-16 w-full rounded-xl" />)}
              </div>
            )}

            {state.status !== 'loading' && state.status !== 'error' && state.plans.length === 0 && (
              <EmptyState
                title={status ? 'No plans with this status' : 'No plans yet'}
                description={status ? 'Try another status.' : 'Create the first plan to start offering subscriptions.'}
                action={!status ? <Link to="/platform/plans/new"><Button>New plan</Button></Link> : null}
              />
            )}

            {state.plans.length > 0 && (
              <div className={state.status === 'refreshing' ? 'opacity-60 transition-opacity' : ''} aria-busy={state.status === 'refreshing'}>
                <div className="hidden md:block">
                  <Table aria-label="Plans">
                    <TableHeader>
                      <TableRow hover={false}>
                        <TableHead>Plan</TableHead>
                        <TableHead>Status</TableHead>
                        <TableHead>Price</TableHead>
                        <TableHead>Includes</TableHead>
                        <TableHead>Trial</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {state.plans.map((plan) => (
                        <TableRow key={plan.id}>
                          <TableCell>
                            <Link to={`/platform/plans/${plan.id}`} className="font-medium text-primary-700 hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 rounded">{plan.name}</Link>
                            <p className="mt-0.5 font-mono text-xs text-slate-500">{plan.code}</p>
                          </TableCell>
                          <TableCell><PlanStatusBadge status={plan.status} /></TableCell>
                          <TableCell>{priceText(plan)}{intervalText(plan) && <span className="text-slate-500"> {intervalText(plan)}</span>}</TableCell>
                          <TableCell className="text-slate-600">{summary(plan)}</TableCell>
                          <TableCell>{plan.trialDays > 0 ? `${plan.trialDays} days` : '—'}</TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>

                <ul className="space-y-3 md:hidden" aria-label="Plans">
                  {state.plans.map((plan) => (
                    <li key={plan.id} className="rounded-xl border border-slate-200 bg-white p-4 shadow-card">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <Link to={`/platform/plans/${plan.id}`} className="font-medium text-primary-700 hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 rounded">{plan.name}</Link>
                          <p className="font-mono text-xs text-slate-500">{plan.code}</p>
                        </div>
                        <PlanStatusBadge status={plan.status} className="shrink-0" />
                      </div>
                      <p className="mt-2 text-sm text-slate-900">{priceText(plan)}{intervalText(plan) && <span className="text-slate-500"> {intervalText(plan)}</span>}</p>
                      <p className="text-sm text-slate-600">{summary(plan)}</p>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </>
        )}
      </div>
    </DashboardLayout>
  );
};

export default PlanListPage;
