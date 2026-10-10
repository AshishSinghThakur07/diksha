// client/src/components/subscription/EntitlementEditor.jsx
// Platform: what a plan grants. Renders whatever the entitlement CATALOG returned by the API contains — adding a capability on
// the server needs no change here. Features are on/off switches; limits are a whole number or "Unlimited".
// An empty/missing limit is 0 ("none"), never unlimited: unlimited is always an explicit choice.

import React, { useId } from 'react';
import { Input, Switch, Checkbox } from '../forms';

const LimitRow = ({ entry, value, error, disabled, onChange }) => {
  const id = useId();
  return (
    <div className="flex flex-col gap-2 border-b border-slate-100 pb-4 last:border-0 last:pb-0 sm:flex-row sm:items-start sm:justify-between sm:gap-6">
      <div className="min-w-0 sm:max-w-sm">
        <label htmlFor={id} className="text-sm font-medium text-slate-900">{entry.label}</label>
        <p className="text-xs text-slate-500">{entry.description}{entry.unit ? ` (${entry.unit})` : ''}</p>
      </div>
      <div className="w-full sm:w-64">
        <Input
          id={id}
          inputMode="numeric"
          aria-label={`${entry.label} limit`}
          disabled={disabled || value.unlimited}
          value={value.unlimited ? '' : value.limit}
          placeholder={value.unlimited ? 'Unlimited' : '0'}
          error={error}
          onChange={(e) => onChange({ ...value, limit: e.target.value })}
        />
        <div className="mt-2">
          <Checkbox
            label="Unlimited"
            disabled={disabled}
            checked={value.unlimited}
            onChange={(e) => onChange({ ...value, unlimited: e.target.checked })}
          />
        </div>
      </div>
    </div>
  );
};

/**
 * @param {{ catalog: object[], draft: object, errors?: Record<string,string>, disabled?: boolean, onChange: (draft: object) => void }} props
 */
export const EntitlementEditor = ({ catalog, draft, errors = {}, disabled = false, onChange }) => {
  const limits = catalog.filter((c) => c.type === 'number');
  const features = catalog.filter((c) => c.type === 'boolean');
  const update = (key, value) => onChange({ ...draft, [key]: value });

  return (
    <div className="space-y-8">
      <fieldset className="space-y-4">
        <legend className="mb-1 text-sm font-semibold uppercase tracking-wide text-slate-900">Limits</legend>
        {limits.map((entry) => (
          <LimitRow key={entry.key} entry={entry} value={draft[entry.key]} error={errors[entry.key]} disabled={disabled} onChange={(v) => update(entry.key, v)} />
        ))}
      </fieldset>

      <fieldset className="space-y-4">
        <legend className="mb-1 text-sm font-semibold uppercase tracking-wide text-slate-900">Features</legend>
        {features.map((entry) => (
          <Switch
            key={entry.key}
            label={entry.label}
            description={entry.description}
            disabled={disabled}
            checked={draft[entry.key].enabled}
            onChange={(enabled) => update(entry.key, { enabled })} // the design-system Switch reports the new boolean
          />
        ))}
      </fieldset>
    </div>
  );
};

export default EntitlementEditor;
