// client/src/components/analytics/AttendanceInsightCard.jsx
import React from 'react';
import { AlertTriangle, CheckCircle2, Info, ShieldAlert } from 'lucide-react';
import { Card } from '../ui';
import { EmptyState } from '../data-display';

const SEVERITY_STYLE = {
  critical: { box: 'border-rose-200 bg-rose-50/70', badge: 'bg-rose-100 text-rose-800', Icon: ShieldAlert },
  warning: { box: 'border-amber-200 bg-amber-50/70', badge: 'bg-amber-100 text-amber-800', Icon: AlertTriangle },
  positive: { box: 'border-emerald-200 bg-emerald-50/70', badge: 'bg-emerald-100 text-emerald-800', Icon: CheckCircle2 },
  info: { box: 'border-sky-200 bg-sky-50/70', badge: 'bg-sky-100 text-sky-800', Icon: Info },
};

export const AttendanceInsightCard = ({ insights = [], title = 'Rule-Based Attendance Insights' }) => {
  return (
    <Card>
      <Card.Header>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold text-slate-900">{title}</h2>
            <p className="text-xs text-slate-500">Deterministic observations traced to database attendance metrics</p>
          </div>
          <span className="text-xs font-medium text-slate-500">{insights.length} insight(s)</span>
        </div>
      </Card.Header>
      <Card.Body>
        {insights.length === 0 ? (
          <EmptyState headingLevel={3} title="No insights triggered" description="Insights appear once attendance sessions fall under monitored rules." />
        ) : (
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {insights.map((ins) => {
              const style = SEVERITY_STYLE[ins.severity] || SEVERITY_STYLE.info;
              const Icon = style.Icon;
              return (
                <div key={ins.id} className={`rounded-lg border p-3.5 ${style.box}`}>
                  <div className="flex items-start gap-2.5">
                    <Icon className="mt-0.5 h-4 w-4 shrink-0 text-slate-700" aria-hidden="true" />
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className={`inline-block rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase ${style.badge}`}>
                          {ins.severity}
                        </span>
                        {ins.period && <span className="text-[11px] text-slate-500">{ins.period}</span>}
                      </div>
                      <h3 className="mt-1 text-sm font-semibold text-slate-900">{ins.title}</h3>
                      <p className="mt-0.5 text-xs text-slate-700">{ins.message}</p>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </Card.Body>
    </Card>
  );
};

export default AttendanceInsightCard;
