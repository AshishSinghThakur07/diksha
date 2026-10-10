// client/src/components/branches/BranchForm.jsx
// Create / edit form for a branch profile (identity, contact, address).
//
// States: idle → saving → saved, plus validation error (client or server), server error, network error.
// Accessibility: every control is labelled; errors are tied to inputs (aria-invalid / aria-describedby via
// the design-system Input), announced in a role="alert" summary that receives focus, and the first
// invalid field is focused. Unsaved changes are guarded (beforeunload + confirm on Cancel).
//
// Client validation is a convenience: the server validates everything again.

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Input, Textarea } from '../forms';
import { Button, Card } from '../ui';
import { Alert, ConfirmationDialog } from '../feedback';
import { INDIAN_STATES } from '../../constants/geo';
import { createBranch, updateBranch, describeError } from '../../services/branchService';
import { PlanLimitNotice } from '../subscription';
import { useSubscription } from '../../context/SubscriptionContext';
import { isPlanGate } from '../../utils/subscriptionPresentation';
import {
  EMPTY_BRANCH_FORM,
  branchToFormValues,
  isDirty,
  mapServerErrors,
  slugify,
  toCreatePayload,
  toUpdatePayload,
  validateBranchValues,
} from '../../utils/branchValidation';

const FIELD_ORDER = [
  'name', 'code', 'slug', 'description', 'phone', 'email', 'contactName', 'contactPhone',
  'line1', 'line2', 'city', 'state', 'pincode', 'country',
];

const ERROR_TITLES = {
  network: 'Connection problem',
  validation: 'Please fix the highlighted fields',
  conflict: 'That conflicts with an existing branch',
  forbidden: 'Not allowed',
  notFound: 'Branch not found',
  auth: 'Session expired',
  server: 'Server error',
};

const SectionHeading = ({ children, id }) => (
  <h2 id={id} className="text-sm font-semibold text-slate-900 uppercase tracking-wide">
    {children}
  </h2>
);

/**
 * @param {{
 *   mode: 'create'|'edit',
 *   branch?: object,                       // API DTO, required for edit
 *   onSaved: (branch: object) => void,
 *   onCancel: () => void,
 * }} props
 */
