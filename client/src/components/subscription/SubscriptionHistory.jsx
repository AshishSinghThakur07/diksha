// client/src/components/subscription/SubscriptionHistory.jsx
// The append-only subscription history as a timeline. Loads a page at a time. Institute admins see what happened and when;
// the platform sees who did it and why (the API decides what each audience may see — this component just renders it).

import React, { useCallback, useEffect, useState } from 'react';
import { Button } from '../ui';
import { Alert } from '../feedback';
import { EmptyState, Skeleton } from '../data-display';
import { describeError, getSubscriptionEvents } from '../../services/subscriptionService';
import { EVENT_ACTORS, eventDetail, eventLabel, formatDateTime } from '../../utils/subscriptionPresentation';

const PAGE_SIZE = 10;

export const SubscriptionHistory = ({ instituteId, reloadKey = 0 }) => {
  const [state, setState] = useState({ status: 'loading', events: [], pagination: null, error: null });

  const load = useCallback(
    async (page = 1) => {
      setState((s) => ({ ...s, status: page === 1 ? 'loading' : 'loadingMore', error: null }));
      try {
        const data = await getSubscriptionEvents({ page, limit: PAGE_SIZE }, { instituteId });
        setState((s) => ({
          status: 'ready',
          events: page === 1 ? data.events : [...s.events, ...data.events],
          pagination: data.pagination,
          error: null,
        }));
      } catch (e) {
        setState((s) => ({ ...s, status: 'error', error: describeError(e) }));
      }
    },
    [instituteId]
  );

  useEffect(() => {
    load(1);
  }, [load, reloadKey]);

  if (state.status === 'loading') {
    return (
      <div className="space-y-3" aria-busy="true" aria-label="Loading history">
        {[0, 1, 2].map((i) => <Skeleton key={i} className="h-12 w-full rounded-lg" />)}
      </div>
    );
  }

  if (state.status === 'error' && state.events.length === 0) {
    return (
      <Alert variant="error" title="Could not load the history">
        <p>{state.error.message}</p>
        <Button size="sm" variant="secondary" className="mt-2" onClick={() => load(1)}>Try again</Button>
      </Alert>
    );
  }

  if (state.events.length === 0) {
    return <EmptyState title="No history yet" description="Changes to your subscription will appear here." />;
  }

  const { pagination } = state;
  const hasMore = pagination && pagination.page < pagination.pages;

  return (
    <div>
      <ol className="relative space-y-4 border-l border-slate-200 pl-5" aria-label="Subscription history">
        {state.events.map((event) => {
          const detail = eventDetail(event);
          return (
            <li key={event.id} className="relative">
              <span className="absolute -left-[1.6rem] top-1.5 h-2.5 w-2.5 rounded-full border-2 border-white bg-primary-500 ring-1 ring-primary-200" aria-hidden="true" />
              <p className="text-sm font-medium text-slate-900">
                {eventLabel(event.type)}
                {detail && <span className="font-normal text-slate-600"> — {detail}</span>}
              </p>
              <p className="text-xs text-slate-500">
                <time dateTime={event.createdAt}>{formatDateTime(event.createdAt)}</time>
                {' · '}
                {EVENT_ACTORS[event.by] || EVENT_ACTORS.system}
              </p>
              {event.reason && <p className="mt-1 text-sm text-slate-600">“{event.reason}”</p>}
            </li>
          );
        })}
      </ol>

      {state.status === 'error' && <Alert variant="error" className="mt-3">{state.error.message}</Alert>}
      {hasMore && (
        <div className="mt-4">
          <Button variant="secondary" size="sm" isLoading={state.status === 'loadingMore'} onClick={() => load(pagination.page + 1)}>
            Show older
          </Button>
        </div>
      )}
    </div>
  );
};

export default SubscriptionHistory;
