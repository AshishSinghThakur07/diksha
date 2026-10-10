// client/src/components/subscription/EntitlementList.jsx
// What a plan includes. Each row says "Included" / "Not included" in text (hidden visually for sighted users who see the icon,
// read out for screen readers) so the answer never depends on colour or icon alone.

import React from 'react';
import { isIncluded, limitText } from '../../utils/subscriptionPresentation';

const Check = () => (
  <svg className="mt-0.5 h-4 w-4 shrink-0 text-green-600" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M5 13l4 4L19 7" />
  </svg>
);

const Dash = () => (
  <svg className="mt-0.5 h-4 w-4 shrink-0 text-slate-300" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M6 12h12" />
  </svg>
);

export const EntitlementList = ({ entitlements, className = '' }) => (
  <ul className={`space-y-2 ${className}`}>
    {entitlements.map((e) => {
      const included = isIncluded(e);
      return (
        <li key={e.key} className={`flex items-start gap-2 text-sm ${included ? 'text-slate-800' : 'text-slate-500'}`}>
          {included ? <Check /> : <Dash />}
          <span>
            <span className="sr-only">{included ? 'Included: ' : 'Not included: '}</span>
            {e.label}
            {e.type === 'number' && included && <span className="text-slate-500">{`: ${limitText(e)}`}</span>}
          </span>
        </li>
      );
    })}
  </ul>
);

export default EntitlementList;
