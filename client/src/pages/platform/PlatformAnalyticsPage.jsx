import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { Activity, Download, IndianRupee, Receipt, Wallet } from 'lucide-react';
import { Bar, BarChart, ResponsiveContainer, XAxis, YAxis } from 'recharts';
import { DashboardLayout } from '../../layouts';
import { Button } from '../../components/ui';
import { Input } from '../../components/forms';
import { downloadCollections, useOperations } from '../../services/platformOperationsService';
import { IconTile, OperationsError, OperationsHeader, OperationsLoading, Status } from './OperationsUi';

const inr = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 2 });
const monthName = new Intl.DateTimeFormat('en-IN', { month: 'short', year: 'numeric', timeZone: 'UTC' });
const money = (minor) => inr.format(minor / 100);

function Collections({ report }) {
  const refunds = new Map(report.refundHistory.map((row) => [row.month, row.amount]));
  return (
    <section className="ops-panel min-w-0 p-4 sm:p-6" aria-labelledby="collections-title">
      <h2 id="collections-title" className="text-lg">Monthly collections</h2>
      <p className="mb-4 mt-1 text-sm text-muted">Paid subscription invoices, grouped by payment month in UTC.</p>
      {report.totals.gross > 0 && <div className="mb-4 h-36 min-w-0" aria-hidden="true">
        <ResponsiveContainer width="100%" height="100%" minWidth={0}>
          <BarChart data={report.months} accessibilityLayer={false} margin={{ left: 0, right: 0, top: 6, bottom: 0 }}>
            <XAxis dataKey="month" tick={{ fontSize: 10, fill: 'currentColor' }} tickFormatter={(month) => month.slice(5)} />
            <YAxis hide />
            <Bar dataKey="gross" fill="var(--signal-blue)" radius={[4, 4, 0, 0]} maxBarSize={40} isAnimationActive={false} />
          </BarChart>
        </ResponsiveContainer>
      </div>}
      <div className="focus-ring rounded-sm overflow-x-auto" role="region" aria-label="Monthly collections table" tabIndex={0}>
        <table className="w-full min-w-[27rem] text-left text-sm">
          <thead className="bg-slate-100 text-xs text-ink"><tr className="border-b border-line">
            <th scope="col" className="py-3 pl-2 pr-3">Month</th><th scope="col" className="py-3 pr-3 text-right">Net</th><th scope="col" className="py-3 pr-3 text-right">GST</th>
            <th scope="col" className="py-3 pr-3 text-right">Collected</th><th scope="col" className="py-3 pr-2 text-right">Refunded</th>
          </tr></thead>
          <tbody className="text-ink">
            {report.months.map(({ month, net, gst, gross }) => (
              <tr key={month} className="border-b border-line last:border-0">
                <th scope="row" className="py-3 pl-2 pr-3 font-medium">
                  {monthName.format(new Date(`${month}-01T00:00:00Z`))}
                </th>
                <td className="py-3 pr-3 text-right tabular-nums">{money(net)}</td>
                <td className="py-3 pr-3 text-right tabular-nums">{money(gst)}</td>
                <td className="py-3 pr-3 text-right font-semibold tabular-nums">{money(gross)}</td>
                <td className="py-3 pr-2 text-right tabular-nums">{money(refunds.get(month) || 0)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

const percent = (numerator, total) => total > 0 ? `${(numerator / total * 100).toFixed(1)}%` : '—';
const featureLabels = { classes: 'Classes', assessments: 'Assessments', learning: 'Learning', fees: 'Fees' };

function GrowthAndEngagement({ report }) {
  const growth = report.growth;
  return (
    <div className="grid items-start gap-4 xl:grid-cols-[1.5fr,1fr]">
      <section className="ops-panel p-4 sm:p-6" aria-labelledby="growth-title">
        <h2 id="growth-title" className="text-lg">Growth and retention</h2>
        <p className="mt-1 text-sm text-muted">Based on paid invoice activity and subscription history in the selected period.</p>
        <dl className="mt-4 grid gap-2 sm:grid-cols-2">
          {[
            ['Institutes joined', growth.institutes_joined, 'New institute registrations'],
            ['Paying institutes retained', percent(growth.returning_customers, growth.prior_customers), `${growth.returning_customers} of ${growth.prior_customers} prior customers paid again`],
            ['Paying institutes churned', percent(growth.lost_customers, growth.prior_customers), `${growth.lost_customers} prior customers ended a subscription`],
            ['Trial conversion', percent(growth.trials_converted, growth.trials_started), `${growth.trials_converted} of ${growth.trials_started} trials recorded a payment`],
          ].map(([name, value, detail]) => <div className="rounded-xl border border-line bg-canvas p-3" key={name}>
            <dt className="text-sm font-medium text-ink">{name}</dt>
            <dd className="mt-1">
              <span className="block text-xl font-semibold tabular-nums text-ink">{value}</span>
              <span className="mt-1 block text-xs text-muted">{detail}</span>
            </dd>
          </div>)}
        </dl>
      </section>
      <section className="ops-panel p-4 sm:p-6" aria-labelledby="feature-usage-title">
        <h2 id="feature-usage-title" className="text-lg">Feature engagement</h2>
        <p className="mt-1 text-sm text-muted">Daily institute activity. A feature appears when at least five institutes used it in the selected period.</p>
        {report.engagement.length ? <dl className="mt-4 divide-y divide-line">
          {report.engagement.map(({ feature, institutes, institute_days }) => <div key={feature} className="flex flex-wrap justify-between gap-1 py-3 text-sm">
            <dt className="font-medium text-ink">{featureLabels[feature]}</dt>
            <dd className="text-muted">{institutes} institutes · {institute_days} active institute days</dd>
          </div>)}
        </dl> : <p className="mt-4 text-sm text-muted">No reportable usage for these dates.</p>}
      </section>
    </div>
  );
}

function SubscriptionMix({ report }) {
  return (
    <section className="ops-panel p-4 sm:p-6" aria-labelledby="subscription-mix-title">
      <h2 id="subscription-mix-title" className="text-lg">Current subscriptions</h2>
      <p className="mt-1 text-sm text-muted">Snapshot across active institutes.</p>
      <dl className="my-4 grid grid-cols-2 gap-2">
        {Object.entries(report.subscriptions).map(([status, count]) => (
          <div key={status} className="rounded-xl border border-line bg-canvas p-3">
            <dt><Status value={status} /></dt>
            <dd className="mt-2 text-lg font-semibold tabular-nums text-ink">{count}</dd>
          </div>
        ))}
      </dl>
      <h3 className="border-t border-line pt-4 text-sm">Subscriptions by plan</h3>
      {report.plans.length ? <dl className="mt-3 space-y-2 text-sm">
        {report.plans.map(({ code, name, count }) => <div key={code} className="flex justify-between gap-3">
          <dt className="break-words text-muted">{name}</dt><dd className="font-semibold tabular-nums text-ink">{count}</dd>
        </div>)}
      </dl> : <p className="mt-2 text-sm text-muted">No current subscriptions.</p>}
    </section>
  );
}

export default function PlatformAnalyticsPage() {
  const [range, setRange] = useState();
  const [dates, setDates] = useState({});
  const result = useOperations('/platform/analytics', range);
  const download = useMutation({ mutationFn: downloadCollections });
  const report = result.data;
  return (
    <DashboardLayout>
      <div className="mx-auto max-w-6xl space-y-6">
        <OperationsHeader icon={Activity} tone="teal" title="SaaS analytics"
          description="Track DIKSHA subscription collections, GST, and the current plan mix."
          actions={<Button variant="secondary" leftIcon={<Download size={16} />} disabled={!report} isLoading={download.isPending}
            onClick={() => download.mutate({ from: report.from, to: report.to })}>Download CSV</Button>} />
        {download.error && <OperationsError error={download.error} />}
        <form className="ops-panel flex flex-wrap items-end gap-3 p-4 sm:p-5" onSubmit={(event) => {
          event.preventDefault();
          const fields = new FormData(event.currentTarget);
          const from = fields.get('from');
          const to = fields.get('to');
          setDates({ from, to });
          setRange({ from: from || undefined, to: to || undefined });
        }}>
          <div className="w-full sm:w-44"><Input name="from" type="date" label="Paid from (UTC)"
            value={dates.from ?? report?.from ?? ''} onChange={(event) => setDates({ ...dates, from: event.target.value })} /></div>
          <div className="w-full sm:w-44"><Input name="to" type="date" label="Paid through (UTC)"
            value={dates.to ?? report?.to ?? ''} onChange={(event) => setDates({ ...dates, to: event.target.value })} /></div>
          <Button type="submit" className="ops-link">Apply dates</Button>
        </form>
        {result.isPending && <OperationsLoading />}
        {result.error && <OperationsError error={result.error} retry={result.refetch} />}
        {report && <>
          <dl className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {[
              [Wallet, 'blue', 'Total collected', money(report.totals.gross)],
              [IndianRupee, 'teal', 'Net collections', money(report.totals.net)],
              [Receipt, 'violet', 'GST collected', money(report.totals.gst)],
              [Activity, 'amber', 'Paid invoices', report.totals.settled],
              [Wallet, 'violet', 'Monthly recurring revenue', money(report.recurring.mrr)],
              [Activity, 'blue', 'Annual recurring revenue', money(report.recurring.arr)],
              [Receipt, 'amber', 'Recorded refunds', money(report.refunded)],
            ].map(([icon, tone, label, value]) => (
              <div key={label} className="ops-panel p-4">
                <IconTile icon={icon} tone={tone} />
                <dt className="mt-3 text-sm text-muted">{label}</dt>
                <dd className="mt-1 break-words text-xl font-semibold tabular-nums tracking-tight text-ink">{value}</dd>
              </div>
            ))}
          </dl>
          <div className="grid min-w-0 items-start gap-4 xl:grid-cols-[1.5fr,1fr]">
            <Collections report={report} />
            <SubscriptionMix report={report} />
          </div>
          <GrowthAndEngagement report={report} />
        </>}
      </div>
    </DashboardLayout>
  );
}
