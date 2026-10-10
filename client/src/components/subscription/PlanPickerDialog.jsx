// client/src/components/subscription/PlanPickerDialog.jsx
// Choose a plan. Used three ways:
//   mode 'request' — an institute administrator ASKS for a plan; it changes nothing until the DIKSHA team applies it
//   mode 'change'  — a platform administrator moves the subscription to another plan
//   mode 'assign'  — a platform administrator gives an institute its first (or a new) subscription
//
// Only a plan id (and an optional note / force flag) leaves this dialog. Price, currency, limits and dates are decided by the
// server from the plan, so nothing the person edits here can change what a plan costs or grants.
// When the new plan is smaller than what the institute already uses, the server refuses with the exact numbers; those are shown
// and — for the platform only — an explicit "apply anyway" choice appears.

import React, { useEffect, useId, useMemo, useState } from 'react';
import { Modal, Alert } from '../feedback';
import { Button } from '../ui';
import { Select, Textarea, Checkbox } from '../forms';
import { intervalText, priceText } from '../../utils/subscriptionPresentation';

const COPY = {
  request: {
    title: 'Request a plan change',
    message: 'Choose the plan you would like. Nothing changes yet — the DIKSHA team reviews your request and gets in touch.',
    confirm: 'Send request',
    reason: 'Message to the DIKSHA team (optional)',
  },
  change: {
    title: 'Change plan',
    message: 'The subscription moves to the chosen plan immediately. The billing period and trial dates stay as they are.',
    confirm: 'Change plan',
    reason: 'Note (optional)',
  },
  assign: {
    title: 'Assign a plan',
    message: 'Creates an active subscription for this institute on the chosen plan, starting today.',
    confirm: 'Assign plan',
    reason: null,
  },
};

// "Free · Free" reads badly: the price is skipped when it just repeats the name
const optionText = (plan) => [plan.name, priceText(plan) === plan.name ? '' : priceText(plan), intervalText(plan)].filter(Boolean).join(' · ');

export const PlanPickerDialog = ({ isOpen, mode = 'request', plans, currentPlanId = null, busy = false, error = null, conflicts = null, onClose, onSubmit }) => {
  const copy = COPY[mode];
  const formId = useId();
  const [planId, setPlanId] = useState('');
  const [reason, setReason] = useState('');
  const [force, setForce] = useState(false);

  const choices = useMemo(() => plans.filter((p) => p.id !== currentPlanId), [plans, currentPlanId]);

  useEffect(() => {
    if (isOpen) {
      setPlanId('');
      setReason('');
      setForce(false);
    }
  }, [isOpen]);

  const canForce = mode === 'change' && Array.isArray(conflicts) && conflicts.length > 0;

  const submit = (event) => {
    event.preventDefault();
    if (!planId || busy) return;
    onSubmit({ planId, reason: reason.trim(), force: canForce && force });
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={() => !busy && onClose()}
      title={copy.title}
      size="md"
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={busy}>Cancel</Button>
          <Button type="submit" form={formId} isLoading={busy} disabled={!planId}>{copy.confirm}</Button>
        </>
      }
    >
      <form id={formId} onSubmit={submit} className="space-y-4">
        <p className="text-sm leading-relaxed text-slate-600">{copy.message}</p>

        {choices.length === 0 ? (
          <Alert variant="info">There are no other plans on offer right now.</Alert>
        ) : (
          <Select label="Plan" required placeholder="Choose a plan" value={planId} onChange={(e) => setPlanId(e.target.value)}>
            {choices.map((plan) => <option key={plan.id} value={plan.id}>{optionText(plan)}</option>)}
          </Select>
        )}

        {copy.reason && (
          <Textarea label={copy.reason} rows={3} maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} helperText={`${reason.length}/500`} />
        )}

        {error && (
          <Alert variant="error">
            <p>{error}</p>
            {Array.isArray(conflicts) && conflicts.length > 0 && (
              <ul className="mt-2 list-disc space-y-0.5 pl-5">
                {conflicts.map((c) => <li key={c.key}>{c.label}: currently {c.used}, the new plan allows {c.limit}</li>)}
              </ul>
            )}
          </Alert>
        )}

        {canForce && (
          <Checkbox
            label="Apply anyway"
            description="Existing data is kept. Adding more stays blocked until usage is back within the new plan."
            checked={force}
            onChange={(e) => setForce(e.target.checked)}
          />
        )}
      </form>
    </Modal>
  );
};

export default PlanPickerDialog;
