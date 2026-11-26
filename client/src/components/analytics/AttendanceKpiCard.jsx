// client/src/components/analytics/AttendanceKpiCard.jsx
import React from 'react';
import { TrendingDown, TrendingUp, Minus } from 'lucide-react';
import { Card } from '../ui';

const TONE_CLASSES = {
  primary: 'bg-primary-50 text-primary-700 border-primary-100',
  emerald: 'bg-emerald-50 text-emerald-700 border-emerald-100',
  amber: 'bg-amber-50 text-amber-700 border-amber-100',
  rose: 'bg-rose-50 text-rose-700 border-rose-100',
  slate: 'bg-slate-50 text-slate-700 border-slate-200',
};

export const AttendanceKpiCard = ({
  title,
  value,
  subtitle = '',
  delta = null,
  direction = null,
  icon: Icon = null,
  tone = 'slate',
}) => {
  const badgeTone = TONE_CLASSES[tone] || TONE_CLASSES.slate;
  const hasDelta = delta !== null && delta !== undefined;

  return (
    <Card className="h-full">
      <Card.Body className="flex flex-col justify-between gap-2">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-xs font-medium uppercase tracking-wide text-slate-500">{title}</p>
            <p className="mt-1 text-2xl font-bold text-slate-900">{value ?? '—'}</p>
          </div>
          {Icon && (
            <span className={`inline-flex h-9 w-9 items-center justify-center rounded-lg border ${badgeTone}`} aria-hidden="true">
              <Icon className="h-4 w-4" />
            </span>
          )}
        </div>
        {(subtitle || hasDelta) && (
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
            <span>{subtitle}</span>
            {hasDelta && (
              <span
                className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-semibold ${
                  direction === 'up'
                    ? 'bg-emerald-50 text-emerald-700'
                    : direction === 'down'
                      ? 'bg-rose-50 text-rose-700'
                      : 'bg-slate-100 text-slate-700'
                }`}
              >
                {direction === 'up' ? (
                  <TrendingUp className="h-3 w-3" />
                ) : direction === 'down' ? (
                  <TrendingDown className="h-3 w-3" />
                ) : (
                  <Minus className="h-3 w-3" />
                )}
                {delta > 0 ? `+${delta}%` : `${delta}%`}
              </span>
            )}
          </div>
        )}
      </Card.Body>
    </Card>
  );
};

export default AttendanceKpiCard;
