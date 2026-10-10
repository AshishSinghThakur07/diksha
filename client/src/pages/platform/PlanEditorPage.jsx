// client/src/pages/platform/PlanEditorPage.jsx
// /platform/plans/new  and  /platform/plans/:planId — create a plan, edit its details and entitlements, put it on / take it off
// offer, archive it. Platform administrators only (the server enforces it; this page just reports a refusal).
//
// A plan is never deleted. Its status moves only through the lifecycle buttons; price / currency / interval lock once a
// subscription uses the plan; entitlements are saved as a whole set.

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { DashboardLayout } from '../../layouts';
import { Button, Card, PageTitle } from '../../components/ui';
import { Alert, ConfirmationDialog, useToast } from '../../components/feedback';
import { EmptyState, Skeleton } from '../../components/data-display';
import { EntitlementEditor, PlanCard, PlanForm, PlanStatusBadge } from '../../components/subscription';
import { changePlanStatus, describeError, getEntitlementCatalog, getPlan, setPlanEntitlements } from '../../services/planService';
import { PLAN_LIFECYCLE, availablePlanActions, draftToEntitlements, entitlementsToDraft, isDraftDirty } from '../../utils/planForm';

const Breadcrumb = ({ current }) => (
  <nav aria-label="Breadcrumb" className="mb-3 text-sm text-slate-500">
    <Link to="/platform/plans" className="hover:text-primary-700 hover:underline">Plans</Link>
    <span aria-hidden="true"> / </span>
    <span aria-current="page">{current}</span>
  </nav>
);

// ─── create ───────────────────────────────────────────────────────────────────
const CreatePlan = () => {
  const navigate = useNavigate();
  const toast = useToast();
  return (
    <DashboardLayout>
      <div className="mx-auto max-w-3xl">
        <Breadcrumb current="New plan" />
        <PageTitle subtitle="Define the price first; you choose what the plan includes on the next screen.">New plan</PageTitle>
        <PlanForm
          mode="create"
          onCancel={() => navigate('/platform/plans')}
          onSaved={(plan) => {
            toast.success(`${plan.name} created as a draft. Now choose what it includes.`);
            navigate(`/platform/plans/${plan.id}`);
          }}
        />
      </div>
    </DashboardLayout>
  );
};

