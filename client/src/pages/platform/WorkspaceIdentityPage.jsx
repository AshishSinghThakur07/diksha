import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Navigate } from 'react-router-dom';
import { ArrowUpRight, Copy, Globe, Palette, RefreshCw } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { DashboardLayout } from '../../layouts';
import { Input } from '../../components/forms';
import { Button } from '../../components/ui';
import { WorkspaceMark } from '../../components/ui/WorkspaceMark';
import { operations, useOperations } from '../../services/platformOperationsService';
import { IconTile, OperationsError, OperationsHeader, OperationsLoading, shortDate, Status } from './OperationsUi';

const logoPattern = /^https:\/\/[^/\s@]+\/[^?#]*\.(?:png|jpe?g|webp|avif)(?:\?[^#]*)?$/i;
const shadePattern = /^#[0-9a-f]{6}$/i;

function BrandingForm({ base, initial, instituteId }) {
  const [form, setForm] = useState(initial);
  const client = useQueryClient();
  const save = useMutation({
    mutationFn: () => operations.send('PUT', `${base}/branding`, form),
    onSuccess: async (brand) => {
      setForm(brand);
      await Promise.all([
        client.invalidateQueries({ queryKey: ['operations', `${base}/branding`, instituteId] }),
        client.invalidateQueries({ queryKey: ['operations', '/public/branding'] }),
      ]);
    },
  });
  const change = (field) => (event) => {
    save.reset();
    setForm((current) => ({ ...current, [field]: event.target.value }));
  };
  const valid = shadePattern.test(form.accentColor) && form.displayName.trim().length >= 2 &&
    (!form.logoUrl || logoPattern.test(form.logoUrl.trim()));
  const changed = Object.keys(initial).some((key) => form[key] !== initial[key]);
  const preview = {
    displayName: form.displayName.trim() || 'Institute workspace',
    accentColor: shadePattern.test(form.accentColor) ? form.accentColor : initial.accentColor,
    logoUrl: logoPattern.test(form.logoUrl.trim()) ? form.logoUrl.trim() : '',
  };
  return (
    <form className="grid gap-4" onSubmit={(event) => { event.preventDefault(); if (valid && changed) save.mutate(); }}>
      <div className="flex min-w-0 items-center gap-3 rounded-xl border border-line bg-canvas p-4">
        <WorkspaceMark brand={preview} />
        <div className="min-w-0">
          <p className="break-words font-semibold text-ink">{preview.displayName}</p>
          <p className="text-xs text-muted">Live preview</p>
        </div>
      </div>
      <Input label="Display name" value={form.displayName} onChange={change('displayName')} required minLength={2} maxLength={100} disabled={save.isPending} />
      <div className="flex items-end gap-2">
        <Input label="Accent color" value={form.accentColor} onChange={change('accentColor')} pattern="#[0-9a-fA-F]{6}" required maxLength={7} disabled={save.isPending} />
        <input aria-label="Choose accent color" type="color" value={preview.accentColor} onChange={change('accentColor')}
          disabled={save.isPending} className="focus-ring h-10 w-11 shrink-0 cursor-pointer rounded-lg border border-line bg-canvas p-1" />
      </div>
      <Input label="Logo URL" value={form.logoUrl} onChange={change('logoUrl')} type="url" maxLength={1200} disabled={save.isPending}
        helperText="Optional. Use a public HTTPS PNG, JPEG, WebP or AVIF image." />
      {save.error && <OperationsError error={save.error} />}
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" className="ops-link" isLoading={save.isPending} disabled={!valid || !changed}>Save branding</Button>
        <span aria-live="polite" className="text-sm text-muted">{save.isSuccess && 'Branding saved.'}</span>
      </div>
    </form>
  );
}

function DnsRecord({ type, name, value }) {
  const [copyState, setCopyState] = useState('');
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value);
      setCopyState('Copied.');
    } catch { setCopyState('Select and copy the value.'); }
  };
  return (
    <div className="min-w-0 rounded-xl border border-line bg-canvas p-3">
      <div className="flex items-center justify-between gap-2">
        <span className="ops-signal tone-blue rounded-md px-2 py-1 font-mono text-xs font-semibold">{type}</span>
        <Button variant="ghost" size="sm" aria-label={`Copy ${type} value`} onClick={copy} leftIcon={<Copy size={14} />}>Copy value</Button>
      </div>
      <dl className="mt-2 space-y-2 text-xs">
        <div><dt className="text-muted">Name</dt><dd className="break-all font-mono text-ink">{name}</dd></div>
        <div><dt className="text-muted">Value</dt><dd className="break-all font-mono text-ink">{value}</dd></div>
      </dl>
      <p role="status" className="mt-1 text-xs text-muted">{copyState}</p>
    </div>
  );
}

