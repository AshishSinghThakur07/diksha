// client/src/pages/platform/InstituteSubscriptionPage.jsx
// /platform/subscriptions/:instituteId — manage ONE institute's subscription (platform administrators only).
//
// The institute is named in the URL and sent as the X-Institute-Id header; the server honours that header ONLY for platform
// administrators and validates it, so changing the URL cannot reach anything a platform administrator could not already reach.
// Every action is confirmed, recorded in the history and re-checked by the server. No payment happens here: "Renew" and
// "Activate" RECORD that the institute paid through some other channel; the payment module will take over later.

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { DashboardLayout } from '../../layouts';
import { Button, Card, PageTitle } from '../../components/ui';
import { Alert } from '../../components/feedback';
import { EmptyState, Skeleton } from '../../components/data-display';
import { SubscriptionActionBar, SubscriptionHistory, SubscriptionSummary, UsageMeter } from '../../components/subscription';
import { SaasBillingPanel } from '../../components/billing/SaasBillingPanel';
import { GatewayReviewPanel } from '../../components/billing/GatewayReviewPanel';
import { describeError, getEntitlements, getSubscription } from '../../services/subscriptionService';
import { listPlans } from '../../services/planService';

const OBJECT_ID = /^[0-9a-f]{24}$/i;

const Breadcrumb = ({ name }) => (
  <nav aria-label="Breadcrumb" className="mb-3 text-sm text-slate-500">
    <Link to="/platform/subscriptions" className="hover:text-primary-700 hover:underline">Subscriptions</Link>
    <span aria-hidden="true"> / </span>
    <span aria-current="page">{name}</span>
  </nav>
);

const Missing = ({ forbidden = false }) => (
  <DashboardLayout>
    <div className="mx-auto max-w-3xl">
      <Breadcrumb name="Institute" />
      <EmptyState
        title={forbidden ? 'Subscription management is for platform administrators' : 'Institute not found'}
        description={forbidden ? 'You do not have access to this area.' : 'The link may be wrong, or the institute no longer exists.'}
        action={<Link to="/platform/subscriptions" className="text-sm font-medium text-primary-700 hover:underline">Back to subscriptions</Link>}
      />
    </div>
  </DashboardLayout>
);

const InstituteSubscription = ({ instituteId }) => {
  const headingRef = useRef(null);
  const [state, setState] = useState({ status: 'loading', view: null, institute: null, usage: null, plans: [], error: null });
  const [historyKey, setHistoryKey] = useState(0);

  const load = useCallback(async () => {
    setState((s) => ({ ...s, status: s.view ? 'refreshing' : 'loading', error: null }));
    try {
      const [view, usage, planData] = await Promise.all([
        getSubscription({ instituteId }),
        getEntitlements({ instituteId }),
        listPlans({ status: 'active', limit: 100 }),
      ]);
      setState({ status: 'ready', view, institute: view.institute, usage, plans: planData.plans, error: null });
    } catch (e) {
      setState((s) => ({ ...s, status: 'error', error: describeError(e) }));
    }
  }, [instituteId]);

  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    if (state.status === 'ready') headingRef.current?.focus();
  }, [state.status]);

  const changed = useCallback(() => {
    load();
    setHistoryKey((k) => k + 1);
  }, [load]);

  if (state.status === 'loading') {
    return (
      <DashboardLayout>
        <div className="mx-auto max-w-5xl space-y-4" aria-busy="true" aria-label="Loading subscription">
          <Skeleton className="h-10 w-1/2" />
          <Skeleton className="h-48 w-full rounded-xl" />
          <Skeleton className="h-48 w-full rounded-xl" />
        </div>
      </DashboardLayout>
    );
  }

  if (state.status === 'error' && !state.view) {
    if (state.error.kind === 'forbidden') return <Missing forbidden />;
    if (state.error.kind === 'notFound' || state.error.kind === 'validation') return <Missing />;
    return (
      <DashboardLayout>
        <div className="mx-auto max-w-3xl">
          <Breadcrumb name="Institute" />
          <Alert variant="error" title="Could not load the subscription">
            <p>{state.error.message}</p>
            <Button size="sm" variant="secondary" className="mt-2" onClick={load}>Try again</Button>
          </Alert>
        </div>
      </DashboardLayout>
    );
  }

  const { view, institute, usage, plans } = state;
  const name = institute ? institute.name : 'Institute';
  const subscription = view.subscription;
  const numeric = usage ? usage.entitlements.filter((e) => e.type === 'number') : [];

  return (
    <DashboardLayout>
      <div className="mx-auto max-w-5xl">
        <Breadcrumb name={name} />
        <PageTitle subtitle={institute ? <span className="font-mono">{institute.slug}</span> : undefined}>
          <span ref={headingRef} tabIndex={-1} className="focus:outline-none">{name}</span>
        </PageTitle>

        {state.status === 'error' && <Alert variant="error" className="mb-4">{state.error.message}</Alert>}

        <div className={`space-y-8 ${state.status === 'refreshing' ? 'opacity-60 transition-opacity' : ''}`} aria-busy={state.status === 'refreshing'}>
          <section aria-labelledby="sub-heading">
            <h2 id="sub-heading" className="mb-3 text-lg font-semibold text-slate-900">Subscription</h2>
            <Card>
              <Card.Body>
                {subscription ? (
                  <SubscriptionSummary subscription={subscription} audience="platform" />
                ) : (
                  <p className="text-sm text-slate-600">This institute has never had a subscription.</p>
                )}
                <div className="mt-6">
                  <SubscriptionActionBar subscription={subscription} scope="platform" canAssign instituteId={instituteId} plans={plans} onChanged={changed} />
                </div>
              </Card.Body>
            </Card>
          </section>

          <SaasBillingPanel instituteId={instituteId} subscription={subscription} onRefresh={changed} />
          <GatewayReviewPanel kind="saas" instituteId={instituteId} />

          {numeric.length > 0 && (
            <section aria-labelledby="usage-heading">
              <h2 id="usage-heading" className="mb-3 text-lg font-semibold text-slate-900">Usage</h2>
              <Card>
                <Card.Body>
                  <div className="grid grid-cols-1 gap-x-10 gap-y-5 md:grid-cols-2">
                    {numeric.map((e) => <UsageMeter key={e.key} entitlement={e} />)}
                  </div>
                </Card.Body>
              </Card>
            </section>
          )}

          <section aria-labelledby="history-heading">
            <h2 id="history-heading" className="mb-3 text-lg font-semibold text-slate-900">History</h2>
            <Card>
              <Card.Body>
                <SubscriptionHistory instituteId={instituteId} reloadKey={historyKey} />
              </Card.Body>
            </Card>
          </section>
        </div>
      </div>
    </DashboardLayout>
  );
};

export const InstituteSubscriptionPage = () => {
  const { instituteId } = useParams();
  // Anything that is not an id never reaches the API
  if (!OBJECT_ID.test(instituteId || '')) return <Missing />;
  return <InstituteSubscription key={instituteId} instituteId={instituteId} />;
};

export default InstituteSubscriptionPage;