// ─── edit ─────────────────────────────────────────────────────────────────────
const EditPlan = ({ planId }) => {
  const navigate = useNavigate();
  const toast = useToast();
  const headingRef = useRef(null);

  const [state, setState] = useState({ status: 'loading', plan: null, catalog: [], error: null });
  const [draft, setDraft] = useState(null);
  const [baseline, setBaseline] = useState(null);
  const [entErrors, setEntErrors] = useState({});
  const [entBanner, setEntBanner] = useState(null);
  const [savingEnt, setSavingEnt] = useState(false);
  const [pendingAction, setPendingAction] = useState(null);
  const [actionBusy, setActionBusy] = useState(false);

  const adopt = useCallback((plan, catalog) => {
    const next = entitlementsToDraft(catalog, plan.entitlements);
    setDraft(next);
    setBaseline(next);
    setEntErrors({});
  }, []);

  const load = useCallback(async () => {
    setState((s) => ({ ...s, status: s.plan ? 'refreshing' : 'loading', error: null }));
    try {
      const [plan, catalog] = await Promise.all([getPlan(planId), getEntitlementCatalog()]);
      setState({ status: 'ready', plan, catalog, error: null });
      adopt(plan, catalog);
    } catch (e) {
      setState((s) => ({ status: 'error', plan: s.plan, catalog: s.catalog, error: describeError(e) }));
    }
  }, [planId, adopt]);

  useEffect(() => {
    load();
  }, [load]);
  useEffect(() => {
    if (state.status === 'ready') headingRef.current?.focus();
  }, [state.status]);

  const { plan, catalog } = state;
  const archived = plan && plan.status === 'archived';
  const entDirty = draft && baseline && isDraftDirty(draft, baseline);

  const saveEntitlements = async () => {
    setEntBanner(null);
    const { errors, payload } = draftToEntitlements(catalog, draft);
    setEntErrors(errors);
    if (!payload) {
      setEntBanner({ variant: 'error', message: 'Please fix the highlighted limits.' });
      return;
    }
    setSavingEnt(true);
    try {
      const saved = await setPlanEntitlements(plan.id, payload);
      setState((s) => ({ ...s, plan: saved }));
      adopt(saved, catalog);
      toast.success('Entitlements saved.');
    } catch (e) {
      const info = describeError(e);
      setEntErrors(info.fieldErrors || {});
      setEntBanner({ variant: 'error', message: info.message });
    } finally {
      setSavingEnt(false);
    }
  };

  const runAction = async () => {
    const rule = PLAN_LIFECYCLE[pendingAction];
    setActionBusy(true);
    try {
      const updated = await changePlanStatus(plan.id, pendingAction);
      setState((s) => ({ ...s, plan: updated }));
      toast.success(rule.done);
      setPendingAction(null);
    } catch (e) {
      const info = describeError(e);
      toast.error(info.message);
      setPendingAction(null);
      if (info.kind === 'conflict' || info.kind === 'notFound') load(); // changed under us
    } finally {
      setActionBusy(false);
    }
  };

  if (state.status === 'loading') {
    return (
      <DashboardLayout>
        <div className="mx-auto max-w-4xl space-y-4" aria-busy="true" aria-label="Loading plan">
          <Skeleton className="h-10 w-1/2" />
          <Skeleton className="h-72 w-full rounded-xl" />
        </div>
      </DashboardLayout>
    );
  }

  if (state.status === 'error' && !plan) {
    const missing = state.error.kind === 'notFound' || state.error.kind === 'validation';
    const forbidden = state.error.kind === 'forbidden';
    return (
      <DashboardLayout>
        <div className="mx-auto max-w-3xl">
          <Breadcrumb current="Plan" />
          {missing || forbidden ? (
            <EmptyState
              title={forbidden ? 'Plan management is for platform administrators' : 'Plan not found'}
              description={forbidden ? 'You do not have access to this area.' : 'It may have been removed, or the link is wrong.'}
              action={<Link to="/platform/plans" className="text-sm font-medium text-primary-700 hover:underline">Back to plans</Link>}
            />
          ) : (
            <Alert variant="error" title="Could not load the plan">
              <p>{state.error.message}</p>
              <Button size="sm" variant="secondary" className="mt-2" onClick={load}>Try again</Button>
            </Alert>
          )}
        </div>
      </DashboardLayout>
    );
  }

  const actions = availablePlanActions(plan.status);
  const rule = pendingAction ? PLAN_LIFECYCLE[pendingAction] : null;

  return (
    <DashboardLayout>
      <div className="mx-auto max-w-5xl">
        <Breadcrumb current={plan.name} />
        <PageTitle
          subtitle={<span className="font-mono">{plan.code}</span>}
          actions={
            actions.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {actions.map((a) => (
                  <Button key={a} variant={PLAN_LIFECYCLE[a].variant} onClick={() => setPendingAction(a)}>{PLAN_LIFECYCLE[a].label}</Button>
                ))}
              </div>
            )
          }
        >
          <span ref={headingRef} tabIndex={-1} className="focus:outline-none">{plan.name}</span>
          <PlanStatusBadge status={plan.status} className="ml-3 align-middle" />
        </PageTitle>

        <div className="grid grid-cols-1 gap-8 xl:grid-cols-[minmax(0,1fr)_20rem]">
          <div className="space-y-8">
            <section aria-labelledby="details-heading">
              <h2 id="details-heading" className="mb-3 text-lg font-semibold text-slate-900">Details</h2>
              <PlanForm
                key={`${plan.id}-${plan.updatedAt}`}
                mode="edit"
                plan={plan}
                onCancel={() => navigate('/platform/plans')}
                onSaved={(saved) => {
                  setState((s) => ({ ...s, plan: { ...s.plan, ...saved } }));
                  toast.success('Details saved.');
                }}
              />
            </section>

            <section aria-labelledby="entitlements-heading">
              <h2 id="entitlements-heading" className="mb-1 text-lg font-semibold text-slate-900">What the plan includes</h2>
              <p className="mb-3 text-sm text-slate-500">A limit left at 0 means “not included”. Unlimited has to be chosen on purpose.</p>
              <Card>
                <Card.Body className="space-y-5">
                  {entBanner && <Alert variant={entBanner.variant}>{entBanner.message}</Alert>}
                  {archived && <Alert variant="info">An archived plan is read-only.</Alert>}
                  <EntitlementEditor catalog={catalog} draft={draft} errors={entErrors} disabled={archived || savingEnt} onChange={setDraft} />
                </Card.Body>
                {!archived && (
                  <Card.Footer className="justify-end gap-2">
                    {entDirty && <Button variant="secondary" onClick={() => { setDraft(baseline); setEntErrors({}); setEntBanner(null); }} disabled={savingEnt}>Discard</Button>}
                    <Button onClick={saveEntitlements} isLoading={savingEnt} disabled={!entDirty}>Save entitlements</Button>
                  </Card.Footer>
                )}
              </Card>
            </section>
          </div>

          <aside aria-labelledby="preview-heading" className="xl:sticky xl:top-24 xl:self-start">
            <h2 id="preview-heading" className="mb-3 text-lg font-semibold text-slate-900">As institutes see it</h2>
            <PlanCard plan={plan} showStatus headingLevel={3} />
            <p className="mt-2 text-xs text-slate-500">Reflects what is saved, not unsaved edits.</p>
          </aside>
        </div>
      </div>

      <ConfirmationDialog
        isOpen={Boolean(rule)}
        onClose={() => !actionBusy && setPendingAction(null)}
        onConfirm={runAction}
        isLoading={actionBusy}
        isDangerous={Boolean(rule && rule.dangerous)}
        title={rule ? rule.title : ''}
        message={rule ? rule.message : ''}
        confirmText={rule ? rule.confirm : 'Confirm'}
      />
    </DashboardLayout>
  );
};

export const PlanEditorPage = () => {
  const { planId } = useParams();
  return planId ? <EditPlan key={planId} planId={planId} /> : <CreatePlan />;
};

export default PlanEditorPage;
