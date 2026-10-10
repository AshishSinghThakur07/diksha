// client/src/components/subscription/PlanForm.jsx
// Platform: create a plan / edit its commercial details (name, price, currency, interval, trial, ordering).
//
// Entitlements are edited separately (EntitlementEditor) and status changes through lifecycle actions — neither is part of this
// form, mirroring the API. The price is typed in major units ("999.00") and converted to integer minor units WITHOUT floats;
// once any subscription uses the plan, price / currency / interval are locked (the server refuses changes too).
//
// Accessibility: every control is labelled, errors are tied to inputs and summarised in a role="alert" banner that takes focus,
// and the first invalid field is focused.

import React, { useMemo, useRef, useState } from 'react';
import { Input, Select, Textarea, Checkbox } from '../forms';
import { Button, Card } from '../ui';
import { Alert } from '../feedback';
import { createPlan, describeError, updatePlan } from '../../services/planService';
import {
  EMPTY_PLAN_FORM, isPlanFormDirty, mapPlanServerErrors, planToFormValues, toCreatePlanPayload, toUpdatePlanPayload, validatePlanForm,
} from '../../utils/planForm';

const FIELD_ORDER = ['name', 'code', 'description', 'billingInterval', 'currency', 'price', 'trialDays', 'sortOrder'];

/**
 * @param {{ mode: 'create'|'edit', plan?: object, onSaved: (plan: object) => void, onCancel: () => void }} props
 */
export const PlanForm = ({ mode = 'create', plan, onSaved, onCancel }) => {
  const isEdit = mode === 'edit';
  const baseline = useMemo(() => (isEdit && plan ? planToFormValues(plan) : { ...EMPTY_PLAN_FORM }), [isEdit, plan]);
  const archived = isEdit && plan.status === 'archived';
  const locked = isEdit && plan.inUse === true;

  const [values, setValues] = useState(baseline);
  const [touched, setTouched] = useState({});
  const [serverErrors, setServerErrors] = useState({});
  const [saving, setSaving] = useState(false);
  const [banner, setBanner] = useState(null);
  const fieldRefs = useRef({});
  const bannerRef = useRef(null);

  const result = useMemo(() => validatePlanForm(values, { mode }), [values, mode]);
  const dirty = isPlanFormDirty(baseline, values);

  const errorFor = (field) => serverErrors[field] || (touched[field] ? result.errors[field] : undefined);

  const set = (field) => (event) => {
    const value = event.target.type === 'checkbox' ? event.target.checked : event.target.value;
    setBanner(null);
    setServerErrors((prev) => {
      if (!prev[field]) return prev;
      const next = { ...prev };
      delete next[field];
      return next;
    });
    setValues((prev) => ({ ...prev, [field]: value }));
  };
  const blur = (field) => () => setTouched((prev) => (prev[field] ? prev : { ...prev, [field]: true }));
  const bind = (field) => ({
    ref: (el) => { fieldRefs.current[field] = el; },
    value: values[field],
    onChange: set(field),
    onBlur: blur(field),
    error: errorFor(field),
  });

  const focusFirst = (errors) => {
    const first = FIELD_ORDER.find((f) => errors[f]);
    const el = first && fieldRefs.current[first];
    if (el) el.focus();
    else bannerRef.current?.focus();
  };

  const submit = async (event) => {
    event.preventDefault();
    if (saving || archived) return;
    setBanner(null);
    if (!result.isValid) {
      setTouched(Object.fromEntries(FIELD_ORDER.map((f) => [f, true])));
      setBanner({ kind: 'validation', message: 'Please fix the highlighted fields.' });
      setTimeout(() => focusFirst(result.errors), 0);
      return;
    }

    let payload;
    if (isEdit) {
      payload = toUpdatePlanPayload(result.normalized, plan, { locked });
      if (Object.keys(payload).length === 0) {
        setBanner({ kind: 'info', message: 'There is nothing to save — no field was changed.' });
        return;
      }
    } else {
      payload = toCreatePlanPayload(result.normalized);
    }

    setSaving(true);
    try {
      const saved = isEdit ? await updatePlan(plan.id, payload) : await createPlan(payload);
      onSaved(saved);
    } catch (e) {
      const info = describeError(e);
      const fields = mapPlanServerErrors(info.fieldErrors);
      setServerErrors(fields);
      setBanner({ kind: info.kind, message: info.message });
      setTimeout(() => (Object.keys(fields).length ? focusFirst(fields) : bannerRef.current?.focus()), 0);
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={submit} noValidate aria-label={isEdit ? 'Edit plan details' : 'New plan'}>
      <Card>
        <Card.Body className="space-y-5">
          {banner && (
            <div ref={bannerRef} tabIndex={-1} className="focus:outline-none">
              <Alert variant={banner.kind === 'info' ? 'info' : 'error'}>{banner.message}</Alert>
            </div>
          )}
          {archived && <Alert variant="info">An archived plan is read-only.</Alert>}
          {locked && (
            <Alert variant="info" title="Price, currency and billing interval are locked">
              At least one subscription uses this plan, so these cannot change. To change the price, create a new plan.
            </Alert>
          )}

          <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
            <Input label="Plan name" required maxLength={100} disabled={archived} {...bind('name')} />
            <Input
              label="Plan code"
              required={!isEdit}
              maxLength={32}
              disabled={isEdit}
              helperText={isEdit ? 'The code cannot be changed.' : 'Letters, digits and underscore. Cannot be changed later.'}
              autoCapitalize="characters"
              {...bind('code')}
              onChange={(e) => set('code')({ target: { value: e.target.value.toUpperCase() } })}
            />
          </div>

          <Textarea label="Description" rows={3} maxLength={500} disabled={archived} {...bind('description')} />

          <div className="grid grid-cols-1 gap-5 md:grid-cols-3">
            <Select label="Billing interval" placeholder="" disabled={archived || locked} {...bind('billingInterval')}>
              <option value="monthly">Monthly</option>
              <option value="yearly">Yearly</option>
            </Select>
            <Input label="Currency" required maxLength={3} disabled={archived || locked} helperText="ISO code, e.g. INR" {...bind('currency')}
              onChange={(e) => set('currency')({ target: { value: e.target.value.toUpperCase() } })} />
            <Input
              label="Price"
              required={!values.customPricing}
              inputMode="decimal"
              disabled={archived || locked || values.customPricing}
              helperText={values.customPricing ? 'Custom pricing: no list price.' : 'In major units, e.g. 999.00'}
              {...bind('price')}
            />
          </div>

          <Checkbox
            label="Custom pricing"
            description="No list price — the price is agreed with each institute (for example an enterprise plan)."
            disabled={archived || locked}
            checked={values.customPricing}
            onChange={set('customPricing')}
          />

          <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
            <Input label="Free trial (days)" inputMode="numeric" disabled={archived} helperText="0 means no trial." {...bind('trialDays')} />
            <Input label="Display order" inputMode="numeric" disabled={archived} helperText="Lower numbers are listed first." {...bind('sortOrder')} />
          </div>
        </Card.Body>
        <Card.Footer className="flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button variant="secondary" onClick={onCancel} disabled={saving} className="w-full sm:w-auto">{dirty ? 'Discard' : 'Back'}</Button>
          {!archived && <Button type="submit" isLoading={saving} className="w-full sm:w-auto">{isEdit ? 'Save details' : 'Create plan'}</Button>}
        </Card.Footer>
      </Card>
    </form>
  );
};

export default PlanForm;
