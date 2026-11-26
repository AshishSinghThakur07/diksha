// client/src/components/branches/BranchSettingsPanel.jsx
// Branch localization settings with inheritance:  branch override -> institute -> platform default.
// Choosing "Inherit" stores null on the server (no copy of the institute value is made).

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Select } from '../forms';
import { Button, Card } from '../ui';
import { Alert } from '../feedback';
import { Badge, Skeleton } from '../data-display';
import { describeError, getBranchSettings, updateBranchSettings } from '../../services/branchService';

const LANGUAGES = [
  { value: 'en', label: 'English' },
  { value: 'hi', label: 'हिन्दी (Hindi)' },
];
const DATE_FORMATS = [
  { value: 'DD/MM/YYYY', label: 'DD/MM/YYYY — 31/12/2026' },
  { value: 'MM/DD/YYYY', label: 'MM/DD/YYYY — 12/31/2026' },
  { value: 'YYYY-MM-DD', label: 'YYYY-MM-DD — 2026-12-31' },
];
const TIME_FORMATS = [
  { value: '12h', label: '12-hour — 3:30 PM' },
  { value: '24h', label: '24-hour — 15:30' },
];

const supported = (kind, fallback) => {
  try {
    return Intl.supportedValuesOf(kind);
  } catch {
    return fallback;
  }
};

const buildTimezones = () => supported('timeZone', ['Asia/Kolkata', 'UTC']);

const buildCurrencies = () => {
  const codes = supported('currency', ['INR', 'USD']);
  let names = null;
  try {
    names = new Intl.DisplayNames(['en'], { type: 'currency' });
  } catch {
    names = null;
  }
  return codes.map((code) => ({ value: code, label: names ? `${code} — ${names.of(code)}` : code }));
};

const FIELDS = [
  { key: 'language', label: 'Language' },
  { key: 'timezone', label: 'Time zone' },
  { key: 'currency', label: 'Currency' },
  { key: 'dateFormat', label: 'Date format' },
  { key: 'timeFormat', label: 'Time format' },
];

const SOURCE_LABEL = {
  branch: { text: 'Branch override', variant: 'primary' },
  institute: { text: 'From institute', variant: 'default' },
  platform: { text: 'Platform default', variant: 'default' },
};

const display = (key, value, options) => {
  if (value === null || value === undefined) return '';
  const hit = options[key] && options[key].find((o) => o.value === value);
  return hit ? hit.label : value;
};

export const BranchSettingsPanel = ({ branch }) => {
  const canEdit = branch.permissions.includes('branch.manage_settings');

  const options = useMemo(
    () => ({
      language: LANGUAGES,
      dateFormat: DATE_FORMATS,
      timeFormat: TIME_FORMATS,
      timezone: buildTimezones().map((z) => ({ value: z, label: z })),
      currency: buildCurrencies(),
    }),
    []
  );

  const [settings, setSettings] = useState(null);
  const [draft, setDraft] = useState({});
  const [state, setState] = useState('loading'); // loading | ready | error | saving | saved
  const [error, setError] = useState(null);
  const [fieldErrors, setFieldErrors] = useState({});

  const load = useCallback(async () => {
    setState('loading');
    setError(null);
    try {
      const s = await getBranchSettings(branch.id);
      setSettings(s);
      setDraft(Object.fromEntries(FIELDS.map(({ key }) => [key, s.overrides[key] || ''])));
      setState('ready');
    } catch (e) {
      setError(describeError(e));
      setState('error');
    }
  }, [branch.id]);

  useEffect(() => {
    load();
  }, [load]);

  if (state === 'loading') {
    return (
      <Card>
        <Card.Body className="space-y-4" aria-busy="true" aria-label="Loading settings">
          {FIELDS.map((f) => <Skeleton key={f.key} className="h-10 w-full" />)}
        </Card.Body>
      </Card>
    );
  }
  if (state === 'error') {
    return (
      <Alert variant="error" title="Could not load settings">
        <p>{error.message}</p>
        <Button size="sm" variant="secondary" className="mt-2" onClick={load}>Try again</Button>
      </Alert>
    );
  }

  const changed = FIELDS.filter(({ key }) => draft[key] !== (settings.overrides[key] || ''));
  const saving = state === 'saving';

  const save = async (event) => {
    event.preventDefault();
    if (changed.length === 0 || saving) return;
    setState('saving');
    setError(null);
    setFieldErrors({});
    const payload = Object.fromEntries(changed.map(({ key }) => [key, draft[key] === '' ? null : draft[key]]));
    try {
      const next = await updateBranchSettings(branch.id, payload);
      setSettings(next);
      setDraft(Object.fromEntries(FIELDS.map(({ key }) => [key, next.overrides[key] || ''])));
      setState('saved');
    } catch (e) {
      const info = describeError(e);
      setError(info);
      setFieldErrors(info.fieldErrors || {});
      setState('ready');
    }
  };

  const onChange = (key) => (event) => {
    setDraft((d) => ({ ...d, [key]: event.target.value }));
    if (state === 'saved') setState('ready');
  };

  return (
    <form onSubmit={save} className="space-y-4" noValidate aria-label="Branch settings">
      <p className="text-sm text-slate-600">
        Each setting can follow your institute’s default or be overridden for this branch. Leave a setting on
        “Inherit” to keep following the institute.
      </p>

      {error && <Alert variant={error.kind === 'conflict' ? 'warning' : 'error'} title="Could not save settings" message={error.message} onClose={() => setError(null)} />}

      <Card>
        <Card.Body className="divide-y divide-slate-100 !p-0">
          {FIELDS.map(({ key, label }) => {
            const source = SOURCE_LABEL[settings.sources[key]];
            const inheritedText = display(key, settings.inherited[key], options);
            return (
              <div key={key} className="grid grid-cols-1 gap-3 p-4 sm:grid-cols-2 sm:p-5">
                <div>
                  <p className="text-sm font-medium text-slate-900">{label}</p>
                  <p className="mt-1 text-sm text-slate-700">
                    {display(key, settings.effective[key], options)}
                  </p>
                  <Badge variant={source.variant} size="sm" className="mt-1.5">{source.text}</Badge>
                </div>
                {canEdit ? (
                  <Select
                    label={`${label} for this branch`}
                    placeholder=""
                    value={draft[key]}
                    onChange={onChange(key)}
                    error={fieldErrors[key]}
                    disabled={saving}
                  >
                    <option value="">Inherit — {inheritedText}</option>
                    {options[key].map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                  </Select>
                ) : null}
              </div>
            );
          })}
        </Card.Body>
      </Card>

      {canEdit ? (
        <div className="flex flex-col-reverse items-stretch gap-3 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-sm text-slate-500" role="status" aria-live="polite">
            {saving ? 'Saving…' : state === 'saved' ? 'Settings saved.' : changed.length ? 'You have unsaved changes.' : ''}
          </p>
          <Button type="submit" isLoading={saving} disabled={changed.length === 0} className="w-full sm:w-auto">
            {saving ? 'Saving…' : 'Save settings'}
          </Button>
        </div>
      ) : (
        <p className="text-xs text-slate-500">You can view these settings but not change them.</p>
      )}
    </form>
  );
};

export default BranchSettingsPanel;
