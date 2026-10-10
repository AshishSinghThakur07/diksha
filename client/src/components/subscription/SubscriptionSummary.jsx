// client/src/components/subscription/SubscriptionSummary.jsx
// The current (or latest) subscription: plan, status, dates and what the status means. Display only.
// Dates come from the server; "days left" is the server's figure, not computed from the browser clock.

import React from 'react';
import { Alert } from '../feedback';
import { formatDate, intervalText, priceText, statusMeta } from '../../utils/subscriptionPresentation';
import { SubscriptionStatusBadge } from './SubscriptionBadges';

const Fact = ({ label, children }) => (
  <div>
    <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">{label}</dt>
    <dd className="mt-0.5 text-sm text-slate-900">{children}</dd>
  </div>
);

/** @param {{ subscription: object, audience?: 'institute'|'platform' }} props */
export const SubscriptionSummary = ({ subscription, audience = 'institute' }) => {
  const { plan, state } = subscription;
  const meta = statusMeta(subscription.status);
  const interval = plan ? intervalText(plan) : '';

  return (
    <div>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <h2 className="text-xl font-semibold text-slate-900">{plan ? plan.name : 'Unknown plan'}</h2>
        <SubscriptionStatusBadge status={subscription.status} />
        {audience === 'platform' && subscription.lapsePending && (
          <span className="text-xs text-slate-500">(stored as {subscription.storedStatus}; the next sweep will record it)</span>
        )}
      </div>
      <p className="mt-1 text-sm text-slate-600">{meta.description}</p>

      <dl className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {plan && <Fact label="Price">{priceText(plan)}{interval && <span className="text-slate-500"> {interval}</span>}</Fact>}
        <Fact label="Started">{formatDate(subscription.startedAt)}</Fact>
        {subscription.status === 'trialing' && (
          <Fact label="Trial ends">
            {formatDate(subscription.trialEnd)}
            {state.trialDaysLeft !== null && <span className="text-slate-500"> ({state.trialDaysLeft} {state.trialDaysLeft === 1 ? 'day' : 'days'} left)</span>}
          </Fact>
        )}
        {subscription.currentPeriodEnd && (
          <Fact label={subscription.cancelAtPeriodEnd ? 'Ends on' : 'Current period ends'}>{formatDate(subscription.currentPeriodEnd)}</Fact>
        )}
        {subscription.status === 'past_due' && state.graceEndsAt && <Fact label="Access continues until">{formatDate(state.graceEndsAt)}</Fact>}
        {subscription.endedAt && <Fact label="Ended">{formatDate(subscription.endedAt)}</Fact>}
      </dl>

      {subscription.cancelAtPeriodEnd && subscription.isCurrent && (
        <Alert variant="warning" className="mt-5" title="Cancellation scheduled">
          This subscription will be cancelled on {formatDate(subscription.currentPeriodEnd)}. You keep full access until then.
        </Alert>
      )}
      {!state.isEntitled && state.denial && (
        <Alert variant="warning" className="mt-5" title={state.denial.message}>
          {audience === 'institute'
            ? 'Your existing data is safe and can still be viewed. Creating new things that depend on a plan is paused until a plan is active.'
            : 'The institute cannot create anything that depends on a plan until it has an active subscription.'}
        </Alert>
      )}
    </div>
  );
};

export default SubscriptionSummary;
