// client/src/components/dashboard/MetricCard.jsx
// A single metric: what it measures, its value, an optional hint. Semantics: a description list (term = what it is, description = value),
// so a screen reader announces "Branches: 3". A value that the server could not produce is shown as UNAVAILABLE (with the reason when
// there is one) — never as 0, never as a placeholder number.
//
// `to` makes the whole card one link (the label is the link text; a stretched pseudo-element extends the target to the card), which is
// the accessible way to build a card link: one focus stop, one name, a visible focus ring.

import React from 'react';
import { Link } from 'react-router-dom';
import { formatCount } from '../../utils/dashboardPresentation';
import { MotionEntrance } from '../ui/MotionEntrance';

export const MetricGrid = ({ label, children, className = '' }) => (
  <dl aria-label={label} className={`grid grid-cols-1 gap-3 min-[420px]:grid-cols-2 lg:grid-cols-4 ${className}`}>
    {children}
  </dl>
);

const TONES = {
  default: 'text-slate-900',
  success: 'text-green-700',
  warning: 'text-amber-700',
  danger: 'text-red-700',
};

/**
 * @param {{ label: string, value: number|string|null|undefined, hint?: string, tone?: keyof typeof TONES,
 *           unavailable?: boolean, unavailableReason?: string, to?: string }} props
 *   value:  a number is formatted as a count; a string is shown as is; null / undefined / a non-count number is unavailable
 */
export const MetricCard = ({ label, value, hint, tone = 'default', unavailable = false, unavailableReason, to }) => {
  const text = typeof value === 'number' ? formatCount(value) : typeof value === 'string' && value !== '' ? value : null;
  const missing = unavailable || text === null;

  return (
    <div className="relative min-w-0 rounded-xl border border-line bg-surface p-4 shadow-card focus-within:ring-2 focus-within:ring-primary-500">
      <dt className="text-sm font-medium text-muted">
        {to ? (
          <Link to={to} className="focus:outline-none after:absolute after:inset-0 after:rounded-xl hover:underline">
            {label}
          </Link>
        ) : (
          label
        )}
      </dt>
      <dd className="mt-1.5">
        {missing ? (
          <span className="text-base font-medium text-slate-600">Unavailable</span>
        ) : (
          <MotionEntrance className={`inline-block break-all text-3xl font-semibold tabular-nums tracking-tight ${TONES[tone] || TONES.default}`}>
            {text}
          </MotionEntrance>
        )}
        {missing && unavailableReason && <span className="mt-0.5 block text-xs text-slate-600">{unavailableReason}</span>}
        {!missing && hint && <span className="mt-0.5 block text-xs text-slate-600">{hint}</span>}
      </dd>
    </div>
  );
};

export default MetricCard;
