import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Gauge, LogOut } from 'lucide-react';
import { Input, Select } from '../../components/forms';
import { Button } from '../../components/ui';
import { operations, useOperations } from '../../services/platformOperationsService';
import { IconTile, OperationsError, OperationsLoading, shortDate, Status } from './OperationsUi';

export function RevokeSessions({ base, revokedAt }) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  const client = useQueryClient();
  const revoke = useMutation({
    mutationFn: () => operations.send('POST', `${base}/revoke-sessions`, { reason }),
    onSuccess: async () => {
      setOpen(false);
      setReason('');
      await client.invalidateQueries({ queryKey: ['operations', base] });
    },
  });
  return (
    <div className="mt-5 border-t border-line pt-4">
      {revokedAt && <p className="mb-2 text-sm text-muted">Last revoked {shortDate(revokedAt)}</p>}
      {!open && <Button variant="secondary" onClick={() => setOpen(true)} leftIcon={<LogOut size={16} />}>Revoke sessions</Button>}
      {open && <form className="space-y-3 rounded-xl border border-line bg-canvas p-4" onSubmit={(event) => {
        event.preventDefault();
        revoke.mutate();
      }}>
        <p className="text-sm text-muted">All members will need to sign in again. The institute keeps its current status.</p>
        <Input label="Reason for revoking sessions" value={reason} minLength={5} maxLength={300} required
          disabled={revoke.isPending} onChange={(event) => setReason(event.target.value)} />
        {revoke.error && <OperationsError error={revoke.error} />}
        <div className="flex flex-wrap gap-2">
          <Button variant="danger" type="submit" isLoading={revoke.isPending} disabled={reason.trim().length < 5}>Confirm session revocation</Button>
          <Button variant="secondary" onClick={() => { setOpen(false); revoke.reset(); }} disabled={revoke.isPending}>Cancel</Button>
        </div>
      </form>}
      {revoke.isSuccess && <p role="status" className="mt-2 text-sm text-muted">Existing sessions revoked.</p>}
    </div>
  );
}

const feature = { key: 'white_label.enabled', label: 'White-label branding' };
const explain = (value) => value === null ? 'Unlimited' : String(value);

function OverrideForm({ base, data, refresh }) {
  const [key, setKey] = useState('');
  const [action, setAction] = useState('inherit');
  const [limit, setLimit] = useState('');
  const [reason, setReason] = useState('');
  const boolean = key === feature.key;
  const save = useMutation({
    mutationFn: () => {
      const value = boolean ? action === 'enable' : action === 'unlimited' ? null : Number(limit);
      return operations.send('PUT', `${base}/entitlements/${key}`, action === 'inherit' ? { inherit: true, reason } : { value, reason });
    },
    onSuccess: async () => { setReason(''); await refresh(); },
  });
  return (
    <details className="mt-5 rounded-lg border border-line bg-canvas p-3">
      <summary className="focus-ring cursor-pointer rounded-sm font-semibold">Edit an entitlement override</summary>
      <form className="mt-4 space-y-3" onSubmit={(event) => { event.preventDefault(); save.mutate(); }}>
        <div className="grid gap-3 sm:grid-cols-2">
          <Select label="Entitlement" required value={key} onChange={(event) => { setKey(event.target.value); setAction('inherit'); }}
            options={[...data.limits, feature].map((item) => ({ value: item.key, label: item.label }))} />
          <Select label="Apply" placeholder="" value={action} onChange={(event) => setAction(event.target.value)}
            options={[{ value: 'inherit', label: 'Use plan default' }, ...(boolean
              ? [{ value: 'enable', label: 'Enable feature' }, { value: 'disable', label: 'Disable feature' }]
              : [{ value: 'limit', label: 'Set a limit' }, { value: 'unlimited', label: 'Unlimited' }])]} />
        </div>
        {!boolean && action === 'limit' && <Input label="Limit" type="number" min={0} max={1000000000} required
          value={limit} onChange={(event) => setLimit(event.target.value)} />}
        <Input label="Reason for override" value={reason} onChange={(event) => setReason(event.target.value)}
          required minLength={5} maxLength={300} />
        {save.error && <OperationsError error={save.error} />}
        <Button className="ops-link" type="submit" disabled={!key || reason.trim().length < 5} isLoading={save.isPending}>Apply override</Button>
        {save.isSuccess && <p role="status" className="text-sm text-muted">Override saved.</p>}
      </form>
    </details>
  );
}

export function InstituteUsage({ base }) {
  const result = useOperations(`${base}/usage`);
  return (
    <section className="ops-panel p-4 sm:p-6" aria-labelledby="institute-usage">
      <div className="flex items-start gap-3">
        <IconTile icon={Gauge} tone="violet" />
        <div><h2 id="institute-usage" className="text-lg">Usage and entitlements</h2>
          <p className="mt-1 text-sm text-muted">Review activation readiness and manage exceptions to the institute’s plan.</p></div>
      </div>
      {result.isPending && <OperationsLoading />}
      {result.error && <OperationsError error={result.error} retry={result.refetch} />}
      {result.data && <>
        <div className="my-4 flex flex-wrap items-center gap-3 text-sm text-muted">
          <span>{result.data.hasOwner ? 'Active owner' : 'Active owner required'}</span>
          {result.data.subscriptionStatus ? <Status value={result.data.subscriptionStatus} /> : <span>Subscription required</span>}
        </div>
        <dl className="grid gap-2 sm:grid-cols-3">
          {result.data.limits.map(({ key, label, used, limit, unit }) => <div key={key} className="rounded-lg border border-line p-3 text-sm">
            <dt className="font-medium text-ink">{label}</dt>
            <dd className="mt-1 text-muted">{used ?? '—'} / {explain(limit)}{unit === 'MB' && ' MB'}</dd>
          </div>)}
        </dl>
        {result.data.overrides.length > 0 && <ul className="mt-3 space-y-1 text-sm text-muted">
          {result.data.overrides.map(({ key, value }) => <li key={key}>
            {result.data.limits.find((entry) => entry.key === key)?.label || (key === feature.key ? feature.label : key)} override · {explain(value)}
          </li>)}
        </ul>}
        <OverrideForm base={base} data={result.data} refresh={result.refetch} />
      </>}
    </section>
  );
}
