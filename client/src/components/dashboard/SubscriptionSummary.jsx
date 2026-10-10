// client/src/components/dashboard/SubscriptionSummary.jsx
// The institute's subscription and plan usage, from the Module 07 services via the dashboard API. It shows the plan, the status in
// words, the dates the server computed, and the metered limits (reusing the subscription page's UsageMeter). It never shows a price and
// never offers a payment: changing a plan happens on the subscription page.
//
//   subscription.available === false   said so ("unavailable"), not shown as "no subscription"
//   no subscription                    says so, with the server's reason
//   usage unavailable / not measured   said so; a limit with no measurement reads "Up to N", never "0 used"

import React from 'react';
import { Badge } from '../data-display';
import { UsageMeter } from '../subscription/UsageMeter';
import { SectionNote } from './DashboardSection';
import { statusMeta, formatDate } from '../../utils/subscriptionPresentation';
import { describeSubscriptionTiming } from '../../utils/dashboardPresentation';

export const SubscriptionSummary = ({ subscription, usage }) => {
  if (!subscription || subscription.available === false) {
    return <SectionNote tone="unavailable" title="Subscription details are unavailable right now">Try again in a moment.</SectionNote>;
  }

  if (!subscription.hasSubscription) {
    return (
      <SectionNote title="No subscription yet">
        {subscription.denial ? subscription.denial.message : 'Your institute does not have a subscription.'}
      </SectionNote>
    );
  }

  const meta = statusMeta(subscription.status);
  const timing = describeSubscriptionTiming(subscription, formatDate);
  const meters = usage && usage.available !== false && usage.active ? usage.items.map((item) => ({ ...item, type: 'number' })) : [];

  return (
    <div>
      <div className="flex flex-wrap items-center gap-2">
        <p className="text-lg font-semibold text-slate-900">{subscription.plan ? subscription.plan.name : 'Plan unavailable'}</p>
        <Badge variant={meta.variant} dot>{subscription.statusLabel || meta.label}</Badge>
      </div>
      {timing.length > 0 && (
        <ul className="mt-1.5 space-y-0.5 text-sm text-slate-600">
          {timing.map((line) => <li key={line}>{line}</li>)}
        </ul>
      )}
      {subscription.denial && <p className="mt-2 text-sm font-medium text-amber-800">{subscription.denial.message}</p>}

      <div className="mt-5 border-t border-slate-100 pt-4">
        <h3 className="text-sm font-semibold text-slate-900">Plan usage</h3>
        {usage && usage.available === false ? (
          <p className="mt-2 text-sm text-slate-600">Usage is unavailable right now.</p>
        ) : meters.length > 0 ? (
          <div className="mt-3 space-y-4">
            {meters.map((entitlement) => <UsageMeter key={entitlement.key} entitlement={entitlement} />)}
          </div>
        ) : (
          <p className="mt-2 text-sm text-slate-600">There are no limits to show for this subscription.</p>
        )}
      </div>
    </div>
  );
};

export default SubscriptionSummary;
