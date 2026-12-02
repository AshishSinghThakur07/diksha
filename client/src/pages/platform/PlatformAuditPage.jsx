import { Link, useSearchParams } from 'react-router-dom';
import { Building2, ClipboardList, Globe, Palette, ShieldCheck } from 'lucide-react';
import { DashboardLayout } from '../../layouts';
import { Select } from '../../components/forms';
import { EmptyState } from '../../components/data-display';
import { useOperations } from '../../services/platformOperationsService';
import { IconTile, OperationsError, OperationsHeader, OperationsLoading, Status } from './OperationsUi';

const eventInfo = {
  'institute.status': ['Institute status changed', ShieldCheck, 'violet'],
  'institute.sessions_revoked': ['Institute sessions revoked', ShieldCheck, 'amber'],
  'institute.entitlement_updated': ['Entitlement override changed', ShieldCheck, 'blue'],
  'domain.requested': ['Custom domain requested', Globe, 'blue'],
  'domain.checked': ['Custom domain checked', Globe, 'teal'],
  'domain.removed': ['Custom domain removed', Globe, 'amber'],
  'domain.challenge_renewed': ['DNS challenge renewed', Globe, 'blue'],
  'branding.updated': ['Branding updated', Palette, 'violet'],
  'platform.configuration_updated': ['Platform settings updated', ShieldCheck, 'violet'],
};
const stamp = new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'UTC' });

function AuditEntry({ event }) {
  const [title, icon, tone] = eventInfo[event.event_type];
  const detail = event.detail;
  return (
    <li className="flex min-w-0 items-start gap-3 border-b border-line py-4 last:border-0">
      <IconTile icon={icon} tone={tone} />
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
          <p className="text-sm font-semibold text-ink">{title}</p>
          <time dateTime={event.created_at} className="text-xs text-muted">{stamp.format(new Date(event.created_at))} UTC</time>
        </div>
        <p className="mt-1 break-words text-xs text-muted">
          <Link to={`/platform/institutes/${event.institute_id}`} className="focus-ring rounded-sm font-semibold text-[var(--signal-blue)] hover:underline">{event.institute_name}</Link>
          {' · '}{event.actor_name || 'System'}
        </p>
        {(detail.from || detail.status) && <div className="mt-2 flex flex-wrap items-center gap-1.5">
          {detail.from && <><Status value={detail.from} /><span className="text-xs text-muted">to</span></>}
          <Status value={detail.to || detail.status} />
        </div>}
        {detail.reason && <p className="mt-2 break-words text-sm text-muted">{detail.reason}</p>}
        {detail.key && <p className="mt-2 break-words font-mono text-xs text-muted">
          {detail.key} · {JSON.stringify(detail.previous)} → {JSON.stringify(detail.value)}
        </p>}
        {detail.configuration && <p className="mt-2 text-xs text-muted">
          DNS validity {detail.configuration.domainChallengeHours} hours · Usage collection {detail.configuration.collectUsage ? 'on' : 'off'}
        </p>}
        {detail.hostname && <p className="mt-2 break-all font-mono text-xs text-muted">{detail.hostname}</p>}
      </div>
    </li>
  );
}

export default function PlatformAuditPage() {
  const [params, setParams] = useSearchParams();
  const instituteId = params.get('instituteId') || undefined;
  const type = params.get('type') || undefined;
  const before = params.get('before') || undefined;
  const result = useOperations('/platform/audit', { instituteId, type, before });
  const institute = useOperations(`/platform/institutes/${instituteId}`, undefined, { enabled: Boolean(instituteId) });
  const update = (name, value) => {
    const next = new URLSearchParams(params);
    if (value) next.set(name, value);
    else next.delete(name);
    if (name !== 'before') next.delete('before');
    setParams(next);
  };
  return (
    <DashboardLayout>
      <div className="mx-auto max-w-6xl space-y-6">
        <OperationsHeader icon={ClipboardList} tone="violet" title="Audit log"
          description="Review who changed institute access, custom domains, and branding." />
        <section className="ops-panel p-4 sm:p-6" aria-label="Administrative events">
          <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
            <div className="w-full sm:w-60">
              <Select label="Event type" placeholder="" value={type || ''} onChange={(event) => update('type', event.target.value)}>
                <option value="">All events</option>
                {Object.entries(eventInfo).map(([value, [label]]) => <option key={value} value={value}>{label}</option>)}
              </Select>
            </div>
            {instituteId && <span className="ops-signal tone-blue inline-flex min-w-0 flex-wrap items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs">
              <Building2 size={15} aria-hidden="true" /> <span className="break-all">{institute.data?.name || instituteId}</span>
              <button type="button" className="focus-ring rounded-sm font-semibold underline" onClick={() => update('instituteId')}>Clear institute filter</button>
            </span>}
          </div>
          {result.isPending && <OperationsLoading />}
          {result.error && <OperationsError error={result.error} retry={result.refetch} />}
          {result.data?.items.length === 0 && <EmptyState title="No audit events found" description="Try another event filter or check back after a change." />}
          {result.data?.items.length > 0 && <ol>{result.data.items.map((event) => <AuditEntry key={event.id} event={event} />)}</ol>}
          {(before || result.data?.nextCursor) && <div className="mt-4 flex flex-wrap items-center justify-between gap-2 text-sm font-semibold text-[var(--signal-blue)]">
            {before && <button type="button" className="focus-ring rounded-md p-2 hover:underline" onClick={() => update('before')}>Latest events</button>}
            {result.data?.nextCursor && <button type="button" className="focus-ring ml-auto rounded-md p-2 hover:underline"
              onClick={() => update('before', result.data.nextCursor)}>Older events</button>}
          </div>}
        </section>
      </div>
    </DashboardLayout>
  );
}
