// client/src/pages/subscription/SubscriptionPage.jsx
// /dashboard/subscription — the institute's plan, status, usage, available plans and history.
//
// Read-mostly. The only things an institute administrator can do here are the self-service actions the server offers
// (start a free trial, schedule / revoke a cancellation, REQUEST a plan change). There is no checkout: payments do not exist
// yet, so a plan change is a request that the DIKSHA team applies.
//
// States handled explicitly: loading, error (with retry), no subscription, trial, active, past due, paused, cancelled/expired,
// cancellation scheduled, forbidden (not an administrator).

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { DashboardLayout } from '../../layouts';
import { Button, Card, PageTitle } from '../../components/ui';
import { Alert, ConfirmationDialog, useToast } from '../../components/feedback';
import { EmptyState, Skeleton } from '../../components/data-display';
import {
  PlanCard, SubscriptionActionBar, SubscriptionHistory, SubscriptionSummary, UsageMeter, EntitlementList,
} from '../../components/subscription';
import { useAuth } from '../../context/AuthContext';
import { useSubscription } from '../../context/SubscriptionContext';
import { SaasBillingPanel } from '../../components/billing/SaasBillingPanel';
import { describeError, getSubscription, startTrial } from '../../services/subscriptionService';
import { listPlans } from '../../services/planService';
import { trialText } from '../../utils/subscriptionPresentation';

const planActionClass = 'inline-flex min-h-10 items-center rounded-lg bg-primary-600 px-4 py-2 text-sm font-semibold text-white hover:bg-primary-700 focus-ring';

const SectionHeading = ({ id, children, subtitle }) => (
  <div className="mb-4">
    <h2 id={id} className="text-lg font-semibold text-slate-900">{children}</h2>
    {subtitle && <p className="mt-0.5 text-sm text-slate-500">{subtitle}</p>}
  </div>
);

const LoadingState = () => (
  <div className="space-y-4" aria-busy="true" aria-label="Loading your subscription">
    <Skeleton className="h-40 w-full rounded-xl" />
    <Skeleton className="h-48 w-full rounded-xl" />
    <Skeleton className="h-64 w-full rounded-xl" />
  </div>
);

