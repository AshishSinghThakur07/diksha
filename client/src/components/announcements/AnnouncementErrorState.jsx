// client/src/components/announcements/AnnouncementErrorState.jsx
import React from 'react';
import { AlertTriangle, RefreshCw } from 'lucide-react';
import { Button, Card } from '../ui';

export const AnnouncementErrorState = ({
  title = 'Unable to load announcements',
  error = null,
  onRetry,
  retrying = false,
}) => {
  const message =
    typeof error === 'string'
      ? error
      : error?.message || 'An unexpected error occurred while fetching announcement records.';

  const hint =
    error?.kind === 'forbidden'
      ? 'Your account or active branch context does not have permission for this view.'
      : error?.kind === 'unavailable' || error?.kind === 'network'
        ? 'Check your connection or database availability and try again.'
        : null;

  return (
    <Card className="border-rose-200 bg-rose-50/40">
      <Card.Body className="flex flex-col items-start justify-between gap-4 sm:flex-row sm:items-center">
        <div className="flex items-start gap-3">
          <div className="mt-0.5 rounded-full bg-rose-100 p-2 text-rose-700">
            <AlertTriangle className="h-5 w-5" aria-hidden="true" />
          </div>
          <div className="space-y-1">
            <h3 className="text-sm font-semibold text-rose-900">{title}</h3>
            <p className="text-sm text-rose-800">{message}</p>
            {hint && <p className="text-xs text-rose-700/90">{hint}</p>}
          </div>
        </div>

        {onRetry && (
          <Button type="button" size="sm" variant="secondary" disabled={retrying} onClick={onRetry} className="shrink-0">
            <RefreshCw className={`mr-1.5 h-3.5 w-3.5 ${retrying ? 'animate-spin' : ''}`} aria-hidden="true" />
            {retrying ? 'Retrying...' : 'Retry'}
          </Button>
        )}
      </Card.Body>
    </Card>
  );
};

export default AnnouncementErrorState;
