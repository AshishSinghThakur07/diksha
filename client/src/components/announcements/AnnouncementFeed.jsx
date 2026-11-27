// client/src/components/announcements/AnnouncementFeed.jsx
import React from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { Button } from '../ui';
import { Alert } from '../feedback';
import AnnouncementCard from './AnnouncementCard';

export const AnnouncementFeed = ({
  announcements = [],
  pagination = { page: 1, totalPages: 1, total: 0 },
  mode = 'feed',
  onPageChange,
  onOpenDetails,
  onMarkRead,
  onAcknowledge,
  onEdit,
  onPublish,
  onTogglePin,
  onArchive,
  onDelete,
  onViewReceipts,
  markingReadId = null,
  acknowledgingId = null,
  actionPendingId = null,
  ackErrorsById = {},
  actionError = null,
  onDismissActionError,
  emptyState = null,
}) => {
  if (!announcements.length) {
    return (
      <div className="space-y-3">
        {actionError && (
          <Alert variant="error" title="Action failed" onClose={onDismissActionError}>
            {actionError}
          </Alert>
        )}
        {emptyState}
      </div>
    );
  }

  const page = Number(pagination?.page || 1);
  const totalPages = Number(pagination?.pages ?? pagination?.totalPages ?? 1);

  return (
    <div className="space-y-4">
      {actionError && (
        <Alert variant="error" title="Could not complete action" onClose={onDismissActionError}>
          {actionError}
        </Alert>
      )}

      <div className="space-y-3">
        {announcements.map((item) => (
          <AnnouncementCard
            key={item.id}
            announcement={item}
            mode={mode}
            onOpen={onOpenDetails}
            onMarkRead={onMarkRead}
            onAcknowledge={onAcknowledge}
            onEdit={onEdit}
            onPublish={onPublish}
            onTogglePin={onTogglePin}
            onArchive={onArchive}
            onDelete={onDelete}
            onViewReceipts={onViewReceipts}
            markingRead={markingReadId === item.id}
            acknowledging={acknowledgingId === item.id}
            actionPending={actionPendingId === item.id}
            ackError={ackErrorsById[item.id] || ''}
          />
        ))}
      </div>

      {totalPages > 1 && onPageChange && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2.5 text-xs text-slate-600">
          <span>
            Page <strong>{page}</strong> of <strong>{totalPages}</strong> ({pagination.total || announcements.length} notices)
          </span>
          <div className="flex items-center gap-2">
            <Button
              type="button"
              size="sm"
              variant="secondary"
              disabled={page <= 1}
              onClick={() => onPageChange(page - 1)}
            >
              <ChevronLeft className="mr-1 h-3.5 w-3.5" aria-hidden="true" />
              Previous
            </Button>
            <Button
              type="button"
              size="sm"
              variant="secondary"
              disabled={page >= totalPages}
              onClick={() => onPageChange(page + 1)}
            >
              Next
              <ChevronRight className="ml-1 h-3.5 w-3.5" aria-hidden="true" />
            </Button>
          </div>
        </div>
      )}
    </div>
  );
};

export default AnnouncementFeed;
