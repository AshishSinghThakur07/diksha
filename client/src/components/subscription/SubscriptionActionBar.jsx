// client/src/components/subscription/SubscriptionActionBar.jsx
// The buttons for what can be done to a subscription, plus the confirmation dialogs behind them.
//
// Which buttons appear comes from the server (`subscription.actions` — what this caller may do RIGHT NOW); this component adds
// nothing of its own. Every action is confirmed first, sends only a plan id / a note / a force flag, and is re-checked by the
// server, which is the only authority. A refusal is shown in the dialog (never swallowed) and, when the subscription changed
// under us, the page is told to reload.
//
// There is deliberately no payment, checkout or "upgrade now" action: money does not move in this module.

import React, { useState } from 'react';
import { Button } from '../ui';
import { useToast } from '../feedback';
import {
  cancelSubscription, describeError, requestPlanChange, revokeCancellation, runPlatformAction,
} from '../../services/subscriptionService';
import { ACTION_META } from '../../utils/subscriptionPresentation';
import { ActionDialog } from './ActionDialog';
import { PlanPickerDialog } from './PlanPickerDialog';

const DONE = {
  cancel: 'Cancellation recorded. Your subscription continues until the end of the period.',
  'revoke-cancellation': 'Cancellation revoked.',
  'plan-change-request': 'Request sent. The DIKSHA team will review it.',
  assign: 'Plan assigned.',
  activate: 'Subscription activated.',
  pause: 'Subscription paused.',
  'past-due': 'Subscription marked past due.',
  renew: 'Billing period renewed.',
  expire: 'Subscription expired.',
  'change-plan': 'Plan changed.',
};

const PICKER_MODE = { 'plan-change-request': 'request', 'change-plan': 'change', assign: 'assign' };
const STALE_CODES = ['STALE_SUBSCRIPTION', 'INVALID_TRANSITION', 'NO_SUBSCRIPTION', 'SUBSCRIPTION_EXISTS', 'INVALID_STATE'];

// Plain, ordered list of what each audience can be offered here. The server's `actions` decides which of them are shown.
const INSTITUTE_ACTIONS = ['plan-change-request', 'revoke-cancellation', 'cancel'];
const PLATFORM_ACTIONS = ['activate', 'renew', 'pause', 'past-due', 'change-plan', 'expire'];

/**
 * @param {{
 *   subscription: object|null,         // the view's subscription (null = the institute has none)
 *   scope: 'institute'|'platform',
 *   instituteId?: string,              // platform only: the institute being managed
 *   plans: object[],                   // plans on offer (for the plan pickers)
 *   onChanged: (data?: object) => void // the new view from the server, or undefined to ask the page to reload
 * }} props
 */
export const SubscriptionActionBar = ({ subscription, scope, instituteId, plans, onChanged, canAssign = false }) => {
  const toast = useToast();
  const [open, setOpen] = useState(null); // action name whose dialog is open
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null); // { message, conflicts }

  const offered = new Set(subscription ? subscription.actions : []);
  const names = (scope === 'platform' ? PLATFORM_ACTIONS : INSTITUTE_ACTIONS).filter((a) => offered.has(a));
  if (scope === 'platform' && canAssign && (!subscription || !subscription.isCurrent)) names.unshift('assign');
  if (names.length === 0) return null;

  const close = () => {
    setOpen(null);
    setError(null);
  };

  const perform = async (action, call) => {
    setBusy(true);
    setError(null);
    try {
      const data = await call();
      toast.success(DONE[action]);
      close();
      onChanged(data);
    } catch (e) {
      const info = describeError(e);
      setError({ message: info.message, conflicts: info.details && info.details.conflicts ? info.details.conflicts : null });
      if (info.kind === 'auth') onChanged();
      if (STALE_CODES.includes(info.code)) onChanged(); // refresh behind the dialog; the message stays readable
    } finally {
      setBusy(false);
    }
  };

  const confirmSimple = ({ reason }) => {
    const body = reason ? { reason } : {};
    if (open === 'cancel') return perform(open, () => cancelSubscription({ reason }));
    if (open === 'revoke-cancellation') return perform(open, () => revokeCancellation());
    return perform(open, () => runPlatformAction(open, instituteId, body));
  };

  const submitPlan = ({ planId, reason, force }) => {
    if (open === 'plan-change-request') return perform(open, () => requestPlanChange(planId, reason));
    const body = open === 'assign' ? { planId } : { planId, ...(reason ? { reason } : {}), ...(force ? { force: true } : {}) };
    return perform(open, () => runPlatformAction(open, instituteId, body));
  };

  const meta = open ? ACTION_META[open] : null;
  const pickerMode = open ? PICKER_MODE[open] : null;

  return (
    <>
      <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
        {names.map((name) => {
          const m = ACTION_META[name];
          const variant = m.kind === 'danger' ? 'danger' : m.kind === 'primary' ? 'primary' : 'secondary';
          return (
            <Button key={name} variant={variant} className="w-full sm:w-auto" onClick={() => { setError(null); setOpen(name); }}>
              {m.label}
            </Button>
          );
        })}
      </div>

      {meta && !pickerMode && (
        <ActionDialog
          isOpen
          onClose={close}
          onConfirm={confirmSimple}
          title={meta.title}
          message={meta.message}
          confirmText={meta.confirm}
          askReason={Boolean(meta.reason)}
          dangerous={Boolean(meta.dangerous) || meta.kind === 'danger'}
          busy={busy}
          error={error && error.message}
        />
      )}

      {pickerMode && (
        <PlanPickerDialog
          isOpen
          mode={pickerMode}
          plans={plans}
          currentPlanId={subscription && subscription.isCurrent && subscription.plan ? subscription.plan.id : null}
          busy={busy}
          error={error && error.message}
          conflicts={error && error.conflicts}
          onClose={close}
          onSubmit={submitPlan}
        />
      )}
    </>
  );
};

export default SubscriptionActionBar;
