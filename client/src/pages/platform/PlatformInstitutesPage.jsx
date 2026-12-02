import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, ArrowUpRight, Building2, ClipboardList, Search, ShieldCheck, Users } from 'lucide-react';
import { DashboardLayout } from '../../layouts';
import { Input, Select } from '../../components/forms';
import { Button } from '../../components/ui';
import { EmptyState } from '../../components/data-display';
import { operations, useOperations } from '../../services/platformOperationsService';
import { IconTile, OperationsError, OperationsHeader, OperationsLoading, shortDate, Status } from './OperationsUi';
import { WorkspaceIdentity } from './WorkspaceIdentityPage';
import { InstituteUsage, RevokeSessions } from './InstituteControls';

const statuses = ['active', 'pending', 'suspended', 'inactive', 'archived'];
const label = (status) => status.charAt(0).toUpperCase() + status.slice(1);
const directory = '/platform/institutes';

export function PlatformInstitutesPage() {
  const [search, setSearch] = useState('');
  const [filters, setFilters] = useState({ page: 1 });
  const result = useOperations(directory, filters);
  return (
    <DashboardLayout>
      <div className="mx-auto max-w-6xl space-y-6">
        <OperationsHeader icon={Building2} title="Institutes" description="Find an institute, review its workspace, and manage its access and identity." />
        <section className="ops-panel p-4 sm:p-6" aria-label="Institute directory">
          <form className="mb-5 flex flex-wrap items-end gap-3" onSubmit={(event) => {
            event.preventDefault();
            setFilters({ ...filters, search: search.trim() || undefined, page: 1 });
          }}>
            <div className="min-w-[12rem] flex-1">
              <Input label="Find an institute" leftIcon={<Search size={16} />} value={search} maxLength={120}
                onChange={(event) => setSearch(event.target.value)} placeholder="Name or slug" />
            </div>
            <div className="w-full sm:w-40">
              <Select label="Status" placeholder="" value={filters.status || ''} onChange={(event) => setFilters({
                ...filters, status: event.target.value || undefined, page: 1,
              })}>
                <option value="">All statuses</option>
                {statuses.map((status) => <option key={status} value={status}>{label(status)}</option>)}
              </Select>
            </div>
            <Button type="submit" className="ops-link">Search</Button>
          </form>
          {result.isPending && <OperationsLoading />}
          {result.error && <OperationsError error={result.error} retry={result.refetch} />}
          {result.data?.items.length === 0 && <EmptyState title="No institutes found" description="Try a different name or status." />}
          {result.data?.items.length > 0 && <>
            <ul className="grid gap-3 md:grid-cols-2">
              {result.data.items.map((item) => (
                <li key={item.id} className="min-w-0">
                  <Link to={`${directory}/${item.id}`} className="focus-ring group block h-full rounded-xl border border-line bg-canvas p-4 hover:border-[var(--signal-blue)]">
                    <div className="flex flex-wrap items-start gap-3">
                      <IconTile icon={Building2} />
                      <div className="min-w-0 flex-1">
                        <h2 className="break-words text-base">{item.name}</h2>
                        <p className="mt-1 break-all text-xs text-muted">{item.slug}</p>
                      </div>
                      <Status value={item.status} />
                      <ArrowUpRight size={17} className="text-muted group-hover:text-[var(--signal-blue)]" aria-hidden="true" />
                    </div>
                    <p className="mt-4 break-all border-t border-line pt-3 text-xs text-muted">
                      {item.plan_name || 'No current plan'}{item.hostname && ` · ${item.hostname}`}
                    </p>
                  </Link>
                </li>
              ))}
            </ul>
            <div className="mt-4 flex flex-wrap items-center justify-between gap-2 text-sm text-muted">
              <span aria-live="polite">Page {filters.page}</span>
              <div className="flex gap-2">
                <Button variant="secondary" size="sm" disabled={filters.page <= 1}
                  onClick={() => setFilters({ ...filters, page: filters.page - 1 })}>Previous</Button>
                <Button variant="secondary" size="sm" disabled={!result.data.hasMore}
                  onClick={() => setFilters({ ...filters, page: filters.page + 1 })}>Next</Button>
              </div>
            </div>
          </>}
        </section>
      </div>
    </DashboardLayout>
  );
}

