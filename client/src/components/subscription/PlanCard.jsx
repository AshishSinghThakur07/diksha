// client/src/components/subscription/PlanCard.jsx
// One plan: price, trial, what it includes. `children` is the footer (buttons) so the same card serves the institute's
// plan comparison and the platform's plan list. There is no "buy" button anywhere: payments do not exist yet.

import React from 'react';
import { Badge } from '../data-display';
import { intervalText, priceText, trialText } from '../../utils/subscriptionPresentation';
import { EntitlementList } from './EntitlementList';
import { PlanStatusBadge } from './SubscriptionBadges';

export const PlanCard = ({ plan, current = false, showStatus = false, headingLevel = 3, children, className = '' }) => {
  const Heading = `h${headingLevel}`;
  const interval = intervalText(plan);
  const trial = trialText(plan);

  return (
    <article
      aria-label={`${plan.name} plan`}
      className={`flex h-full flex-col rounded-xl border bg-white p-5 shadow-card ${current ? 'border-primary-500 ring-1 ring-primary-500' : 'border-slate-200'} ${className}`}
    >
      <div className="flex items-start justify-between gap-2">
        <Heading className="text-lg font-semibold text-slate-900">{plan.name}</Heading>
        <div className="flex shrink-0 flex-wrap justify-end gap-1.5">
          {current && <Badge variant="primary">Current plan</Badge>}
          {showStatus && <PlanStatusBadge status={plan.status} />}
        </div>
      </div>

      <p className="mt-3 flex items-baseline gap-1.5">
        <span className="text-2xl font-semibold tabular-nums tracking-tight text-ink">{priceText(plan)}</span>
        {interval && <span className="text-sm text-slate-500">{interval}</span>}
      </p>
      {trial && <p className="mt-0.5 text-xs font-medium text-primary-700">{trial}</p>}
      {plan.description && <p className="mt-3 text-sm text-slate-600">{plan.description}</p>}

      <div className="mt-4 flex-1 border-t border-slate-100 pt-4">
        <EntitlementList entitlements={plan.entitlements} />
      </div>

      {children && <div className="mt-5 flex flex-col gap-2">{children}</div>}
    </article>
  );
};

export default PlanCard;
