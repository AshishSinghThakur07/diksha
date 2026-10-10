// client/src/context/SubscriptionContext.jsx
// What the caller's institute plan allows and how much is used — for HINTS in the UI (show "3 of 5 branches used",
// disable a button that would be refused, explain why a feature is missing). It enforces NOTHING: the server checks the plan on
// every request and answers 403 with a code when it says no. If this context is stale or tampered with, the worst outcome is
// a button shown that the server then refuses.

import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { useAuth } from './AuthContext';
import { describeError, getEntitlements } from '../services/subscriptionService';

const SubscriptionContext = createContext(null);

const IDLE = { status: 'idle', view: null, error: null };

export const SubscriptionProvider = ({ children }) => {
  const { isAuthenticated } = useAuth();
  const [state, setState] = useState(IDLE);

  const load = useCallback(async () => {
    setState((prev) => ({ ...prev, status: prev.view ? 'refreshing' : 'loading', error: null }));
    try {
      const view = await getEntitlements();
      setState({ status: 'ready', view, error: null });
    } catch (error) {
      setState({ status: 'error', view: null, error: describeError(error) });
    }
  }, []);

  useEffect(() => {
    if (isAuthenticated) load();
    else setState(IDLE);
  }, [isAuthenticated, load]);

  const value = useMemo(() => {
    const view = state.view;
    const entitlements = view ? view.entitlements : [];
    const byKey = new Map(entitlements.map((e) => [e.key, e]));
    return {
      status: state.status,
      loading: state.status === 'loading',
      error: state.error,
      /** Is anything granted right now (an entitled subscription)? */
      active: Boolean(view && view.active),
      subscriptionStatus: view ? view.status : null,
      plan: view ? view.plan : null,
      denial: view ? view.denial : null,
      trial: view ? view.trial : null,
      entitlements,
      /** Role-level hint for plan / subscription UI (e.g. 'subscription.read'). The server still authorizes every request. */
      can: (permission) => Boolean(view && view.permissions && view.permissions.includes(permission)),
      /** The entitlement entry (with used / remaining / atLimit for numeric ones) or null. */
      entitlement: (key) => byKey.get(key) || null,
      /** Is a boolean feature on? Unknown / not loaded ⇒ false (the safe default for a hint). */
      hasFeature: (key) => {
        const e = byKey.get(key);
        return Boolean(view && view.active && e && e.type === 'boolean' && e.enabled === true);
      },
      /** true when the plan's limit is used up; false when unknown (the server decides). */
      isAtLimit: (key) => {
        const e = byKey.get(key);
        return Boolean(view && view.active && e && e.type === 'number' && e.atLimit === true);
      },
      reload: load,
    };
  }, [state, load]);

  return <SubscriptionContext.Provider value={value}>{children}</SubscriptionContext.Provider>;
};

export const useSubscription = () => {
  const context = useContext(SubscriptionContext);
  if (!context) throw new Error('useSubscription must be used within a SubscriptionProvider');
  return context;
};

export default SubscriptionContext;
