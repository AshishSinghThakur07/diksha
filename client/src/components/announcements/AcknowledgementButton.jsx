// client/src/components/announcements/AcknowledgementButton.jsx
import React from 'react';
import { AlertCircle, CheckCircle2, RefreshCw } from 'lucide-react';
import { Button } from '../ui';
import { formatDateTimeShort } from '../../utils/announcementPresentation';

export const AcknowledgementButton = ({
  announcement,
  onAcknowledge,
  loading = false,
  errorMessage = '',
  size = 'sm',
}) => {
  if (!announcement || !announcement.requiresAcknowledgement || announcement.status !== 'published') {
    return null;
  }

  const isAcknowledged = announcement.receipt?.status === 'acknowledged';

  if (isAcknowledged) {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-md border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-800">
        <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" aria-hidden="true" />
        <span>
          Acknowledged
          {announcement.receipt?.acknowledgedAt ? ` · ${formatDateTimeShort(announcement.receipt.acknowledgedAt)}` : ''}
        </span>
      </span>
    );
  }

  return (
    <div className="inline-flex flex-col items-start gap-1">
      <Button
        type="button"
        size={size}
        variant="primary"
        disabled={loading}
        onClick={() => onAcknowledge?.(announcement.id)}
      >
        {loading ? (
          <>
            <RefreshCw className="mr-1.5 h-3.5 w-3.5 animate-spin" aria-hidden="true" />
            Confirming...
          </>
        ) : (
          <>
            <CheckCircle2 className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
            Acknowledge Notice
          </>
        )}
      </Button>
      {errorMessage && (
        <span className="inline-flex items-center gap-1 text-xs font-medium text-rose-600" role="alert">
          <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          {errorMessage}
        </span>
      )}
    </div>
  );
};

export default AcknowledgementButton;
