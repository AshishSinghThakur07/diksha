// client/src/components/announcements/ReadReceiptIndicator.jsx
import React from 'react';
import { CheckCheck, Clock, Eye, Mail } from 'lucide-react';
import { formatDateTimeShort } from '../../utils/announcementPresentation';

export const ReadReceiptIndicator = ({
  receipt = null,
  requiresAcknowledgement = false,
  compact = false,
}) => {
  const status = receipt?.status || 'unread';

  if (status === 'acknowledged') {
    return (
      <span
        className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-xs font-medium text-emerald-700"
        title={receipt?.acknowledgedAt ? `Acknowledged on ${formatDateTimeShort(receipt.acknowledgedAt)}` : 'Acknowledged'}
      >
        <CheckCheck className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span>Acknowledged</span>
        {!compact && receipt?.acknowledgedAt && (
          <span className="text-emerald-600/90">({formatDateTimeShort(receipt.acknowledgedAt)})</span>
        )}
      </span>
    );
  }

  if (status === 'viewed') {
    if (requiresAcknowledgement) {
      return (
        <span
          className="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-xs font-medium text-amber-800"
          title={receipt?.readAt ? `Read on ${formatDateTimeShort(receipt.readAt)}` : 'Pending acknowledgement'}
        >
          <Clock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>Read · Ack Required</span>
        </span>
      );
    }

    return (
      <span
        className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-slate-50 px-2.5 py-0.5 text-xs font-medium text-slate-600"
        title={receipt?.readAt ? `Read on ${formatDateTimeShort(receipt.readAt)}` : 'Read'}
      >
        <Eye className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span>Read</span>
      </span>
    );
  }

  return (
    <span className="inline-flex items-center gap-1 rounded-full border border-primary-200 bg-primary-50 px-2.5 py-0.5 text-xs font-semibold text-primary-700">
      <Mail className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <span>{requiresAcknowledgement ? 'Unread · Ack Required' : 'Unread'}</span>
    </span>
  );
};

export default ReadReceiptIndicator;
