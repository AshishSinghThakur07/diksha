import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { Settings2 } from 'lucide-react';
import { DashboardLayout } from '../../layouts';
import { Input } from '../../components/forms';
import { Button } from '../../components/ui';
import { operations, useOperations } from '../../services/platformOperationsService';
import { OperationsHeader, OperationsError, OperationsLoading } from './OperationsUi';

function ConfigurationForm({ initial, refresh }) {
  const [hours, setHours] = useState(initial.domainChallengeHours);
  const [collectUsage, setCollectUsage] = useState(initial.collectUsage);
  const [reason, setReason] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  const save = useMutation({
    mutationFn: () => operations.send('PUT', '/platform/configuration', { domainChallengeHours: Number(hours), collectUsage, reason }),
    onSuccess: async () => {
      setReason('');
      setConfirmed(false);
      await refresh();
    },
  });
  return (
    <form className="ops-panel max-w-2xl space-y-5 p-5 sm:p-6" onSubmit={(event) => {
      event.preventDefault();
      if (confirmed) save.mutate();
      else setConfirmed(true);
    }}>
      <Input type="number" label="DNS challenge validity in hours" min={1} max={168} required value={hours}
        disabled={confirmed} onChange={(event) => setHours(event.target.value)} />
      <label className="flex items-start gap-3 rounded-lg border border-line p-3 text-sm">
        <input className="mt-1" type="checkbox" checked={collectUsage} disabled={confirmed} onChange={(event) => setCollectUsage(event.target.checked)} />
        <span><strong>Collect aggregate feature usage</strong><span className="mt-1 block text-muted">
          Stores whether each institute used a feature on a given day, for up to 90 days. Reports require at least five participating institutes per feature.
        </span></span>
      </label>
      <Input label="Reason for change" minLength={5} maxLength={300} value={reason} required disabled={confirmed} onChange={(event) => setReason(event.target.value)} />
      {confirmed && <p className="ops-signal tone-amber rounded-lg p-3 text-sm">
        {initial.collectUsage && !collectUsage ? 'Turning collection off also clears stored usage counts.' : 'Apply these settings across DIKSHA?'}
      </p>}
      {save.error && <OperationsError error={save.error} />}
      <div className="flex flex-wrap gap-2">
        <Button className="ops-link" type="submit" isLoading={save.isPending} disabled={reason.trim().length < 5 ||
          (initial.collectUsage === collectUsage && initial.domainChallengeHours === Number(hours))}>
          {confirmed ? 'Confirm settings' : 'Review changes'}
        </Button>
        {confirmed && <Button variant="secondary" disabled={save.isPending} onClick={() => setConfirmed(false)}>Cancel</Button>}
        {save.isSuccess && <p role="status" className="self-center text-sm text-muted">Settings saved.</p>}
      </div>
    </form>
  );
}

export default function PlatformConfigurationPage() {
  const result = useOperations('/platform/configuration');
  return (
    <DashboardLayout>
      <div className="mx-auto max-w-6xl space-y-6">
        <OperationsHeader icon={Settings2} tone="violet" title="Platform settings"
          description="Set how long new DNS challenges last and choose whether to collect aggregate feature usage." />
        {result.isPending && <OperationsLoading />}
        {result.error && <OperationsError error={result.error} retry={result.refetch} />}
        {result.data && <ConfigurationForm initial={result.data} refresh={result.refetch} />}
      </div>
    </DashboardLayout>
  );
}
