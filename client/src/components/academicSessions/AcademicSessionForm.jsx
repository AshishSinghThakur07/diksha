// client/src/components/academicSessions/AcademicSessionForm.jsx
// Create / edit form for an academic session. On create: name, session code, dates and an optional branch
// (institute-wide by default). On edit: only name / description / dates — sessionCode and branchId are
// immutable, and status / isCurrent change only through their own dedicated actions.
//
// States: idle → saving → saved, plus validation error (client or server), server error, network error.
// Client validation is a convenience: the server validates everything again (end >= start, duplicate
// code, etc).

import React, { useCallback, useMemo, useState } from 'react';
import { Input, Textarea } from '../forms';
import { Button, Card } from '../ui';
import { Alert, ConfirmationDialog } from '../feedback';
import { createAcademicSession, updateAcademicSession, describeError } from '../../services/academicSessionService';

const FIELD_ORDER = ['name', 'sessionCode', 'startDate', 'endDate', 'description'];

const ERROR_TITLES = {
  network: 'Connection problem',
  validation: 'Please fix the highlighted fields',
  conflict: 'That conflicts with an existing session',
  forbidden: 'Not allowed',
  notFound: 'Session not found',
  auth: 'Session expired',
  server: 'Server error',
};

const toDayInput = (value) => {
  if (!value) return '';
  const d = value instanceof Date ? value : new Date(value);
  return Number.isNaN(d.getTime()) ? '' : d.toISOString().slice(0, 10);
};

const sessionToFormValues = (session) => ({
  name: (session && session.name) || '',
  sessionCode: (session && session.sessionCode) || '',
  description: (session && session.description) || '',
  startDate: toDayInput(session && session.startDate),
  endDate: toDayInput(session && session.endDate),
});

const EMPTY_FORM = Object.freeze({ name: '', sessionCode: '', description: '', startDate: '', endDate: '' });

/** Client-side mirror of server/src/validators/academicSession.validator.js — UX only, server re-validates. */
const validate = (values) => {
  const errors = {};
  if (!values.name.trim()) errors.name = 'Session name is required.';
  else if (values.name.trim().length > 100) errors.name = 'Session name cannot exceed 100 characters.';
  if (!values.sessionCode.trim()) errors.sessionCode = 'Session code is required.';
  else if (!/^[A-Za-z0-9](?:[A-Za-z0-9 ./-]{0,28}[A-Za-z0-9])?$/.test(values.sessionCode.trim())) {
    errors.sessionCode = 'Letters, digits, spaces, hyphens, dots and slashes (2-30 characters).';
  }
  if (!values.startDate) errors.startDate = 'Start date is required.';
  if (!values.endDate) errors.endDate = 'End date is required.';
  if (values.startDate && values.endDate && values.endDate < values.startDate) errors.endDate = 'End date cannot be before the start date.';
  if (values.description.length > 500) errors.description = 'Description cannot exceed 500 characters.';
  return { errors, isValid: Object.keys(errors).length === 0 };
};

/**
 * @param {{ mode: 'create'|'edit', session?: object, branchId?: string|null, onSaved: (session: object) => void, onCancel: () => void }} props
 */
