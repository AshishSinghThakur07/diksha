// client/src/components/dashboard/QuickActions.jsx
// Role-appropriate shortcuts, exactly as the server returned them: `{ id, label, to, enabled, reason }`.
//
//   enabled + to     a real link (every destination is checked against App.jsx by a test, so none can be a broken page)
//   otherwise        NOT a link: a disabled item with the REASON written out (visible text — not only a tooltip, which touch and
//                    keyboard users would never see) so nobody is left wondering why it does nothing
//
// Touch targets are at least 44 px tall.

import React from 'react';
import { Link } from 'react-router-dom';
import { safePath } from '../../utils/dashboardPresentation';

const BASE = 'flex min-h-[44px] w-full items-center justify-between gap-3 rounded-xl border px-4 py-3 text-sm font-medium';

const Arrow = () => (
  <svg className="h-4 w-4 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
  </svg>
);

/** `columns` is the grid layout from "sm" up, written out in full so Tailwind can see the class names. */
export const QuickActions = ({ actions, columns = 'sm:grid-cols-2 xl:grid-cols-1' }) => {
  if (!Array.isArray(actions) || actions.length === 0) return null;

  return (
    <ul className={`grid grid-cols-1 gap-2 ${columns}`} aria-label="Quick actions">
      {actions.map((a) => (
        <li key={a.id}>
          {a.enabled && safePath(a.to) ? (
            <Link
              to={safePath(a.to)}
              className={`${BASE} border-slate-200 bg-white text-slate-800 shadow-sm hover:border-primary-300 hover:bg-primary-50/40 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-500`}
            >
              <span>{a.label}</span>
              <Arrow />
            </Link>
          ) : (
            <div aria-disabled="true" className={`${BASE} flex-col !items-start justify-center gap-0.5 border-dashed border-slate-300 bg-slate-50 text-slate-600`}>
              <span>{a.label}</span>
              {a.reason && <span className="text-xs font-normal">{a.reason}</span>}
            </div>
          )}
        </li>
      ))}
    </ul>
  );
};

export default QuickActions;
