// client/src/components/dashboard/PlatformAlerts.jsx
// What needs the platform administrator's attention, as the server computed it: only conditions that are true right now (a count above
// zero), each with a count and a way to act. No alert is ever shown "just in case" — when nothing needs attention, it says so.
// The severity is written out ("Needs attention" / "For your information"), never only a colour.

import React from 'react';
import { Link } from 'react-router-dom';
import { Badge } from '../data-display';
import { SectionNote } from './DashboardSection';
import { alertTone, safePath } from '../../utils/dashboardPresentation';

export const PlatformAlerts = ({ alerts }) => {
  if (!Array.isArray(alerts) || alerts.length === 0) {
    return <SectionNote title="Nothing needs attention right now">Subscriptions are in good order. This list fills in if one needs a look.</SectionNote>;
  }

  return (
    <ul aria-label="Alerts" className="divide-y divide-slate-100">
      {alerts.map((alert) => {
        const tone = alertTone(alert.severity);
        const to = safePath(alert.to);
        return (
          <li key={alert.id} className="flex flex-col gap-1.5 py-3 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
            <div className="min-w-0">
              <Badge variant={tone.variant} size="sm">{tone.label}</Badge>
              <p className="mt-1 text-sm text-slate-900">{alert.message}</p>
            </div>
            {to && (
              <Link
                to={to}
                className="inline-flex min-h-[44px] shrink-0 items-center rounded-md text-sm font-medium text-primary-700 underline underline-offset-2 hover:no-underline focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-500"
              >
                Review<span className="sr-only">: {alert.message}</span>
              </Link>
            )}
          </li>
        );
      })}
    </ul>
  );
};

export default PlatformAlerts;