export const SubscriptionPage = () => {
  const { user } = useAuth();
  const entitlementsContext = useSubscription();
  const toast = useToast();
  const headingRef = useRef(null);

  const [state, setState] = useState({ status: 'loading', view: null, plans: [], error: null });
  const [historyKey, setHistoryKey] = useState(0);
  const [trialPlan, setTrialPlan] = useState(null); // plan awaiting confirmation
  const [trialBusy, setTrialBusy] = useState(false);

  const load = useCallback(async () => {
    setState((s) => ({ ...s, status: s.view ? 'refreshing' : 'loading', error: null }));
    try {
      const [view, planData] = await Promise.all([getSubscription(), listPlans({ limit: 50 })]);
      setState({ status: 'ready', view, plans: planData.plans, error: null });
    } catch (e) {
      setState((s) => ({ status: 'error', view: s.view, plans: s.plans, error: describeError(e) }));
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    headingRef.current?.focus();
  }, []);

  // A change anywhere re-reads everything shown here and the plan hints used elsewhere in the app.
  const changed = useCallback(() => {
    load();
    setHistoryKey((k) => k + 1);
    entitlementsContext.reload();
  }, [load, entitlementsContext]);

  const confirmTrial = async () => {
    setTrialBusy(true);
    try {
      await startTrial(trialPlan.id);
      toast.success(`Your ${trialPlan.name} free trial has started.`);
      setTrialPlan(null);
      changed();
    } catch (e) {
      const info = describeError(e);
      setTrialPlan(null);
      toast.error(info.message);
      if (info.kind === 'conflict') changed(); // e.g. a trial already started in another tab
    } finally {
      setTrialBusy(false);
    }
  };

  // The platform manages subscriptions from its own area; this page is the institute's.
  if (user && user.role === 'super_admin') return <Navigate to="/platform/subscriptions" replace />;

  const { view, plans } = state;
  const subscription = view ? view.subscription : null;
  const current = subscription && subscription.isCurrent ? subscription : null;
  const forbidden = state.status === 'error' && state.error.kind === 'forbidden';

  const numeric = entitlementsContext.entitlements.filter((e) => e.type === 'number');
  const features = entitlementsContext.entitlements.filter((e) => e.type === 'boolean');
  const planChoices = plans;
  const canStartTrial = view?.trialEligible && plans.some((plan) => plan.trialDays > 0);

  return (
    <DashboardLayout>
      <div className="mx-auto max-w-6xl">
        <PageTitle subtitle="Your plan, what it includes and how much of it you are using.">
          <span ref={headingRef} tabIndex={-1} className="focus:outline-none">Subscription</span>
        </PageTitle>

        {state.status === 'loading' && <LoadingState />}

        {forbidden && (
          <EmptyState
            title="Only institute administrators can manage the subscription"
            description="Ask the owner of your institute if you need to know about your plan."
          />
        )}

        {state.status === 'error' && !forbidden && (
          <Alert variant="error" title="Could not load your subscription">
            <p>{state.error.message}</p>
            <Button size="sm" variant="secondary" className="mt-2" onClick={load}>Try again</Button>
          </Alert>
        )}

        {view && (
          <div className={`space-y-8 ${state.status === 'refreshing' ? 'opacity-60 transition-opacity' : ''}`} aria-busy={state.status === 'refreshing'}>
            {/* ── current subscription ── */}
            <section aria-labelledby="current-heading">
              <SectionHeading id="current-heading">Current plan</SectionHeading>
              {subscription ? (
                <Card>
                  <Card.Body>
                    <SubscriptionSummary subscription={subscription} audience="institute" />
                    <div className="mt-6">
                      <SubscriptionActionBar subscription={subscription} scope="institute" plans={planChoices} onChanged={changed} />
                    </div>
                  </Card.Body>
                </Card>
              ) : (
                <EmptyState
                  title="You don’t have a subscription yet"
                  description={canStartTrial
                    ? 'Compare plans and choose a free trial for your institute.'
                    : 'Contact DIKSHA support to ask about setting up a subscription for your institute.'}
                  action={plans.length > 0
                    ? <a href="#plans-heading" className={planActionClass}>View available plans</a>
                    : <Link to="/support" className={planActionClass}>Contact support</Link>}
                />
              )}
              {subscription && !current && (
                <p className="mt-3 text-sm text-slate-600">
                  {canStartTrial ? 'You can start a free trial below.' : 'Contact DIKSHA support to set up a plan for your institute.'}
                </p>
              )}
            </section>

            <SaasBillingPanel subscription={subscription} onRefresh={changed} />

            {/* ── usage ── */}
            {numeric.length > 0 && (
              <section aria-labelledby="usage-heading">
                <SectionHeading id="usage-heading" subtitle="Counted live from your institute’s data.">Usage</SectionHeading>
                <Card>
                  <Card.Body>
                    <div className="grid grid-cols-1 gap-x-10 gap-y-5 md:grid-cols-2">
                      {numeric.map((e) => <UsageMeter key={e.key} entitlement={e} />)}
                    </div>
                    {features.length > 0 && (
                      <div className="mt-6 border-t border-slate-100 pt-5">
                        <h3 className="mb-3 text-sm font-semibold text-slate-900">Features</h3>
                        <EntitlementList entitlements={features} className="sm:columns-2" />
                      </div>
                    )}
                    {!entitlementsContext.active && (
                      <p className="mt-5 text-sm text-slate-500">Nothing is included until a plan is active.</p>
                    )}
                  </Card.Body>
                </Card>
              </section>
            )}

            {/* ── plans ── */}
            <section aria-labelledby="plans-heading">
              <SectionHeading id="plans-heading" subtitle={current ? 'To change plans, send a request to the DIKSHA team.' : undefined}>
                Plans
              </SectionHeading>
              {plans.length === 0 ? (
                <EmptyState
                  title="No plans are available right now"
                  description="Contact the DIKSHA team to ask about plan availability."
                  action={<Link to="/support" className={planActionClass}>Contact support</Link>}
                />
              ) : (
                <>
                  {!current && !canStartTrial && (
                    <p className="mb-4 text-sm text-slate-600">
                      To get a plan for your institute, <Link to="/support" className="font-semibold text-primary-700 hover:underline focus-ring">contact support</Link>.
                    </p>
                  )}
                  <ul className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4" aria-label="Available plans">
                    {plans.map((plan) => {
                      const isCurrent = Boolean(current && current.plan && current.plan.id === plan.id);
                      const canTrial = view.trialEligible && plan.trialDays > 0;
                      return (
                        <li key={plan.id}>
                          <PlanCard plan={plan} current={isCurrent} headingLevel={3}>
                            {canTrial && (
                              <Button onClick={() => setTrialPlan(plan)}>
                                Start free trial
                                <span className="sr-only"> on {plan.name} ({trialText(plan)})</span>
                              </Button>
                            )}
                          </PlanCard>
                        </li>
                      );
                    })}
                  </ul>
                </>
              )}
            </section>

            {/* ── history ── */}
            <section aria-labelledby="history-heading">
              <SectionHeading id="history-heading" subtitle="Every change to your subscription, newest first.">History</SectionHeading>
              <Card>
                <Card.Body>
                  <SubscriptionHistory reloadKey={historyKey} />
                </Card.Body>
              </Card>
            </section>
          </div>
        )}
      </div>

      <ConfirmationDialog
        isOpen={Boolean(trialPlan)}
        onClose={() => !trialBusy && setTrialPlan(null)}
        onConfirm={confirmTrial}
        isLoading={trialBusy}
        title={trialPlan ? `Start a free trial of ${trialPlan.name}?` : ''}
        message={trialPlan ? `You get ${trialPlan.trialDays} days to try everything in the ${trialPlan.name} plan. No payment is taken. A trial can be started only once.` : ''}
        confirmText="Start free trial"
      />
    </DashboardLayout>
  );
};

export default SubscriptionPage;
