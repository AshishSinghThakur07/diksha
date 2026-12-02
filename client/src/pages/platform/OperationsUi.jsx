import { AlertCircle } from 'lucide-react';
import { Button } from '../../components/ui';
import { Skeleton } from '../../components/data-display';

const statusStyles = {
  active: ['Active', 'teal'], suspended: ['Suspended', 'amber'], archived: ['Archived', 'neutral'],
  pending: ['Pending', 'violet'], inactive: ['Inactive', 'neutral'],
  ready: ['HTTPS ready', 'teal'], recheck_required: ['Recheck required', 'amber'],
  awaiting_dns: ['Awaiting DNS proof', 'amber'], awaiting_routing: ['Awaiting CNAME', 'amber'],
  awaiting_tls: ['Awaiting certificate', 'blue'], trialing: ['Trialing', 'violet'],
  past_due: ['Past due', 'amber'], paused: ['Paused', 'neutral'],
};

export function Status({ value }) {
  const [label, tone] = statusStyles[value] || [value, 'neutral'];
  return <span className={`ops-signal tone-${tone} inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold`}>
    <span className="h-1.5 w-1.5 rounded-full bg-current" aria-hidden="true" />{label}
  </span>;
}

export function IconTile({ icon: Icon, tone = 'blue' }) {
  return <span className={`ops-signal tone-${tone} grid h-10 w-10 shrink-0 place-items-center rounded-xl`} aria-hidden="true"><Icon size={19} strokeWidth={1.8} /></span>;
}

export function OperationsHeader({ icon, tone, title, description, actions }) {
  return (
    <header className="flex flex-wrap items-end justify-between gap-4 pb-1">
      <div className="min-w-0">
        <IconTile icon={icon} tone={tone} />
        <h1 className="mt-3 break-words text-3xl font-semibold tracking-tight sm:text-4xl">{title}</h1>
        <p className="mt-2 max-w-xl text-sm leading-relaxed text-muted sm:text-base">{description}</p>
      </div>
      {actions}
    </header>
  );
}

export function OperationsError({ error, retry }) {
  return <div role="alert" className="ops-signal tone-red flex flex-wrap items-center gap-3 rounded-xl p-3 text-sm">
    <AlertCircle size={17} aria-hidden="true" />
    <p className="min-w-0 flex-1">{error.message}</p>
    {retry && <Button variant="secondary" size="sm" onClick={retry}>Try again</Button>}
  </div>;
}

export function OperationsLoading() {
  return <div aria-label="Loading" aria-busy="true"><Skeleton className="h-32 rounded-xl" /></div>;
}

export const shortDate = (date) => date ? new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium' }).format(new Date(date)) : '—';