export const BranchForm = ({ mode = 'create', branch, onSaved, onCancel }) => {
  const isEdit = mode === 'edit';
  const baseline = useMemo(() => (isEdit && branch ? branchToFormValues(branch) : { ...EMPTY_BRANCH_FORM }), [isEdit, branch]);

  const [values, setValues] = useState(baseline);
  const [initial, setInitial] = useState(baseline);
  const [touched, setTouched] = useState({});
  const [serverFieldErrors, setServerFieldErrors] = useState({});
  const [status, setStatus] = useState('idle'); // idle | saving | saved
  const plan = useSubscription();
  const [banner, setBanner] = useState(null); // { kind, message, info? }
  const canManagePlan = plan.can('subscription.read'); // only institute administrators have a subscription page to link to
  const [confirmLeave, setConfirmLeave] = useState(false);
  const [slugEdited, setSlugEdited] = useState(isEdit);

  const fieldRefs = useRef({});
  const bannerRef = useRef(null);
  const liveRef = useRef(null);

  const clientResult = useMemo(() => validateBranchValues(values), [values]);
  const dirty = isEdit ? isDirty(initial, values) : FIELD_ORDER.some((k) => (values[k] || '') !== (EMPTY_BRANCH_FORM[k] || ''));

  // Once every highlighted problem has been fixed, the "please fix" summary has done its job.
  useEffect(() => {
    if (banner && banner.kind === 'validation' && clientResult.isValid && Object.keys(serverFieldErrors).length === 0) {
      setBanner(null);
    }
  }, [banner, clientResult.isValid, serverFieldErrors]);

  // Warn before leaving the page with unsaved changes.
  useEffect(() => {
    if (!dirty || status === 'saving') return undefined;
    const handler = (event) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', handler);
    return () => window.removeEventListener('beforeunload', handler);
  }, [dirty, status]);

  const errorFor = (field) => {
    if (serverFieldErrors[field]) return serverFieldErrors[field];
    return touched[field] ? clientResult.errors[field] : undefined;
  };

  const setField = (field) => (event) => {
    const { value } = event.target;
    setStatus((s) => (s === 'saved' ? 'idle' : s));
    setServerFieldErrors((prev) => {
      if (!prev[field]) return prev;
      const next = { ...prev };
      delete next[field];
      return next;
    });
    setValues((prev) => {
      const next = { ...prev, [field]: value };
      if (field === 'name' && !isEdit && !slugEdited) next.slug = slugify(value);
      return next;
    });
    if (field === 'slug') setSlugEdited(true);
  };

  const markTouched = (field) => () => setTouched((prev) => (prev[field] ? prev : { ...prev, [field]: true }));

  const focusFirstInvalid = useCallback((errors) => {
    const first = FIELD_ORDER.find((f) => errors[f]);
    const el = first && fieldRefs.current[first];
    if (el) el.focus();
    else bannerRef.current?.focus();
  }, []);

  const bind = (field) => ({
    ref: (el) => { fieldRefs.current[field] = el; },
    value: values[field],
    onChange: setField(field),
    onBlur: markTouched(field),
    error: errorFor(field),
  });

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (status === 'saving') return;
    setBanner(null);

    const { errors, values: normalized, isValid } = clientResult;
    if (!isValid) {
      setTouched(Object.fromEntries(FIELD_ORDER.map((f) => [f, true])));
      setBanner({ kind: 'validation', message: `${Object.keys(errors).length} field${Object.keys(errors).length === 1 ? '' : 's'} need attention.` });
      requestAnimationFrame(() => focusFirstInvalid(errors));
      return;
    }

    let payload;
    if (isEdit) {
      payload = toUpdatePayload(initial, normalized);
      if (!payload) {
        setBanner({ kind: 'info', message: 'There are no changes to save.' });
        return;
      }
    } else {
      payload = toCreatePayload(normalized);
    }

    setStatus('saving');
    try {
      const saved = isEdit ? await updateBranch(branch.id, payload) : await createBranch(payload);
      const savedValues = branchToFormValues(saved);
      setValues(savedValues);
      setInitial(savedValues);
      setServerFieldErrors({});
      setStatus('saved');
      if (liveRef.current) liveRef.current.textContent = 'Branch saved.';
      onSaved(saved);
    } catch (error) {
      const info = describeError(error);
      const mapped = mapServerErrors(info.fieldErrors);
      setServerFieldErrors(mapped);
      setTouched(Object.fromEntries(FIELD_ORDER.map((f) => [f, true])));
      setBanner({ kind: info.kind, message: info.message, info: isPlanGate(info.code) ? info : null });
      setStatus('idle');
      requestAnimationFrame(() => (Object.keys(mapped).length ? focusFirstInvalid(mapped) : bannerRef.current?.focus()));
    }
  };

  const handleCancel = () => {
    if (dirty) setConfirmLeave(true);
    else onCancel();
  };

  const saving = status === 'saving';

  return (
    <form onSubmit={handleSubmit} noValidate aria-label={isEdit ? 'Edit branch' : 'Create branch'} className="space-y-6">
      {banner && banner.info && (
        <div ref={bannerRef} tabIndex={-1} className="focus:outline-none">
          <PlanLimitNotice error={banner.info} canManage={canManagePlan} />
        </div>
      )}
      {banner && !banner.info && (
        <div ref={bannerRef} tabIndex={-1} className="focus:outline-none">
          <Alert
            variant={banner.kind === 'info' ? 'info' : banner.kind === 'conflict' ? 'warning' : 'error'}
            title={banner.kind === 'info' ? undefined : ERROR_TITLES[banner.kind] || 'Could not save'}
            message={banner.message}
            onClose={() => setBanner(null)}
          />
        </div>
      )}

      <fieldset disabled={saving} className="space-y-6 min-w-0">
        <Card>
          <Card.Body className="space-y-4">
            <SectionHeading id="branch-identity">Branch details</SectionHeading>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4" role="group" aria-labelledby="branch-identity">
              <div className="sm:col-span-2">
                <Input label="Branch name" required autoComplete="off" maxLength={200} placeholder="e.g. Lucknow Main Branch" {...bind('name')} />
              </div>
              <Input
                label="Branch code"
                required
                autoComplete="off"
                maxLength={10}
                placeholder="LKO01"
                helperText="Short unique code, e.g. on receipts. Letters and digits."
                className="uppercase"
                {...bind('code')}
              />
              <Input
                label="Slug"
                autoComplete="off"
                maxLength={80}
                placeholder="lucknow-main-branch"
                helperText={isEdit ? 'Used in links. Changing it breaks old links.' : 'Generated from the name. You can change it.'}
                {...bind('slug')}
              />
              <div className="sm:col-span-2">
                <Textarea label="Description" rows={3} maxLength={1000} placeholder="Optional" {...bind('description')} />
              </div>
            </div>
          </Card.Body>
        </Card>

        <Card>
          <Card.Body className="space-y-4">
            <SectionHeading id="branch-contact">Contact</SectionHeading>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4" role="group" aria-labelledby="branch-contact">
              <Input label="Branch phone" type="tel" inputMode="numeric" autoComplete="off" placeholder="10-digit mobile" {...bind('phone')} />
              <Input label="Branch email" type="email" autoComplete="off" placeholder="branch@example.com" {...bind('email')} />
              <Input label="Contact person" autoComplete="off" maxLength={100} {...bind('contactName')} />
              <Input label="Contact person phone" type="tel" inputMode="numeric" autoComplete="off" {...bind('contactPhone')} />
            </div>
          </Card.Body>
        </Card>

        <Card>
          <Card.Body className="space-y-4">
            <SectionHeading id="branch-address">Address</SectionHeading>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4" role="group" aria-labelledby="branch-address">
              <div className="sm:col-span-2">
                <Input label="Address line 1" autoComplete="off" maxLength={200} {...bind('line1')} />
              </div>
              <div className="sm:col-span-2">
                <Input label="Address line 2" autoComplete="off" maxLength={200} {...bind('line2')} />
              </div>
              <Input label="City / district" autoComplete="off" maxLength={100} {...bind('city')} />
              <Input label="State" autoComplete="off" maxLength={100} list="branch-state-options" {...bind('state')} />
              <Input label="PIN code" inputMode="numeric" autoComplete="off" maxLength={6} placeholder="6 digits" {...bind('pincode')} />
              <Input label="Country" autoComplete="off" maxLength={100} {...bind('country')} />
              <datalist id="branch-state-options">
                {INDIAN_STATES.map((s) => <option key={s} value={s} />)}
              </datalist>
            </div>
          </Card.Body>
        </Card>
      </fieldset>

      <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between gap-3">
        <p ref={liveRef} className="text-sm text-slate-500" role="status" aria-live="polite">
          {saving ? 'Saving…' : status === 'saved' ? 'Branch saved.' : dirty ? 'You have unsaved changes.' : ''}
        </p>
        <div className="flex flex-col-reverse sm:flex-row gap-2.5">
          <Button variant="secondary" onClick={handleCancel} disabled={saving} className="w-full sm:w-auto">
            Cancel
          </Button>
          <Button type="submit" isLoading={saving} className="w-full sm:w-auto">
            {saving ? 'Saving…' : isEdit ? 'Save changes' : 'Create branch'}
          </Button>
        </div>
      </div>

      <ConfirmationDialog
        isOpen={confirmLeave}
        onClose={() => setConfirmLeave(false)}
        onConfirm={() => {
          setConfirmLeave(false);
          onCancel();
        }}
        title="Discard changes?"
        message="You have unsaved changes. If you leave now they will be lost."
        confirmText="Discard changes"
        cancelText="Keep editing"
        isDangerous
      />
    </form>
  );
};

export default BranchForm;