function DomainForm({ base, result, refresh }) {
  const [hostname, setHostname] = useState('');
  const [confirm, setConfirm] = useState(false);
  const { domain, ingressConfigured } = result;
  const change = useMutation({
    mutationFn: (action) => {
      if (action === 'verify') return operations.send('POST', `${base}/domain/verify`, {}, { timeout: 20_000 });
      if (action === 'remove') return operations.send('DELETE', `${base}/domain`);
      return operations.send('POST', `${base}/domain`, { hostname });
    },
    onSuccess: async (_, action) => {
      if (action === 'remove') { setHostname(''); setConfirm(false); }
      await refresh();
    },
  });
  if (!domain) return (
    <form className="grid gap-4" onSubmit={(event) => { event.preventDefault(); change.mutate('request'); }}>
      {!ingressConfigured && <p className="ops-signal tone-amber rounded-xl p-3 text-sm">Custom domains become available when DIKSHA configures its domain ingress.</p>}
      <Input label="Workspace hostname" placeholder="learn.yourschool.in" value={hostname} onChange={(event) => setHostname(event.target.value)}
        maxLength={237} required disabled={!ingressConfigured || change.isPending} />
      {change.error && <OperationsError error={change.error} />}
      <div><Button type="submit" className="ops-link" disabled={!ingressConfigured || !hostname.trim()} isLoading={change.isPending}>Add custom domain</Button></div>
    </form>
  );
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="break-all text-sm font-semibold text-ink">{domain.hostname}</p>
        <Status value={domain.status} />
      </div>
      <p className="text-sm leading-relaxed text-muted">Add both DNS records with your domain provider, then run verification. DIKSHA checks the records and the workspace’s HTTPS certificate.</p>
      <DnsRecord type="TXT" name={domain.txtHost} value={domain.txtValue} />
      {domain.cnameTarget && <DnsRecord type="CNAME" name={domain.hostname} value={domain.cnameTarget} />}
      {domain.lastCheckedAt && <p className="text-xs text-muted">Last checked {shortDate(domain.lastCheckedAt)}{domain.certificateExpiresAt && ` · HTTPS certificate expires ${shortDate(domain.certificateExpiresAt)}`}</p>}
      {change.error && <OperationsError error={change.error} />}
      <div className="flex flex-wrap items-center gap-2">
        <Button className="ops-link" onClick={() => change.mutate('verify')} disabled={!ingressConfigured || confirm}
          isLoading={change.isPending && change.variables === 'verify'} leftIcon={<RefreshCw size={15} />}>Verify domain</Button>
        {domain.status === 'ready' && <a className="focus-ring inline-flex items-center gap-1.5 rounded-md px-2 py-2 text-sm font-semibold text-[var(--signal-blue)]"
          href={`https://${domain.hostname}`}>Open workspace <ArrowUpRight size={15} aria-hidden="true" /></a>}
        {!confirm && <Button variant="ghost" onClick={() => setConfirm(true)} disabled={change.isPending}>Remove domain</Button>}
      </div>
      {confirm && <div className="ops-signal tone-amber space-y-2 rounded-xl p-3 text-sm">
        <p>Remove this hostname and end access through it?</p>
        <div className="flex flex-wrap gap-2">
          <Button variant="danger" isLoading={change.isPending} onClick={() => change.mutate('remove')}>Confirm removal</Button>
          <Button variant="secondary" disabled={change.isPending} onClick={() => setConfirm(false)}>Cancel</Button>
        </div>
      </div>}
    </div>
  );
}

export function WorkspaceIdentity({ base, instituteId }) {
  const brand = useOperations(`${base}/branding`, undefined, { key: instituteId, staleTime: 60_000 });
  const domain = useOperations(`${base}/domain`, undefined, { key: instituteId });
  return (
    <div className="grid min-w-0 items-start gap-4 xl:grid-cols-2">
      <section className="ops-panel min-w-0 space-y-4 p-4 sm:p-6" aria-labelledby="workspace-brand-title">
        <div className="flex items-start gap-3">
          <IconTile icon={Palette} tone="violet" />
          <div><h2 id="workspace-brand-title" className="text-lg">Brand identity</h2>
            <p className="mt-1 text-sm text-muted">Applies to the dashboard and your custom domain’s sign-in page.</p></div>
        </div>
        {brand.isPending && <OperationsLoading />}
        {brand.error && <OperationsError error={brand.error} retry={brand.refetch} />}
        {brand.data && <BrandingForm key={instituteId} base={base} instituteId={instituteId} initial={brand.data} />}
      </section>
      <section className="ops-panel min-w-0 space-y-4 p-4 sm:p-6" aria-labelledby="workspace-domain-title">
        <div className="flex items-start gap-3">
          <IconTile icon={Globe} tone="teal" />
          <div><h2 id="workspace-domain-title" className="text-lg">Custom domain</h2>
            <p className="mt-1 text-sm text-muted">Give your institute a dedicated address on a domain you own.</p></div>
        </div>
        {domain.isPending && <OperationsLoading />}
        {domain.error && <OperationsError error={domain.error} retry={domain.refetch} />}
        {domain.data && <DomainForm key={instituteId} base={base} result={domain.data} refresh={domain.refetch} />}
      </section>
    </div>
  );
}

export default function WorkspaceIdentityPage() {
  const { user } = useAuth();
  if (user?.role !== 'owner') return <Navigate to="/dashboard" replace />;
  return (
    <DashboardLayout>
      <div className="mx-auto max-w-6xl space-y-6">
        <OperationsHeader icon={Palette} tone="violet" title="Branding & domain"
          description="Set how your institute appears in DIKSHA and choose the address members use to sign in." />
        <WorkspaceIdentity base="/workspace" instituteId={user.instituteId} />
      </div>
    </DashboardLayout>
  );
}