function LifecycleForm({ record, base }) {
  const [status, setStatus] = useState('');
  const [reason, setReason] = useState('');
  const [confirm, setConfirm] = useState(false);
  const client = useQueryClient();
  const change = useMutation({
    mutationFn: () => operations.send('PATCH', `${base}/status`, { status, expectedStatus: record.status, reason }),
    onSuccess: async () => {
      setStatus('');
      setReason('');
      setConfirm(false);
      await client.invalidateQueries({ queryKey: ['operations'] });
    },
  });
  return (
    <section className="ops-panel min-w-0 p-4 sm:p-6" aria-labelledby="workspace-access-title">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex gap-3">
          <IconTile icon={ShieldCheck} tone="teal" />
          <div><h2 id="workspace-access-title" className="text-lg">Workspace access</h2>
            <p className="mt-1 text-sm text-muted">Control whether members can sign in. Changes appear in the audit log.</p></div>
        </div>
        <Status value={record.status} />
      </div>
      {record.allowedStatuses.length > 0 ? (
        <form className="mt-5 space-y-4" onSubmit={(event) => {
          event.preventDefault();
          if (confirm) change.mutate();
          else setConfirm(true);
        }}>
          <div className="grid gap-3 sm:grid-cols-[10rem,1fr]">
            <Select label="New status" value={status} onChange={(event) => setStatus(event.target.value)} required disabled={confirm}
              options={record.allowedStatuses.map((value) => ({ label: label(value), value }))} />
            <Input label="Reason for change" value={reason} onChange={(event) => setReason(event.target.value)}
              required minLength={5} maxLength={300} disabled={confirm} />
          </div>
          {confirm && <p className="ops-signal tone-amber rounded-lg p-3 text-sm">
            Change {record.name} to <strong>{label(status).toLowerCase()}</strong>? {status === 'archived' && 'Archived institutes cannot be reopened from this workspace.'}
          </p>}
          {change.error && <OperationsError error={change.error} />}
          <div className="flex flex-wrap items-center gap-2">
            <Button type="submit" className="ops-link" isLoading={change.isPending}
              disabled={!status || reason.trim().length < 5}>{confirm ? 'Confirm status change' : 'Review change'}</Button>
            {confirm && <Button variant="secondary" disabled={change.isPending} onClick={() => { setConfirm(false); change.reset(); }}>Cancel</Button>}
            <span aria-live="polite" className="text-sm text-muted">{change.isSuccess && 'Status updated.'}</span>
          </div>
        </form>
      ) : <p className="mt-4 text-sm text-muted">{record.platform_home ? 'This institute hosts platform accounts.' : 'Archived institutes have no available status changes.'}</p>}
      {!record.platform_home && record.status !== 'archived' && <RevokeSessions base={base} revokedAt={record.sessions_revoked_at} />}
    </section>
  );
}

export function PlatformInstitutePage() {
  const { instituteId } = useParams();
  const base = `${directory}/${instituteId}`;
  const { data, isPending, error, refetch } = useOperations(base);
  return (
    <DashboardLayout>
      <div className="mx-auto max-w-6xl space-y-5">
        <Link to={directory} className="focus-ring inline-flex items-center gap-2 rounded-md text-sm font-semibold text-[var(--signal-blue)]">
          <ArrowLeft size={16} aria-hidden="true" /> Institute directory
        </Link>
        <OperationsHeader icon={Building2} title={data?.name || 'Institute'}
          description={data && `${data.slug} · Joined ${shortDate(data.created_at)}`}
          actions={data && <div className="flex flex-wrap gap-3">
            <Link className="focus-ring rounded-md px-2 py-2 text-sm font-semibold text-[var(--signal-blue)]"
              to={`/platform/subscriptions/${instituteId}`}>Manage subscription</Link>
            <Link className="ops-link" to={`/platform/audit?instituteId=${instituteId}`}><ClipboardList size={16} aria-hidden="true" /> View audit log</Link>
          </div>} />
        {isPending && <OperationsLoading />}
        {error && <OperationsError error={error} retry={refetch} />}
        {data && <>
          <div className="grid gap-3 sm:grid-cols-2">
            {[[Building2, 'violet', data.active_branches, 'Active branches'], [Users, 'teal', data.active_users, 'Active users']].map(([icon, tone, value, name]) =>
              <div key={name} className="ops-panel flex items-center gap-3 p-4">
                <IconTile icon={icon} tone={tone} />
                <div><p className="text-xs font-medium text-muted">{name}</p><p className="text-xl font-semibold tabular-nums text-ink">{value}</p></div>
              </div>
            )}
          </div>
          <LifecycleForm record={data} base={base} />
          {!data.platform_home && <InstituteUsage base={base} />}
          <WorkspaceIdentity base={base} instituteId={instituteId} />
        </>}
      </div>
    </DashboardLayout>
  );
}
