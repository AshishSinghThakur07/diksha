// client/src/components/subscription/UsageMeter.jsx
// "3 of 5 branches" with a progress bar. Accessible: the figures are real text (never only a bar or a colour), the bar is a
// labelled role="progressbar" with a spoken value, and a near/full state adds words ("Limit reached").
// Display only — the server enforces the limit.

import React, { useId } from 'react';
import { LEVEL_STYLES, usageLevel, usagePercent, usageText } from '../../utils/subscriptionPresentation';

export const UsageMeter = ({ entitlement, className = '' }) => {
  const labelId = useId();
  const level = usageLevel(entitlement);
  const style = LEVEL_STYLES[level];
  const hasBar = (level === 'ok' || level === 'near' || level === 'full') && entitlement.limit > 0;

  return (
    <div className={className}>
      <div className="flex items-baseline justify-between gap-3">
        <span id={labelId} className="text-sm font-medium text-slate-800">{entitlement.label}</span>
        <span className={`text-sm ${style.text}`}>{entitlement.limit === 0 ? 'Not included' : usageText(entitlement)}</span>
      </div>
      {hasBar && (
        <div
          role="progressbar"
          aria-labelledby={labelId}
          aria-valuemin={0}
          aria-valuemax={entitlement.limit}
          aria-valuenow={Math.min(entitlement.used, entitlement.limit)}
          aria-valuetext={usageText(entitlement)}
          className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-slate-100"
        >
          <div className={`h-full rounded-full transition-all duration-300 ${style.bar}`} style={{ width: `${usagePercent(entitlement)}%` }} />
        </div>
      )}
      {style.note && <p className={`mt-1 text-xs font-medium ${style.text}`}>{style.note}</p>}
    </div>
  );
};

export default UsageMeter;