export const AcademicSessionForm = ({ mode = 'create', session, branchId = null, onSaved, onCancel }) => {
  const isEdit = mode === 'edit';
  const baseline = useMemo(() => (isEdit && session ? sessionToFormValues(session) : { ...EMPTY_FORM }), [isEdit, session]);

  const [values, setValues] = useState(baseline);
  const [initial] = useState(baseline);
  const [touched, setTouched] = useState({});
  const [serverFieldErrors, setServerFieldErrors] = useState({});
  const [status, setStatus] = useState('idle');
  const [banner, setBanner] = useState(null);
  const [confirmLeave, setConfirmLeave] = useState(false);

  const result = useMemo(() => validate(values), [values]);
  const dirty = FIELD_ORDER.some((f) => (values[f] || '') !== (initial[f] || ''));

  const errorFor = (field) => serverFieldErrors[field] || (touched[field] ? result.errors[field] : undefined);

  const setField = (field) => (event) => {
    const { value } = event.target;
    setStatus((s) => (s === 'saved' ? 'idle' : s));
    setServerFieldErrors((prev) => {
      if (!prev[field]) return prev;
      const next = { ...prev };
      delete next[field];
      return next;
    });
    setValues((prev) => ({ ...prev, [field]: value }));
  };

  const markTouched = (field) => () => setTouched((prev) => (prev[field] ? prev : { ...prev, [field]: true }));

  const bind = (field) => ({ value: values[field], onChange: setField(field), onBlur: markTouched(field), error: errorFor(field) });

  const handleSubmit = useCallback(
    async (event) => {
      event.preventDefault();
      if (status === 'saving') return;
      setBanner(null);

      if (!result.isValid) {
        setTouched(Object.fromEntries(FIELD_ORDER.map((f) => [f, true])));
        setBanner({ kind: 'validation', message: `${Object.keys(result.errors).length} field${Object.keys(result.errors).length === 1 ? '' : 's'} need attention.` });
        return;
      }

      let payload;
      if (isEdit) {
        payload = {};
        if (values.name.trim() !== initial.name) payload.name = values.name.trim();
        if (values.description !== initial.description) payload.description = values.description;
        if (values.startDate !== initial.startDate) payload.startDate = values.startDate;
        if (values.endDate !== initial.endDate) payload.endDate = values.endDate;
        if (Object.keys(payload).length === 0) {
          setBanner({ kind: 'info', message: 'There are no changes to save.' });
          return;
        }
      } else {
        payload = {
          name: values.name.trim(),
          sessionCode: values.sessionCode.trim(),
          startDate: values.startDate,
          endDate: values.endDate,
          description: values.description || undefined,
          branchId: branchId || undefined,
        };
      }

      setStatus('saving');
      try {
        const saved = isEdit ? await updateAcademicSession(session.id, payload) : await createAcademicSession(payload);
        setServerFieldErrors({});
        setStatus('saved');
        onSaved(saved);
      } catch (error) {
        const info = describeError(error);
        setServerFieldErrors(info.fieldErrors || {});
        setTouched(Object.fromEntries(FIELD_ORDER.map((f) => [f, true])));
        setBanner({ kind: info.kind, message: info.message });
        setStatus('idle');
      }
    },
    [status, result, isEdit, values, initial, branchId, session, onSaved]
  );

  const handleCancel = () => (dirty ? setConfirmLeave(true) : onCancel());
  const saving = status === 'saving';

  return (
    <form onSubmit={handleSubmit} noValidate aria-label={isEdit ? 'Edit academic session' : 'Create academic session'} className="space-y-6">
      {banner && (
        <Alert
          variant={banner.kind === 'info' ? 'info' : banner.kind === 'conflict' ? 'warning' : 'error'}
          title={banner.kind === 'info' ? undefined : ERROR_TITLES[banner.kind] || 'Could not save'}
          message={banner.message}
          onClose={() => setBanner(null)}
        />
      )}

      <fieldset disabled={saving} className="space-y-6 min-w-0">
        <Card>
          <Card.Body className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Input label="Session name" required autoComplete="off" maxLength={100} placeholder="e.g. 2025-26" {...bind('name')} />
              <Input
                label="Session code"
                required
                autoComplete="off"
                maxLength={30}
                placeholder="e.g. 2025-26"
                helperText={isEdit ? 'The session code cannot be changed once created.' : 'A short, unique code within your institute. Cannot be changed later.'}
                disabled={isEdit}
                {...bind('sessionCode')}
              />
              <Input label="Start date" type="date" required {...bind('startDate')} />
              <Input label="End date" type="date" required {...bind('endDate')} />
              <div className="sm:col-span-2">
                <Textarea label="Description" rows={3} maxLength={500} placeholder="Optional" {...bind('description')} />
              </div>
            </div>
          </Card.Body>
        </Card>
      </fieldset>

      <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between gap-3">
        <p className="text-sm text-slate-500" role="status" aria-live="polite">
          {saving ? 'Saving…' : status === 'saved' ? 'Session saved.' : dirty ? 'You have unsaved changes.' : ''}
        </p>
        <div className="flex flex-col-reverse sm:flex-row gap-2.5">
          <Button variant="secondary" onClick={handleCancel} disabled={saving} className="w-full sm:w-auto">Cancel</Button>
          <Button type="submit" isLoading={saving} className="w-full sm:w-auto">
            {saving ? 'Saving…' : isEdit ? 'Save changes' : 'Create session'}
          </Button>
        </div>
      </div>

      <ConfirmationDialog
        isOpen={confirmLeave}
        onClose={() => setConfirmLeave(false)}
        onConfirm={() => { setConfirmLeave(false); onCancel(); }}
        title="Discard changes?"
        message="You have unsaved changes. If you leave now they will be lost."
        confirmText="Discard changes"
        cancelText="Keep editing"
        isDangerous
      />
    </form>
  );
};

export default AcademicSessionForm;
